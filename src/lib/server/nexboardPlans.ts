// Server-only. Nexus's catalogue for NexBoard (plans_v1) and the price changes NexBoard
// sends (plan_change_v1). Rules: lib/nexboard/planRules.ts. Each change takes effect from its
// effectiveFrom (never earlier than now, so no past sale or renewal is re-priced):
//   commission rate  a new commission_rates row; every sale reads the rate of its own time.
//   plan price       a new plan_prices row; checkout and every page read the price in effect
//                    (server/planPrices.ts). Existing subscribers keep their price, unless
//                    the change says move_at_renewal: then each is emailed and moved at the
//                    first renewal at least 30 days later (runPlanMoves).
// Everything else is refused with needs_development.
import "server-only";
import { query, queryOne, withTransaction } from "./db";
import { listCommissionRates, pickEffectiveRate, type CommissionScope } from "./commissions";
import { readPlanPrices } from "./planPrices";
import { moveSubscriptionToListPrice } from "./subscriptions";
import { sendNoticeEmail } from "./legalNotices";
import { PLAN_CATALOG, PLAN_TEXT, TIP_PLATFORM_FEE_BP } from "@/lib/planCatalog";
import { SITE_URL } from "@/lib/utils";
import {
  catalogueItems, moveAt, planMoveMail, planOfItem, plansData, refusal, sameChange, switchable, type Item, type PriceChange,
} from "@/lib/nexboard/planRules";

export async function readCatalogue(): Promise<Item[]> {
  const [rates, { prices, priceFrom }] = await Promise.all([listCommissionRates(), readPlanPrices()]);
  const now = new Date();
  const scopes: CommissionScope[] = ["purchase_rental", "ppv", "membership", "ad_revenue"];
  return catalogueItems({
    plans: {
      premium: { ...PLAN_CATALOG.premium, prices: prices.premium },
      family: { ...PLAN_CATALOG.family, prices: prices.family },
      business: { ...PLAN_CATALOG.business, prices: prices.business },
      enterprise: PLAN_CATALOG.enterprise,
    },
    priceFrom,
    text: PLAN_TEXT,
    rates: scopes.map((scope) => {
      const pct = pickEffectiveRate(rates, scope, now);
      const row = rates.find((r) => r.scope === scope && r.platformSharePct === pct && new Date(r.effectiveFrom) <= now);
      return { scope, pct, effectiveFrom: row ? new Date(row.effectiveFrom).toISOString() : now.toISOString() };
    }),
    tipBp: TIP_PLATFORM_FEE_BP,
    termsUrl: `${SITE_URL}/terms/`,
  });
}

export async function readPlans() {
  return plansData(await readCatalogue());
}

type ChangeRow = {
  change_id: string;
  payload: PriceChange;
  item_id: string;
  action: string;
  existing_customers: string;
  status: "applied" | "scheduled" | "refused";
  effective_from: Date;
  refusal_code: string | null;
  refusal_reason: string | null;
};

export const findChange = (changeId: string) =>
  queryOne<ChangeRow>(`select * from nexboard_plan_changes where change_id = $1`, [changeId]);

/** A stored change as plan_change_v1 data. A scheduled one whose time has come is applied:
 * commission_rates picks the new rate by its effective_from. */
export async function changeData(row: ChangeRow) {
  const due = row.status === "scheduled" && row.effective_from.getTime() <= Date.now();
  const status = due ? "applied" : row.status;
  return {
    changeId: row.change_id,
    itemId: row.item_id,
    action: row.action,
    effectiveFrom: row.payload.effectiveFrom,
    existingCustomers: row.existing_customers,
    status,
    appliedAt: status === "applied" ? row.effective_from.toISOString() : null,
    catalogueVersion: (await readPlans()).catalogueVersion,
    refusal: row.status === "refused" ? { code: row.refusal_code, reason: row.refusal_reason } : null,
    ...(await movesOf(row.change_id)),
  };
}

/** affectedCustomers and manualSteps of a change: the subscribers it moves at renewal (none
 * for a commission, which is charged per sale, or for a price change that keeps them). */
async function movesOf(changeId: string): Promise<{ affectedCustomers: number; manualSteps: string[] }> {
  const r = await queryOne<{ total: number; untold: number }>(
    `select count(*)::int as total, count(*) filter (where status in ('waiting', 'failed', 'sending'))::int as untold
     from nexboard_plan_moves where change_id = $1 and status <> 'gone'`,
    [changeId],
  );
  const untold = r?.untold ?? 0;
  return {
    affectedCustomers: r?.total ?? 0,
    manualSteps: untold && !sendNoticeEmail
      ? [`Nexus can't send email yet (no RESEND_API_KEY), so ${untold} subscriber${untold > 1 ? "s have" : " has"} not been told. Each keeps their price until told; set the key and Nexus emails them.`]
      : [],
  };
}

/** Makes an approved change once per changeId. `different` when the same changeId came
 * with other details. */
export async function submitChange(change: PriceChange): Promise<{ different: true } | { row: ChangeRow }> {
  const known = await findChange(change.changeId);
  if (known) return sameChange(known.payload, change) ? { row: known } : { different: true };

  const items = await readCatalogue();
  const item = items.find((i) => i.id === change.itemId);
  const no = refusal(change, item, switchable(items)[change.itemId] ?? []);
  const at = new Date(Math.max(Date.now(), change.effectiveFrom ? Date.parse(change.effectiveFrom) : 0));

  await withTransaction(async (tx) => {
    const inserted = await tx.query<{ change_id: string }>(
      `insert into nexboard_plan_changes (change_id, payload, item_id, action, existing_customers, status, effective_from, refusal_code, refusal_reason)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (change_id) do nothing
       returning change_id`,
      [
        change.changeId, JSON.stringify(change), change.itemId, change.action, change.existingCustomers,
        no ? "refused" : at.getTime() > Date.now() ? "scheduled" : "applied", at, no?.code ?? null, no?.reason ?? null,
      ],
    );
    // Sent twice at once: the other request stored it.
    if (!inserted.length || no) return;
    const planItem = planOfItem(change.itemId);
    if (planItem) {
      await tx.query(
        `insert into plan_prices (plan, billing_interval, amount_minor, effective_from, change_id) values ($1, $2, $3, $4, $5)`,
        [planItem.plan, planItem.interval, change.changes.amountCents as number, at, change.changeId],
      );
      if (change.existingCustomers === "move_at_renewal") {
        // Everyone on this plan and interval now, except those already ending it.
        await tx.query(
          `insert into nexboard_plan_moves (change_id, subscription_id, account_id, email)
           select $1, s.id, s.account_id, a.email from subscriptions s join accounts a on a.id = s.account_id
           where s.channel_id is null and s.status in ('active', 'past_due') and not s.cancel_at_period_end
             and s.plan = $2 and s.billing_interval = $3 and a.status <> 'closed'
           on conflict do nothing`,
          [change.changeId, planItem.plan, planItem.interval],
        );
      }
      return;
    }
    const scope = change.itemId.replace(/^commission_/, "");
    const rate = await tx.queryOne<{ id: string }>(
      `insert into commission_rates (scope, platform_share_pct, effective_from) values ($1, $2, $3) returning id`,
      [scope, (change.changes.rateBp as number) / 100, at],
    );
    await tx.query(`update nexboard_plan_changes set commission_rate_id = $2 where change_id = $1`, [change.changeId, rate!.id]);
  });

  await runPlanMoves();
  const row = await findChange(change.changeId);
  if (!row) throw new Error("the stored change could not be read back");
  return sameChange(row.payload, change) ? { row } : { different: true };
}

/** A notice that failed is tried again up to this many times. */
const MOVE_MAX_ATTEMPTS = 5;

type MoveRow = {
  change_id: string; subscription_id: string; email: string; plan: "premium" | "family" | "business"; billing_interval: "month" | "year";
  price_minor: number | null; to_cents: number; effective_from: Date; notice_sent_at: Date | null;
};

/** Emails the subscribers of each move_at_renewal price change, then moves those whose time
 * has come (30 days after their email, never before the price starts) to the new price from
 * their next renewal. Each email is claimed before it goes, so two runs never send twice.
 * ponytail: Nexus has no scheduler, so this runs at each GET plans, GET and POST plans/changes;
 * a move waits for the next of those (in the subscriber's favour: they keep the old price). */
export async function runPlanMoves(): Promise<{ noticed: number; failed: number; moved: number }> {
  const out = { noticed: 0, failed: 0, moved: 0 };
  const open = await queryOne<{ n: number }>(
    `select count(*)::int as n from nexboard_plan_moves where status in ('waiting', 'failed', 'noticed')`,
  ).catch((err: { code?: string }) => {
    // The table isn't there yet (20261227000001 not applied): nothing to move.
    if (err.code === "42P01") return null;
    throw err;
  });
  if (!open?.n) return out;

  const cols = `m.change_id, m.subscription_id, m.email, p.plan, p.billing_interval, s.price_minor, p.amount_minor as to_cents,
                p.effective_from, m.notice_sent_at`;
  const from = `nexboard_plan_moves m join plan_prices p on p.change_id = m.change_id left join subscriptions s on s.id = m.subscription_id`;

  if (sendNoticeEmail) {
    const claimed = await query<MoveRow>(
      `with c as (
         update nexboard_plan_moves set status = 'sending', attempts = attempts + 1
         where (change_id, subscription_id) in (
           select change_id, subscription_id from nexboard_plan_moves
           where status = 'waiting' or (status = 'failed' and attempts < $1) limit 200)
         returning change_id, subscription_id)
       select ${cols} from ${from} join c on c.change_id = m.change_id and c.subscription_id = m.subscription_id`,
      [MOVE_MAX_ATTEMPTS],
    );
    for (const m of claimed) {
      const noticeAt = new Date().toISOString();
      const mail = planMoveMail({
        planName: `${PLAN_CATALOG[m.plan].productName} (${m.billing_interval === "month" ? "monthly" : "yearly"})`,
        interval: m.billing_interval, fromCents: m.price_minor ?? m.to_cents, toCents: m.to_cents, noticeAt,
        effectiveFrom: m.effective_from.toISOString(), accountUrl: `${SITE_URL}/account/subscriptions/`,
      });
      let sent = false;
      try {
        sent = (await sendNoticeEmail(m.email, mail)).sent;
      } catch (err) {
        console.error(`[nexboard] price notice for subscription ${m.subscription_id} failed:`, err);
      }
      await query(
        `update nexboard_plan_moves set status = $3, notice_sent_at = $4 where change_id = $1 and subscription_id = $2`,
        [m.change_id, m.subscription_id, sent ? "noticed" : "failed", sent ? noticeAt : null],
      );
      out[sent ? "noticed" : "failed"]++;
    }
  }

  const due = (await query<MoveRow>(`select ${cols} from ${from} where m.status = 'noticed'`)).filter(
    (m) => m.notice_sent_at && Date.parse(moveAt(m.notice_sent_at.toISOString(), m.effective_from.toISOString())) <= Date.now(),
  );
  for (const m of due) {
    try {
      const result = await moveSubscriptionToListPrice(m.subscription_id, m.plan, m.billing_interval);
      await query(
        `update nexboard_plan_moves set status = $3, moved_at = case when $3 = 'moved' then now() end
         where change_id = $1 and subscription_id = $2`,
        [m.change_id, m.subscription_id, result],
      );
      if (result === "moved") out.moved++;
    } catch (err) {
      // Left as it is, so the next run tries again.
      console.error(`[nexboard] subscription ${m.subscription_id} could not be moved to its new price:`, err);
    }
  }
  return out;
}

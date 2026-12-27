// Server-only. Nexus's businesses for NexBoard (business_accounts_v1) and the special terms
// NexBoard sends for one of them (account_terms_v1). Rules: lib/nexboard/termsRules.ts. Terms
// are kept in nexboard_account_terms (supabase/migrations/20261219090000_nexboard_account_terms.sql).
//
// A business is an account (accountId = accounts.id, the same id subscriptions_v1 reports)
// that owns a channel of a business type, or a creator channel while it holds a selling role:
// the counts_v1 business_accounts rule, test and staff accounts left out. Its name, legal name
// and ABN are those of the first such channel it owns (business types first).
//
// Applying terms:
//   fee           nothing to do now: every sale reads the business's terms at its own time
//                 (commissions.ts saleFeeBp/termsFeeBp) and keeps the rate it used.
//   subscription  Stripe is changed when the terms start (subscriptions.ts
//                 applyTermsToSubscriptions), billed from the next renewal; new subscriptions
//                 are priced with the terms from the start (priceForAccount).
import "server-only";
import { createHash } from "node:crypto";
import { query, queryOne } from "./db";
import { loadAccountTerms } from "./commissions";
import { applyTermsToSubscriptions } from "./subscriptions";
import { readCatalogue } from "./nexboardPlans";
import { loadSubscriptions } from "./nexboardRevenue";
import { sendNoticeEmail } from "./legalNotices";
import { readPlanPrices } from "./planPrices";
import type { PlanPrices } from "@/lib/planCatalog";
import { countryOf, TEST_OR_STAFF_EMAIL } from "@/lib/nexboard/countRules";
import type { SendNotice } from "@/lib/nexboard/legalRules";
import {
  businessAccount, refusalOf, sameTerms, termsAt, termsNoticeMail, type BusinessIn, type Terms,
} from "@/lib/nexboard/termsRules";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type BusinessRow = {
  account_id: string; auth0_user_id: string | null; email: string | null; status: string; created_at: Date;
  account_country: string | null; name: string; country: string | null; legal_name: string | null; abn: string | null;
  mobile: string | null; enterprise_price_minor: number | null;
};

/** Every business, or only `accountId`. */
function businessRows(accountId: string | null = null) {
  return query<BusinessRow>(
    `select distinct on (a.id)
       a.id::text as account_id, a.auth0_user_id, coalesce(nullif(trim(o.business_email), ''), a.email) as email,
       a.status, o.created_at, a.country as account_country, o.name, o.country,
       coalesce(nullif(trim(v.legal_entity_name), ''), nullif(trim(v.abn_lookup_entity_name), '')) as legal_name,
       v.abn, v.contact_mobile as mobile,
       (select max(o2.enterprise_price_minor) from memberships m2 join organizations o2 on o2.id = m2.organization_id
        where m2.account_id = a.id and m2.org_role = 'owner') as enterprise_price_minor
     from accounts a
     join memberships m on m.account_id = a.id and m.org_role = 'owner'
     join organizations o on o.id = m.organization_id
     left join organization_verification v on v.organization_id = o.id
     where a.email !~* $1
       and not exists (select 1 from account_roles r where r.account_id = a.id and r.role in ('moderator', 'finance-admin', 'super-admin'))
       and (o.type <> 'creator' or exists (select 1 from account_roles r where r.account_id = a.id
            and r.role in ('creator', 'business', 'advertiser', 'producer', 'education', 'organisation')))
       and ($2::text is null or a.id::text = $2)
     order by a.id, (o.type = 'creator'), o.created_at`,
    [TEST_OR_STAFF_EMAIL, accountId],
  );
}

const emailHash = (email: string | null) =>
  email?.trim() ? createHash("sha256").update(email.trim().toLowerCase()).digest("hex") : null;

/** A plan's list price: the price in effect now, or Enterprise's agreed price. */
function listCents(itemId: string, enterprise: number | null, charged: number, prices: PlanPrices): number {
  if (itemId === "enterprise") return enterprise ?? charged;
  const [plan, interval] = itemId.split("_") as [keyof PlanPrices, "month" | "year"];
  return prices[plan]?.[interval] ?? charged;
}

/** business_accounts_v1: every business, by accountId. Terms whose time has come are applied first. */
export async function loadBusinessAccounts() {
  await runDueTerms();
  const [rows, subs, catalogue, { prices }] = await Promise.all([businessRows(), loadSubscriptions(), readCatalogue(), readPlanPrices()]);
  const terms = await loadAccountTerms(rows.map((r) => r.account_id));
  const fees = catalogue
    .filter((i) => i.kind === "commission" && i.status === "active" && i.basis === "percent")
    .map((i) => ({ itemId: i.id, rateBp: i.rateBp ?? 0, unit: i.unit }));
  const now = Date.now();
  return rows
    .map((r) => {
      const b: BusinessIn = {
        accountId: r.account_id, portalUserId: r.auth0_user_id, emailHash: emailHash(r.email), name: r.name, legalName: r.legal_name,
        abn: r.abn, country: countryOf({ country: r.country, accountCountry: r.account_country, abns: r.abn ? [r.abn] : [], phones: r.mobile ? [r.mobile] : [] }),
        status: r.status, createdAt: r.created_at.toISOString(),
        subscriptions: subs
          .filter((s) => s.accountId === r.account_id && s.status !== "ended")
          .map((s) => ({ ...s, listAmountCents: listCents(s.itemId, r.enterprise_price_minor, s.amountCents, prices) })),
        terms: terms.get(r.account_id) ?? [],
      };
      return businessAccount(b, fees, now);
    })
    .sort((a, b) => (a.accountId < b.accountId ? -1 : a.accountId > b.accountId ? 1 : 0));
}

type TermsDbRow = {
  terms_id: string; account_id: string; payload: Terms; subscription_adjust_bp: number | null; effective_from: Date;
  status: "applied" | "scheduled" | "refused"; refusal_code: string | null; refusal_reason: string | null; applied_at: Date | null;
  notice_sent_at: Date | null; manual_steps: string[];
};

export const findTerms = (termsId: string) =>
  queryOne<TermsDbRow>(`select * from nexboard_account_terms where terms_id = $1`, [termsId]);

/** A stored terms request as account_terms_v1 data. */
export function termsData(row: TermsDbRow) {
  return {
    termsId: row.terms_id,
    accountId: row.account_id,
    effectiveFrom: row.payload.effectiveFrom,
    effectiveUntil: row.payload.effectiveUntil,
    status: row.status,
    appliedAt: row.applied_at?.toISOString() ?? null,
    refusal: row.status === "refused" ? { code: row.refusal_code, reason: row.refusal_reason } : null,
    noticeSentAt: row.notice_sent_at?.toISOString() ?? null,
    manualSteps: row.manual_steps,
  };
}

/** Applies every subscription change whose time has come (a scheduled start, or an end at
 * effectiveUntil), then marks started fee-only terms applied.
 * ponytail: Nexus has no scheduler, so this runs at the start of each business-accounts GET,
 * each terms GET and after each POST; a start or end waits for the next of those. Add a call
 * from a scheduled job if NexBoard reads too rarely. */
export async function runDueTerms(onlyAccount: string | null = null) {
  const due = await query<{ account_id: string }>(
    `select distinct account_id from nexboard_account_terms
     where subscription_adjust_bp is not null and ($1::text is null or account_id = $1)
       and ((status = 'scheduled' and effective_from <= now()) or (status = 'applied' and effective_until <= now() and ended_at is null))`,
    [onlyAccount],
  );
  for (const { account_id } of due) {
    const { adjustBp } = termsAt((await loadAccountTerms([account_id])).get(account_id) ?? []);
    try {
      await applyTermsToSubscriptions(account_id, adjustBp);
    } catch (err) {
      // Left as it is, so the next run tries again.
      console.error(`[nexboard] terms for account ${account_id} could not be applied to Stripe:`, err);
      continue;
    }
    await query(
      `update nexboard_account_terms set
         ended_at = case when status = 'applied' and effective_until <= now() then now() else ended_at end,
         applied_at = case when status = 'scheduled' then now() else applied_at end,
         status = 'applied'
       where account_id = $1 and subscription_adjust_bp is not null and status <> 'refused' and effective_from <= now()
         and (status = 'scheduled' or (effective_until <= now() and ended_at is null))`,
      [account_id],
    );
  }
  await query(
    `update nexboard_account_terms set status = 'applied', applied_at = effective_from
     where status = 'scheduled' and subscription_adjust_bp is null and effective_from <= now() and ($1::text is null or account_id = $1)`,
    [onlyAccount],
  );
}

/** Emails the business its new terms with the platform's notice sender; with none (Nexus has
 * no email provider yet), logs it and leaves a step for a person, as the legal notices do. */
async function sendTermsNotice(t: Terms, from: Date, email: string | null, send: SendNotice | null) {
  const sent = send && email ? (await send(email, termsNoticeMail(t, from.toISOString()))).sent : false;
  if (sent) {
    await query(`update nexboard_account_terms set notice_sent_at = now() where terms_id = $1`, [t.termsId]);
    return;
  }
  console.info(`[nexboard] terms ${t.termsId}: notice not emailed (${send ? "send failed" : "no email provider"}), logged`);
  const step = `Nexus could not email this notice${send ? "" : " (it has no email provider yet)"}: send the business its new terms, which apply from ${from.toISOString().slice(0, 10)}.`;
  await query(
    `update nexboard_account_terms set notice_logged_at = now(), manual_steps = manual_steps || $2::jsonb where terms_id = $1`,
    [t.termsId, JSON.stringify([step])],
  );
}

/** Takes the terms once per termsId. `different` when the same termsId came with other details. */
export async function submitTerms(t: Terms): Promise<{ different: true } | { row: TermsDbRow }> {
  const known = await findTerms(t.termsId);
  if (known) return sameTerms(known.payload, t) ? { row: known } : { different: true };

  const business = UUID.test(t.accountId) ? (await businessRows(t.accountId))[0] ?? null : null;
  const no = refusalOf(t, Boolean(business));
  // Never earlier than now, so no past sale or renewal is re-priced.
  const from = new Date(Math.max(Date.now(), t.effectiveFrom ? Date.parse(t.effectiveFrom) : 0));
  const subscription = no ? null : (t.subscriptionAdjustBp as number | null);
  const status = no ? "refused" : subscription == null && from.getTime() <= Date.now() ? "applied" : "scheduled";

  const inserted = await query(
    `insert into nexboard_account_terms (terms_id, account_id, payload, fee_rate_bp, fee_reset, subscription_adjust_bp,
       effective_from, effective_until, reason, status, refusal_code, refusal_reason, applied_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     on conflict (terms_id) do nothing
     returning terms_id`,
    [
      t.termsId, t.accountId, JSON.stringify(t), no ? null : ((t.fee?.rateBp as number | undefined) ?? null), !no && t.fee?.reset === true,
      subscription, from, no ? null : t.effectiveUntil, t.reason, status, no?.code ?? null, no?.reason ?? null,
      status === "applied" ? from : null,
    ],
  );
  // Sent twice at once: the other request stored it and does the rest.
  if (inserted.length && !no) {
    await runDueTerms(t.accountId);
    if (t.notice) await sendTermsNotice(t, from, business!.email, sendNoticeEmail);
  }

  const row = await findTerms(t.termsId);
  if (!row) throw new Error("the stored terms could not be read back");
  return sameTerms(row.payload, t) ? { row } : { different: true };
}

// Server-only. Nexus's catalogue for NexBoard (plans_v1) and the price changes NexBoard
// sends (plan_change_v1). Rules: lib/nexboard/planRules.ts. A commission change is a new
// commission_rates row from the change's effectiveFrom (never earlier than now, so no past
// sale is re-priced); everything else is refused with needs_development.
import "server-only";
import { queryOne, withTransaction } from "./db";
import { listCommissionRates, pickEffectiveRate, type CommissionScope } from "./commissions";
import { PLAN_CATALOG, PLAN_TEXT, TIP_PLATFORM_FEE_BP } from "@/lib/planCatalog";
import { SITE_URL } from "@/lib/utils";
import { catalogueItems, plansData, refusal, sameChange, switchable, type Item, type PriceChange } from "@/lib/nexboard/planRules";

export async function readCatalogue(): Promise<Item[]> {
  const rates = await listCommissionRates();
  const now = new Date();
  const scopes: CommissionScope[] = ["purchase_rental", "ppv", "membership", "ad_revenue"];
  return catalogueItems({
    plans: PLAN_CATALOG,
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
    // A commission is charged per sale; no subscription moves.
    affectedCustomers: 0,
    manualSteps: [] as string[],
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
    const scope = change.itemId.replace(/^commission_/, "");
    const rate = await tx.queryOne<{ id: string }>(
      `insert into commission_rates (scope, platform_share_pct, effective_from) values ($1, $2, $3) returning id`,
      [scope, (change.changes.rateBp as number) / 100, at],
    );
    await tx.query(`update nexboard_plan_changes set commission_rate_id = $2 where change_id = $1`, [change.changeId, rate!.id]);
  });

  const row = await findChange(change.changeId);
  if (!row) throw new Error("the stored change could not be read back");
  return sameChange(row.payload, change) ? { row } : { different: true };
}

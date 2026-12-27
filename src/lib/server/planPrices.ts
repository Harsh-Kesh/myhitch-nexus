// Server-only. The plan prices in effect now: the newest plan_prices row NexBoard set whose time
// has come, else the price in lib/planCatalog.ts. Checkout, the pricing page, the public prices
// call (api/plans/prices, for client pages), NexBoard's GET plans and the hub all read this, so
// a price NexBoard sets shows and is charged everywhere at once.
import "server-only";
import { cache } from "react";
import { query } from "./db";
import { CODE_PLAN_PRICES, PLAN_CATALOG, type BillingInterval, type PlanId, type PlanPrices } from "@/lib/planCatalog";

export type PlanPriceInfo = {
  prices: PlanPrices;
  /** When each price NexBoard set took effect, by item id (`premium_month`). */
  priceFrom: Record<string, string>;
};

type Row = { plan: keyof PlanPrices; billing_interval: BillingInterval; amount_minor: number; effective_from: Date };

/** Read fresh each call: for code that writes a price and reads it back (nexboardPlans.ts). */
export async function readPlanPrices(): Promise<PlanPriceInfo> {
  const prices: PlanPrices = {
    premium: { ...CODE_PLAN_PRICES.premium },
    family: { ...CODE_PLAN_PRICES.family },
    business: { ...CODE_PLAN_PRICES.business },
  };
  const priceFrom: Record<string, string> = {};
  let rows: Row[];
  try {
    rows = await query<Row>(
      `select distinct on (plan, billing_interval) plan, billing_interval, amount_minor, effective_from
       from plan_prices where effective_from <= now()
       order by plan, billing_interval, effective_from desc, created_at desc`,
    );
  } catch (err) {
    // The table isn't there yet (20261227000001 not applied): the prices in code.
    if ((err as { code?: string }).code === "42P01") {
      console.warn("[planPrices] plan_prices is missing; using the prices in code");
      return { prices, priceFrom };
    }
    throw err;
  }
  for (const r of rows) {
    // Only an interval the plan offers.
    if (prices[r.plan]?.[r.billing_interval] == null) continue;
    prices[r.plan][r.billing_interval] = r.amount_minor;
    priceFrom[`${r.plan}_${r.billing_interval}`] = r.effective_from.toISOString();
  }
  return { prices, priceFrom };
}

/** Once per request (pages, checkout). */
export const loadPlanPrices = cache(readPlanPrices);

/** The price in effect for a plan with a fixed price, or null (Enterprise, or an interval the
 * plan doesn't offer). */
export async function planPriceMinor(plan: PlanId, interval: BillingInterval): Promise<number | null> {
  if (plan === "enterprise") return null;
  return (await loadPlanPrices()).prices[plan]?.[interval] ?? null;
}

/** PLAN_CATALOG with the prices in effect now. */
export async function catalogWithPrices(): Promise<typeof PLAN_CATALOG> {
  const { prices } = await loadPlanPrices();
  return {
    premium: { ...PLAN_CATALOG.premium, prices: prices.premium },
    family: { ...PLAN_CATALOG.family, prices: prices.family },
    business: { ...PLAN_CATALOG.business, prices: prices.business },
    enterprise: PLAN_CATALOG.enterprise,
  };
}

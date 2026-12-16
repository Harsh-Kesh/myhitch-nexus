// Nexus's price list as NexBoard reads and changes it (plans_v1, plan_change_v1; fields in
// NEXBOARD_DATA_CONTRACT.md). Pure: only node:crypto, so tests/nexboard.test.mjs runs it
// directly. server/nexboardPlans.ts reads the catalogue and the commission rates and
// stores changes.
//
// What NexBoard can change by itself: the rate of a commission (commission_rates, a
// table checkout and payouts already read at each sale's time). Plan prices, names and
// features live in code (lib/planCatalog.ts) and are billed with inline Stripe
// price_data, and the tip fee is set in tipping.ts: those are refused with
// needs_development.
import { createHash } from "node:crypto";

export type Item = {
  id: string;
  kind: "plan" | "fee" | "commission" | "add_on";
  name: string;
  description: string;
  country: string;
  currency: string;
  basis: "period" | "per_unit" | "percent" | "one_time" | "free" | "quote";
  interval: "month" | "year" | null;
  amountCents: number | null;
  rateBp: number | null;
  unit: string | null;
  minCents: number | null;
  maxCents: number | null;
  tax: "gst_included" | "gst_added" | "gst_free";
  trialDays: number;
  features: string[];
  limits: Record<string, number>;
  effectiveFrom: string;
  status: "active" | "legacy" | "scheduled";
  termsUrl: string | null;
  soldVia: string[];
  storeProductIds: string[];
  stripe: null;
};

type PlanText = { name: string; tagline: string; benefits: string[] };
export type CatalogueIn = {
  /** lib/planCatalog.ts PLAN_CATALOG */
  plans: Record<"premium" | "family" | "business" | "enterprise", { productName: string; currency: string; prices: { month?: number; year?: number } }>;
  /** lib/planCatalog.ts PLAN_TEXT */
  text: Record<"free" | "premium" | "family" | "creator" | "business" | "enterprise", PlanText>;
  /** The commission rate in effect now for each commission_rates scope. */
  rates: { scope: string; pct: number; effectiveFrom: string }[];
  tipBp: number;
  termsUrl: string;
};

/** When the AUD plan prices took effect (subscriptions.ts, client decision 2026-09-25). */
const PLANS_FROM = "2026-09-25T00:00:00.000Z";
const TIP_FEE_FROM = "2026-09-28T00:00:00.000Z";

const COMMISSIONS: Record<string, { name: string; description: string; unit: string; soldVia: string[]; status: Item["status"] }> = {
  purchase_rental: { name: "Commission on video purchases and rentals", description: "MYHitch's share of each video a creator sells or rents.", unit: "video_sale", soldVia: ["stripe", "wallet"], status: "active" },
  ppv: { name: "Commission on pay-per-view", description: "MYHitch's share of each pay-per-view unlock.", unit: "ppv_unlock", soldVia: ["stripe"], status: "active" },
  ad_revenue: { name: "Commission on ad revenue", description: "MYHitch's share of what an ad shown on a creator's video earns.", unit: "ad_impression", soldVia: [], status: "active" },
  membership: { name: "Commission on channel memberships", description: "MYHitch's share of a channel membership payment. Channel memberships are retired.", unit: "membership_payment", soldVia: ["stripe"], status: "legacy" },
};

/** What NexBoard can change by itself, by item. */
export const SWITCHABLE_FIELDS = ["rateBp"];

export const switchable = (items: Item[]) =>
  Object.fromEntries(items.map((i) => [i.id, i.kind === "commission" && i.id !== "tip_platform_fee" && i.status === "active" ? SWITCHABLE_FIELDS : []]));

export function catalogueItems(c: CatalogueIn): Item[] {
  const base = {
    country: "AU", currency: "AUD", minCents: null, maxCents: null, tax: "gst_included" as const, trialDays: 0,
    termsUrl: c.termsUrl, storeProductIds: [], stripe: null, unit: null, rateBp: null, interval: null, limits: {},
    status: "active" as const,
  };
  const plan = (id: string, t: PlanText, more: Partial<Item>): Item => ({
    ...base, id, kind: "plan", name: t.name, description: t.tagline, features: t.benefits, basis: "free", amountCents: 0,
    effectiveFrom: PLANS_FROM, soldVia: [], ...more,
  });
  const items: Item[] = [plan("free", c.text.free, {}), plan("creator", c.text.creator, {})];
  for (const id of ["premium", "family", "business"] as const) {
    for (const interval of ["month", "year"] as const) {
      const cents = c.plans[id].prices[interval];
      if (cents == null) continue;
      items.push(plan(`${id}_${interval}`, c.text[id], {
        name: `${c.text[id].name} (${interval === "month" ? "monthly" : "yearly"})`,
        currency: c.plans[id].currency.toUpperCase(), basis: "period", interval, amountCents: cents, soldVia: ["stripe"],
        limits: id === "family" ? { profiles: 5 } : id === "business" ? { employees: 5 } : {},
      }));
    }
  }
  items.push(plan("enterprise", c.text.enterprise, { basis: "quote", amountCents: null, soldVia: ["stripe"] }));
  for (const [scope, d] of Object.entries(COMMISSIONS)) {
    const rate = c.rates.find((r) => r.scope === scope);
    items.push({
      ...base, id: `commission_${scope}`, kind: "commission", name: d.name, description: d.description, basis: "percent",
      amountCents: null, rateBp: (rate?.pct ?? 0) * 100, unit: d.unit, features: [], status: d.status,
      effectiveFrom: new Date(rate?.effectiveFrom ?? PLANS_FROM).toISOString(), soldVia: d.soldVia,
    });
  }
  items.push({
    ...base, id: "tip_platform_fee", kind: "commission", name: "Platform fee on tips",
    description: "MYHitch's share of each tip or patron payment to a creator.", basis: "percent", amountCents: null,
    rateBp: c.tipBp, unit: "tip", features: [], effectiveFrom: TIP_FEE_FROM, soldVia: ["stripe"],
  });
  return items;
}

/** A version that changes whenever any item does, wherever it was changed. */
export const catalogueVersion = (items: Item[]) => createHash("sha256").update(JSON.stringify(items)).digest("hex").slice(0, 16);

export function plansData(items: Item[]) {
  const started = items.map((i) => Date.parse(i.effectiveFrom)).filter((t) => t <= Date.now());
  return {
    platform: "nexus",
    platformName: "MYHitch Nexus",
    catalogueVersion: catalogueVersion(items),
    changedAt: started.length ? new Date(Math.max(...started)).toISOString() : null,
    items,
    promoCodes: [],
    switchable: switchable(items),
  };
}

// --- Changes ---------------------------------------------------------------

export interface PriceChange {
  changeId: string;
  itemId: string;
  action: "add" | "update" | "retire";
  /** null = straight away. */
  effectiveFrom: string | null;
  existingCustomers: "keep" | "move_at_renewal";
  changes: Record<string, unknown>;
}

export interface Refusal {
  code: "unknown_item" | "unknown_field" | "invalid_value" | "not_active" | "not_switchable" | "needs_development";
  reason: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** The change in `body`, or what is wrong with it (a 400). */
export function parseChange(body: unknown): { change: PriceChange } | { error: string } {
  if (!isObject(body)) return { error: "The body must be a JSON object." };
  const { changeId, itemId, action = "update", existingCustomers = "keep", changes } = body;
  if (typeof changeId !== "string" || !/^[A-Za-z0-9_.:-]{1,200}$/.test(changeId)) return { error: "changeId must be 1 to 200 letters, digits, ., :, - or _." };
  if (typeof itemId !== "string" || !itemId || itemId.length > 100) return { error: "itemId is required (an item id from GET plans)." };
  if (action !== "add" && action !== "update" && action !== "retire") return { error: "action must be add, update or retire." };
  if (existingCustomers !== "keep" && existingCustomers !== "move_at_renewal") return { error: "existingCustomers must be keep or move_at_renewal." };
  if (action === "update" && (!isObject(changes) || !Object.keys(changes).length)) return { error: "changes is required for an update: plans_v1 fields and their new values." };
  let effectiveFrom: string | null = null;
  if (body.effectiveFrom != null) {
    const at = typeof body.effectiveFrom === "string" ? Date.parse(body.effectiveFrom) : NaN;
    if (Number.isNaN(at)) return { error: "effectiveFrom must be an ISO time." };
    effectiveFrom = new Date(at).toISOString();
  }
  return {
    change: { changeId, itemId, action, existingCustomers, effectiveFrom, changes: action === "update" ? (changes as Record<string, unknown>) : {} },
  };
}

/** Why Nexus can't make this change to `item`, or null. */
export function refusal(change: PriceChange, item: Item | undefined, allowed: string[]): Refusal | null {
  if (change.action === "add") return { code: "needs_development", reason: "A new charge has to be built into Nexus before it can be added." };
  if (!item) return { code: "unknown_item", reason: `Nexus has no item called ${change.itemId}.` };
  if (change.action === "retire") return { code: "needs_development", reason: `${item.name} can't be removed without development work on Nexus.` };
  const fields = Object.keys(change.changes);
  const known = new Set([...Object.keys(item), ...Object.keys(item.limits).map((k) => `limits.${k}`)]);
  const unknown = fields.filter((f) => !known.has(f));
  if (unknown.length) return { code: "unknown_field", reason: `These aren't plans_v1 fields of ${item.id}: ${unknown.join(", ")}.` };
  if (item.status !== "active") return { code: "not_active", reason: `${item.name} is ${item.status}; it can't be changed.` };
  const locked = fields.filter((f) => !allowed.includes(f));
  if (locked.length) {
    return {
      code: "needs_development",
      reason: `${item.name}: ${locked.join(", ")} ${locked.length > 1 ? "are" : "is"} set in Nexus's code${item.kind === "plan" ? " and billed through Stripe" : ""}, so changing ${locked.length > 1 ? "them" : "it"} needs development work.`,
    };
  }
  const bp = change.changes.rateBp;
  if (typeof bp !== "number" || !Number.isInteger(bp) || bp < 0 || bp > 10_000 || bp % 100 !== 0) {
    return { code: "invalid_value", reason: "rateBp must be whole percent in basis points: 0 to 10000, a multiple of 100 (Nexus stores commission in whole percent)." };
  }
  return null;
}

/** Whether two changes ask for the same thing (the database stores JSON with its keys reordered). */
export function sameChange(a: PriceChange, b: PriceChange): boolean {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sorted) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

// Revenue rows for NexBoard (contracts transactions_v1, subscriptions_v1,
// subscription_events_v1; fields in NEXBOARD_DATA_CONTRACT.md). No imports, so
// tests/nexboard.test.mjs loads it directly. Read only: built from what Nexus already
// records; server/nexboardRevenue.ts loads the rows.
//
// Every amount is minor units in the row's own currency (AUD now; older test-mode rows
// are GBP), positive; `kind` says which way the money went. On every row
// grossCents = feeCents + taxCents + thirdPartyCents. Ids are Nexus's own ids with a
// prefix naming the table ("entitlement:", "wallet:", ...), never a Stripe id, a name
// or an email. Nexus records no tax split or payment-company charge: taxCents and
// processingCents are 0.

export type Tx = {
  id: string;
  kind: "sale" | "refund" | "adjustment" | "chargeback";
  originalId: string | null;
  occurredAt: string;
  recordedAt: string;
  country: string;
  currency: string;
  soldVia: "stripe" | "wallet";
  grossCents: number;
  feeCents: number;
  taxCents: number;
  thirdPartyCents: number;
  processingCents: number;
  processingPaidBy: "myhitch" | "third_party";
  itemId: string | null;
  amountCents: number | null;
  rateBp: number | null;
  subscriptionId: string | null;
  objectType: string | null;
  objectId: string | null;
};

const COUNTRY = "AU";
const iso = (t: string | Date) => new Date(t).toISOString();

/** One paid payment, and what of it was given back. */
export type Payment = {
  id: string;
  at: string;
  currency: string;
  soldVia: Tx["soldVia"];
  grossCents: number;
  feeCents: number;
  itemId: string | null;
  amountCents: number | null;
  rateBp: number | null;
  subscriptionId?: string | null;
  objectType: string | null;
  objectId: string | null;
  refund?: { id: string; at: string; grossCents: number } | null;
};

/** A sale row for the payment and, when some was given back, a refund row pointing at it
 * with MYHitch's fee given back in proportion. Nothing for a payment of nothing. */
export function paymentRows(p: Payment): Tx[] {
  const gross = Math.max(0, Math.round(p.grossCents));
  if (gross <= 0) return [];
  const fee = Math.min(gross, Math.max(0, Math.round(p.feeCents)));
  const common = {
    country: COUNTRY,
    currency: p.currency.toUpperCase(),
    soldVia: p.soldVia,
    taxCents: 0,
    processingCents: 0,
    processingPaidBy: "myhitch" as const,
    itemId: p.itemId,
    subscriptionId: p.subscriptionId ?? null,
    objectType: p.objectType,
    objectId: p.objectId,
  };
  const rows: Tx[] = [
    {
      ...common,
      id: p.id,
      kind: "sale",
      originalId: null,
      occurredAt: iso(p.at),
      recordedAt: iso(p.at),
      grossCents: gross,
      feeCents: fee,
      thirdPartyCents: gross - fee,
      amountCents: p.amountCents,
      rateBp: p.amountCents == null ? p.rateBp : null,
    },
  ];
  const back = p.refund ? Math.min(gross, Math.max(0, Math.round(p.refund.grossCents))) : 0;
  if (p.refund && back > 0) {
    const feeBack = Math.min(fee, Math.round((fee * back) / gross));
    rows.push({
      ...common,
      id: p.refund.id,
      kind: "refund",
      originalId: p.id,
      occurredAt: iso(p.refund.at),
      recordedAt: iso(p.refund.at),
      grossCents: back,
      feeCents: feeBack,
      thirdPartyCents: back - feeBack,
      amountCents: null,
      rateBp: null,
    });
  }
  return rows;
}

/** A plan's split of `amount` at `pct` percent: the rounding rule of commissions.ts. */
export const feeAtPct = (amount: number, pct: number) => Math.round((amount * pct) / 100);

/** The plans_v1 item id of a plan and billing interval (same as the database's
 * subscription_item_id()). */
export const planItemId = (plan: string, interval: string | null) =>
  plan === "enterprise" ? "enterprise" : `${plan}_${interval ?? "month"}`;

/** Oldest first by recordedAt, then id; only rows recorded at or after `since`. */
export function sinceSorted<T extends { id: string; recordedAt: string }>(rows: T[], since: string | null): T[] {
  const t = since ? Date.parse(since) : null;
  return rows
    .filter((r) => t == null || Date.parse(r.recordedAt) >= t)
    .sort((a, b) =>
      a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
}

export type Paging = { since: string | null; limit: number; offset: number };

/** since, limit (default 100, at most 500) and offset from the query string; a message
 * when one is wrong. */
export function parsePaging(params: URLSearchParams, withSince: boolean): Paging | { error: string } {
  const since = withSince ? params.get("since") : null;
  if (since != null && (since === "" || Number.isNaN(Date.parse(since)))) return { error: "since must be an ISO time." };
  const limitRaw = params.get("limit");
  const offsetRaw = params.get("offset");
  const limit = limitRaw == null ? 100 : Number(limitRaw);
  const offset = offsetRaw == null ? 0 : Number(offsetRaw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) return { error: "limit must be a whole number from 1 to 500." };
  if (!Number.isInteger(offset) || offset < 0) return { error: "offset must be a whole number, 0 or more." };
  return { since: since == null ? null : iso(since), limit, offset };
}

export type SubscriptionIn = {
  id: string;
  accountId: string;
  plan: string;
  interval: "month" | "year";
  status: "active" | "past_due" | "cancelled" | "incomplete";
  cancelAtPeriodEnd: boolean;
  priceMinor: number;
  currency: string;
  createdAt: string;
  currentPeriodEnd: string | null;
  endedAt: string | null;
};

export type SubscriptionRow = {
  id: string;
  accountId: string;
  itemId: string;
  status: "trialing" | "active" | "past_due" | "cancelling" | "ended";
  amountCents: number;
  currency: string;
  interval: "month" | "year";
  startedAt: string;
  currentPeriodEnd: string | null;
  endedAt: string | null;
  country: string;
  soldVia: "stripe";
};

/** subscriptions_v1: every subscription that was ever paid for (an `incomplete` one, never
 * paid, is left out), by id. */
export function subscriptionRows(subs: SubscriptionIn[]): SubscriptionRow[] {
  const out: SubscriptionRow[] = [];
  for (const s of subs) {
    if (s.status === "incomplete") continue;
    const status: SubscriptionRow["status"] =
      s.status === "cancelled" ? "ended" : s.status === "past_due" ? "past_due" : s.cancelAtPeriodEnd ? "cancelling" : "active";
    out.push({
      id: s.id,
      accountId: s.accountId,
      itemId: planItemId(s.plan, s.interval),
      status,
      amountCents: s.priceMinor,
      currency: s.currency.toUpperCase(),
      interval: s.interval,
      startedAt: iso(s.createdAt),
      currentPeriodEnd: s.currentPeriodEnd ? iso(s.currentPeriodEnd) : null,
      endedAt: status === "ended" && s.endedAt ? iso(s.endedAt) : null,
      country: COUNTRY,
      soldVia: "stripe",
    });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// Server-only. Loads what Nexus already records for NexBoard's revenue endpoints
// (lib/nexboard/revenueRows.ts says how each row is made). Read only. Never selects a
// buyer's name or email, a message, or a Stripe id.
//
// Sources: entitlements paid by card (rent/buy/PPV), hub_wallet_orders (rent/buy paid
// from the MYHitch Wallet), subscription_payments (Premium/Family/Business/Enterprise
// invoices), membership_payments (retired channel memberships), creator_tips (tips and
// patron renewals). Ad impressions are not sales: advertisers are not charged through
// Nexus, so there is no payment to report (NEXBOARD_DATA_CONTRACT.md).
import "server-only";
import { query } from "./db";
import { listCommissionRates, pickEffectiveRate } from "./commissions";
import { TIP_PLATFORM_FEE_BP } from "@/lib/planCatalog";
import {
  feeAtPct,
  paymentRows,
  planItemId,
  subscriptionRows,
  type Payment,
  type SubscriptionIn,
  type SubscriptionRow,
  type Tx,
} from "@/lib/nexboard/revenueRows";

export async function loadTransactions(): Promise<Tx[]> {
  const [rates, entitlements, wallet, planPayments, memberships, tips] = await Promise.all([
    listCommissionRates(),
    // platform_fee_bp: the rate stored on the sale (a business's own terms, or the
    // catalogue's then); null on sales from before it was kept, which read commission_rates.
    query<{ id: string; kind: "rent" | "buy" | "ppv"; amount_minor: number; currency: string; status: string; created_at: Date; video_id: string; platform_fee_bp: number | null }>(
      `select id, kind, amount_minor, currency, status, created_at, video_id, platform_fee_bp
       from entitlements where stripe_checkout_session_id not like 'wallet\\_%'`,
    ),
    query<{ quote_id: string; video_id: string; amount_minor: number; currency: string; platform_fee_minor: number; status: string; confirmed_at: Date | null; created_at: Date; refunded_at: Date | null; platform_fee_bp: number | null }>(
      `select o.quote_id, o.video_id, o.amount_minor, o.currency, o.platform_fee_minor, o.status, o.confirmed_at, o.created_at, o.refunded_at,
              e.platform_fee_bp
       from hub_wallet_orders o
       left join entitlements e on e.stripe_checkout_session_id = 'wallet_' || o.quote_id::text
       where o.status in ('confirmed', 'refunded')`,
    ),
    // The subscription an invoice paid: the account's subscription on that plan that had
    // started by then (the latest one).
    query<{ id: string; plan: string; amount_minor: number; currency: string; created_at: Date; subscription_id: string | null; billing_interval: string | null }>(
      `select p.id, p.plan, p.amount_minor, p.currency, p.created_at, s.id as subscription_id, s.billing_interval
       from subscription_payments p
       left join lateral (
         select id, billing_interval from subscriptions s
         where s.account_id = p.account_id and s.plan = p.plan and s.created_at <= p.created_at + interval '1 day'
         order by s.created_at desc limit 1
       ) s on true`,
    ),
    query<{ id: string; channel_id: string; amount_minor: number; currency: string; created_at: Date }>(
      `select id, channel_id, amount_minor, currency, created_at from membership_payments`,
    ),
    query<{ id: string; channel_id: string; amount_cents: number; currency: string; platform_fee_cents: number; status: string; created_at: Date; platform_fee_bp: number | null }>(
      `select id, channel_id, amount_cents, currency, platform_fee_cents, status, created_at, platform_fee_bp
       from creator_tips where status in ('completed', 'refunded')`,
    ),
  ]);

  const payments: Payment[] = [];
  for (const e of entitlements) {
    const scope = e.kind === "ppv" ? "ppv" : "purchase_rental";
    const pct = e.platform_fee_bp != null ? e.platform_fee_bp / 100 : pickEffectiveRate(rates, scope, e.created_at);
    const at = e.created_at.toISOString();
    payments.push({
      id: `entitlement:${e.id}`, at, currency: e.currency, soldVia: "stripe",
      grossCents: e.amount_minor, feeCents: feeAtPct(e.amount_minor, pct),
      itemId: `commission_${scope}`, amountCents: null, rateBp: pct * 100, objectType: "video", objectId: e.video_id,
      // Nexus records no time for a card refund (it is done by hand in Stripe); the sale's own time stands in.
      refund: e.status === "refunded" ? { id: `entitlement-refund:${e.id}`, at, grossCents: e.amount_minor } : null,
    });
  }
  for (const o of wallet) {
    const at = (o.confirmed_at ?? o.created_at).toISOString();
    payments.push({
      id: `wallet:${o.quote_id}`, at, currency: o.currency, soldVia: "wallet",
      grossCents: o.amount_minor, feeCents: o.platform_fee_minor,
      itemId: "commission_purchase_rental", amountCents: null,
      rateBp: o.platform_fee_bp ?? pickEffectiveRate(rates, "purchase_rental", new Date(at)) * 100, objectType: "video", objectId: o.video_id,
      refund: o.status === "refunded"
        ? { id: `wallet-refund:${o.quote_id}`, at: (o.refunded_at ?? new Date(at)).toISOString(), grossCents: o.amount_minor }
        : null,
    });
  }
  for (const p of planPayments) {
    payments.push({
      id: `subscription-payment:${p.id}`, at: p.created_at.toISOString(), currency: p.currency, soldVia: "stripe",
      // The price of a MYHitch plan is all MYHitch's.
      grossCents: p.amount_minor, feeCents: p.amount_minor,
      itemId: planItemId(p.plan, p.billing_interval), amountCents: p.amount_minor, rateBp: null,
      subscriptionId: p.subscription_id, objectType: "subscription", objectId: p.subscription_id,
    });
  }
  for (const m of memberships) {
    const pct = pickEffectiveRate(rates, "membership", m.created_at);
    payments.push({
      id: `membership:${m.id}`, at: m.created_at.toISOString(), currency: m.currency, soldVia: "stripe",
      grossCents: m.amount_minor, feeCents: feeAtPct(m.amount_minor, pct),
      itemId: "commission_membership", amountCents: null, rateBp: pct * 100, objectType: "channel", objectId: m.channel_id,
    });
  }
  for (const t of tips) {
    const at = t.created_at.toISOString();
    payments.push({
      id: `tip:${t.id}`, at, currency: t.currency, soldVia: "stripe",
      grossCents: t.amount_cents, feeCents: t.platform_fee_cents,
      itemId: "tip_platform_fee", amountCents: null, rateBp: t.platform_fee_bp ?? TIP_PLATFORM_FEE_BP, objectType: "channel", objectId: t.channel_id,
      refund: t.status === "refunded" ? { id: `tip-refund:${t.id}`, at, grossCents: t.amount_cents } : null,
    });
  }
  return payments.flatMap(paymentRows);
}

export async function loadSubscriptions(): Promise<SubscriptionRow[]> {
  const rows = await query<{
    id: string; account_id: string; plan: string; billing_interval: "month" | "year"; status: SubscriptionIn["status"];
    cancel_at_period_end: boolean; price_minor: number; currency: string; created_at: Date; current_period_end: Date | null; ended_at: Date | null;
  }>(
    `select s.id, s.account_id, s.plan, s.billing_interval, s.status, s.cancel_at_period_end, s.price_minor, s.currency,
            s.created_at, s.current_period_end,
            case when s.status = 'cancelled' then coalesce(
              (select max(e.occurred_at) from subscription_events e where e.subscription_id = s.id and e.event = 'ended'),
              s.updated_at) end as ended_at
     from subscriptions s`,
  );
  return subscriptionRows(
    rows.map((s) => ({
      id: s.id, accountId: s.account_id, plan: s.plan, interval: s.billing_interval, status: s.status,
      cancelAtPeriodEnd: s.cancel_at_period_end, priceMinor: s.price_minor, currency: s.currency,
      createdAt: s.created_at.toISOString(), currentPeriodEnd: s.current_period_end?.toISOString() ?? null,
      endedAt: s.ended_at?.toISOString() ?? null,
    })),
  );
}

export type SubscriptionEventRow = {
  id: string; subscriptionId: string; event: string; itemId: string; previousItemId: string | null;
  amountCents: number; currency: string; occurredAt: string; recordedAt: string;
};

/** One page of subscription_events_v1, oldest first by recordedAt then id, with the total. */
export async function loadSubscriptionEvents(since: string | null, limit: number, offset: number) {
  const rows = await query<{
    id: string; subscription_id: string; event: string; item_id: string; previous_item_id: string | null;
    amount_cents: number; currency: string; occurred_at: Date; recorded_at: Date; total: string;
  }>(
    `select id::text, subscription_id, event, item_id, previous_item_id, amount_cents, currency, occurred_at, recorded_at,
            count(*) over () as total
     from subscription_events
     where $1::timestamptz is null or recorded_at >= $1::timestamptz
     order by recorded_at, id
     limit $2 offset $3`,
    [since, limit, offset],
  );
  const total = rows.length
    ? Number(rows[0].total)
    : Number((await query<{ n: string }>(
        `select count(*) as n from subscription_events where $1::timestamptz is null or recorded_at >= $1::timestamptz`,
        [since],
      ))[0].n);
  const data: SubscriptionEventRow[] = rows.map((r) => ({
    id: r.id, subscriptionId: r.subscription_id, event: r.event, itemId: r.item_id, previousItemId: r.previous_item_id,
    amountCents: r.amount_cents, currency: r.currency.toUpperCase(),
    occurredAt: r.occurred_at.toISOString(), recordedAt: r.recorded_at.toISOString(),
  }));
  return { data, total };
}

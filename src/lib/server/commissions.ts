// Server-only. Real commission configuration + the one place net (creator-share)
// revenue is computed from gross entitlements — both commerce.ts's revenue summary and
// payouts.ts's available balance go through computeChannelNetRevenue() so the two can
// never disagree about how much a channel has actually earned.
import "server-only";
import { query, queryOne } from "./db";
import { allPoolEarningsMinor, channelPoolEarnings } from "./earningPool";
import { termsAt, type TermsRow } from "@/lib/nexboard/termsRules";

export type CommissionScope = "purchase_rental" | "ppv" | "membership" | "ad_revenue";

/** Every terms row NexBoard sent for these accounts (nexboard_account_terms), refused ones
 * included (termsAt() skips them). Empty before that table exists, so sales and checkouts
 * keep the catalogue rate until the migration is applied. */
export async function loadAccountTerms(accountIds: string[]): Promise<Map<string, TermsRow[]>> {
  const byAccount = new Map<string, TermsRow[]>();
  if (!accountIds.length) return byAccount;
  let rows: { account_id: string; terms_id: string; fee_rate_bp: number | null; fee_reset: boolean; subscription_adjust_bp: number | null;
    effective_from: Date; effective_until: Date | null; status: TermsRow["status"]; received_at: Date }[];
  try {
    rows = await query(
      `select account_id, terms_id, fee_rate_bp, fee_reset, subscription_adjust_bp, effective_from, effective_until, status, received_at
       from nexboard_account_terms where account_id = any($1::text[])`,
      [accountIds],
    );
  } catch (err) {
    if ((err as { code?: string }).code === "42P01") return byAccount;
    throw err;
  }
  for (const r of rows) {
    const list = byAccount.get(r.account_id) ?? [];
    list.push({
      termsId: r.terms_id, feeRateBp: r.fee_rate_bp, feeReset: r.fee_reset, subscriptionAdjustBp: r.subscription_adjust_bp,
      effectiveFrom: r.effective_from.toISOString(), effectiveUntil: r.effective_until?.toISOString() ?? null,
      status: r.status, receivedAt: r.received_at.toISOString(),
    });
    byAccount.set(r.account_id, list);
  }
  return byAccount;
}

/** The account that holds a channel: its first owner. */
async function channelOwner(organizationId: string): Promise<string | null> {
  const row = await queryOne<{ account_id: string }>(
    `select account_id from memberships where organization_id::text = $1 and org_role = 'owner' order by created_at limit 1`,
    [organizationId],
  );
  return row?.account_id ?? null;
}

/** The fee in basis points the business's own terms set for a sale by the channel
 * `organizationId` at `at`, or null when its sales pay the catalogue's rate. Every fee Nexus
 * takes on a channel's sales (commissions and the tip fee) reads this first. */
export async function termsFeeBp(organizationId: string, at: Date = new Date()): Promise<number | null> {
  const owner = await channelOwner(organizationId);
  if (!owner) return null;
  return termsAt((await loadAccountTerms([owner])).get(owner) ?? [], at.getTime()).feeRateBp;
}

/** The fee in basis points on a sale of `scope` by `organizationId` at `at`: the business's
 * own terms, else the catalogue's commission in effect then. */
export async function saleFeeBp(scope: CommissionScope, organizationId: string, at: Date = new Date()): Promise<number> {
  return (await termsFeeBp(organizationId, at)) ?? pickEffectiveRate(await listCommissionRates(), scope, at) * 100;
}

export interface CommissionRate {
  id: string;
  scope: CommissionScope;
  platformSharePct: number;
  effectiveFrom: string;
}

export async function listCommissionRates(): Promise<CommissionRate[]> {
  const rows = await query<{ id: string; scope: CommissionScope; platform_share_pct: number; effective_from: string }>(
    `select id, scope, platform_share_pct, effective_from from commission_rates order by scope, effective_from desc`,
  );
  return rows.map((row) => ({
    id: row.id,
    scope: row.scope,
    platformSharePct: row.platform_share_pct,
    effectiveFrom: row.effective_from,
  }));
}

/** Inserts a new rate row rather than updating in place — see the migration's own
 * header comment on why: existing transactions must keep whatever rate was in effect
 * when they happened. */
export async function setCommissionRate(scope: CommissionScope, platformSharePct: number): Promise<CommissionRate> {
  const row = await queryOne<{ id: string; effective_from: string }>(
    `insert into commission_rates (scope, platform_share_pct) values ($1, $2) returning id, effective_from`,
    [scope, platformSharePct],
  );
  return { id: row!.id, scope, platformSharePct, effectiveFrom: row!.effective_from };
}

/** The most recent rate for `scope` that was already in effect at `at` — 0 (no platform
 * cut) if nothing was configured yet at that point, an honest default rather than a
 * guess at what a since-added rate "should" have been retroactively. */
export function pickEffectiveRate(rates: CommissionRate[], scope: CommissionScope, at: Date): number {
  let best: CommissionRate | null = null;
  for (const rate of rates) {
    if (rate.scope !== scope) continue;
    const effectiveFrom = new Date(rate.effectiveFrom);
    if (effectiveFrom > at) continue;
    if (!best || effectiveFrom > new Date(best.effectiveFrom)) best = rate;
  }
  return best?.platformSharePct ?? 0;
}

/** The one place ad-impression cost gets split into platform-fee/creator-net — called
 * once, at impression-recording time (POST /api/ads/impression), then stored on the row;
 * see computeChannelNetRevenue()'s comment on why that split is never recomputed later. */
export async function getAdRevenueSharePct(channelId: string, at: Date = new Date()): Promise<number> {
  return (await saleFeeBp("ad_revenue", channelId, at)) / 100;
}

export type EntitlementKind = "buy" | "rent" | "ppv";
export type RevenueEntryKind = EntitlementKind | "membership" | "ad" | "tip" | "pool";

export function scopeForEntitlementKind(kind: EntitlementKind): CommissionScope {
  return kind === "ppv" ? "ppv" : "purchase_rental";
}

/** Platform fee / creator net of one entitlement at `pct` — the one rounding rule, shared
 * by computeChannelNetRevenue() and splitVideoSale() so a quoted share is always exactly
 * what the revenue ledger later counts for the same sale. */
function splitAtPct(amountMinor: number, pct: number): { feeMinor: number; netMinor: number } {
  const feeMinor = Math.round((amountMinor * pct) / 100);
  return { feeMinor, netMinor: amountMinor - feeMinor };
}

/** How a one-off video sale (buy/rent/ppv) of `amountMinor` made at `at` splits between
 * the platform and the creator — exactly what computeChannelNetRevenue() counts as the
 * creator's net for that entitlement. hubWallet.ts pays a creator this share up front
 * when the sale is paid from the MYHitch Wallet. */
export async function splitVideoSale(
  kind: EntitlementKind,
  amountMinor: number,
  organizationId: string,
  at: Date = new Date(),
): Promise<{ platformSharePct: number; platformFeeMinor: number; creatorNetMinor: number }> {
  const pct = (await saleFeeBp(scopeForEntitlementKind(kind), organizationId, at)) / 100;
  const { feeMinor, netMinor } = splitAtPct(amountMinor, pct);
  return { platformSharePct: pct, platformFeeMinor: feeMinor, creatorNetMinor: netMinor };
}

/** "2026-12" as "December 2026". */
function poolMonthName(period: string): string {
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" });
}

export interface ChannelRevenueEntry {
  id: string;
  kind: RevenueEntryKind;
  title: string;
  /** null for membership entries — a membership isn't attached to one video, unlike a
   * purchase/rental/PPV entitlement. Added for the real analytics slice's
   * "revenue by content" breakdown; existing consumers of this entry shape ignore it. */
  videoId: string | null;
  createdAt: string;
  grossMinor: number;
  feeMinor: number;
  netMinor: number;
  currency: string;
}

export interface ChannelRevenue {
  entries: ChannelRevenueEntry[];
  grossMinor: number;
  netMinor: number;
  currency: string;
}

/** One-time purchases (buy/rent/ppv), recurring channel-membership payments, and ad
 * impressions served against this channel's content — the real revenue sources a channel
 * has. Combined and re-sorted by date so the ledger reads as one timeline rather than
 * several lists stitched together. Ad rows don't go through pickEffectiveRate() below —
 * unlike a purchase/membership row, an ad_impressions row already has its platform-fee/
 * creator-net split computed and stored at write time (see /api/ads/impression), using
 * whatever 'ad_revenue' rate was in effect at that moment — recomputing it here from the
 * *current* rate would silently redate historic impressions to today's rate. */
export async function computeChannelNetRevenue(organizationId: string): Promise<ChannelRevenue> {
  const entitlementRowsQuery = query<{
    id: string;
    kind: EntitlementKind;
    amount_minor: number;
    currency: string;
    created_at: string;
    title: string;
    video_id: string;
    platform_fee_bp: number | null;
  }>(
    `select e.id, e.kind, e.amount_minor, e.currency, e.created_at, v.title, v.id as video_id, e.platform_fee_bp
     from entitlements e
     join videos v on v.id = e.video_id
     where v.channel_id = $1
     order by e.created_at desc`,
    [organizationId],
  );
  const membershipRowsQuery = query<{
    id: string;
    amount_minor: number;
    currency: string;
    created_at: string;
  }>(
    `select id, amount_minor, currency, created_at from membership_payments
     where channel_id = $1
     order by created_at desc`,
    [organizationId],
  );
  const adRowsQuery = query<{
    id: string;
    cost_minor: number;
    platform_fee_minor: number;
    creator_net_minor: number;
    currency: string;
    created_at: string;
  }>(
    `select id, cost_minor, platform_fee_minor, creator_net_minor, currency, created_at
     from ad_impressions where channel_id = $1
     order by created_at desc`,
    [organizationId],
  );
  const tipRowsQuery = query<{
    id: string;
    amount_cents: number;
    platform_fee_cents: number;
    creator_amount_cents: number;
    currency: string;
    created_at: string;
  }>(
    `select id, amount_cents, platform_fee_cents, creator_amount_cents, currency, created_at
     from creator_tips where channel_id = $1 and status = 'completed'
     order by created_at desc`,
    [organizationId],
  );
  const [entitlementRows, membershipRows, adRows, tipRows, rates, poolRows] = await Promise.all([
    entitlementRowsQuery,
    membershipRowsQuery,
    adRowsQuery,
    tipRowsQuery,
    listCommissionRates(),
    channelPoolEarnings(organizationId),
  ]);

  let grossMinor = 0;
  let netMinor = 0;
  const entries: ChannelRevenueEntry[] = [];

  for (const row of entitlementRows) {
    // The rate stored on the sale (its business's own terms, or the catalogue's then); older
    // rows have none and read the catalogue's rate at their own time.
    const pct = row.platform_fee_bp != null
      ? row.platform_fee_bp / 100
      : pickEffectiveRate(rates, scopeForEntitlementKind(row.kind), new Date(row.created_at));
    const { feeMinor, netMinor: rowNetMinor } = splitAtPct(row.amount_minor, pct);
    grossMinor += row.amount_minor;
    netMinor += rowNetMinor;
    entries.push({
      id: row.id,
      kind: row.kind,
      title: row.title,
      videoId: row.video_id,
      createdAt: new Date(row.created_at).toISOString(),
      grossMinor: row.amount_minor,
      feeMinor,
      netMinor: rowNetMinor,
      currency: row.currency,
    });
  }

  for (const row of membershipRows) {
    const pct = pickEffectiveRate(rates, "membership", new Date(row.created_at));
    const feeMinor = Math.round((row.amount_minor * pct) / 100);
    const rowNetMinor = row.amount_minor - feeMinor;
    grossMinor += row.amount_minor;
    netMinor += rowNetMinor;
    entries.push({
      id: row.id,
      kind: "membership",
      title: "Channel membership",
      videoId: null,
      createdAt: new Date(row.created_at).toISOString(),
      grossMinor: row.amount_minor,
      feeMinor,
      netMinor: rowNetMinor,
      currency: row.currency,
    });
  }

  for (const row of adRows) {
    grossMinor += row.cost_minor;
    netMinor += row.creator_net_minor;
    entries.push({
      id: row.id,
      kind: "ad",
      title: "Ad impression",
      videoId: null,
      createdAt: new Date(row.created_at).toISOString(),
      grossMinor: row.cost_minor,
      feeMinor: row.platform_fee_minor,
      netMinor: row.creator_net_minor,
      currency: row.currency,
    });
  }

  // creator_tips is in cents, same minor-unit convention as every other Money value here
  // (GBP/USD/AUD all use a 2-decimal minor unit) — no conversion needed, just a naming
  // difference in that table's own columns.
  for (const row of tipRows) {
    grossMinor += row.amount_cents;
    netMinor += row.creator_amount_cents;
    entries.push({
      id: row.id,
      kind: "tip",
      title: "Fan tip",
      videoId: null,
      createdAt: new Date(row.created_at).toISOString(),
      grossMinor: row.amount_cents,
      feeMinor: row.platform_fee_cents,
      netMinor: row.creator_amount_cents,
      currency: row.currency,
    });
  }

  // The MYHitch earnings pool (earningPool.ts): a finalised month's share, paid by MYHitch
  // from its own income, so there is no fee on it.
  for (const row of poolRows) {
    grossMinor += row.amountMinor;
    netMinor += row.amountMinor;
    entries.push({
      id: row.id,
      kind: "pool",
      title: `MYHitch earnings pool, ${poolMonthName(row.period)}`,
      videoId: null,
      createdAt: row.at,
      grossMinor: row.amountMinor,
      feeMinor: 0,
      netMinor: row.amountMinor,
      currency: row.currency,
    });
  }

  entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { entries, grossMinor, netMinor, currency: entries[0]?.currency ?? "AUD" };
}

export interface PlatformRevenueSummary {
  /** The platform's own earned revenue, last 30 days — commission on entitlements/
   * membership_payments (creator-attributed transactions) plus the full amount of every
   * subscription_payments row (platform-wide Premium/Family/Business plans have no
   * creator attribution at the point of sale, so 100% of it is platform revenue, not a
   * commission split). Not gross transaction volume — the correct "Revenue" figure for
   * an operator dashboard. */
  commission30dMinor: number;
  /** All-time net-to-creator revenue across every organization, minus everything already
   * paid out — same "how much do creators collectively have coming" semantics as
   * getAvailableBalance() (payouts.ts), not gated on Connect onboarding status. */
  payoutsDueMinor: number;
  currency: string;
}

/** Platform-wide counterpart of computeChannelNetRevenue()/getAvailableBalance() — both of
 * those are per-organization by construction (every query in this file and payouts.ts
 * filters `where channel_id = $1` / `where organization_id = $1`), so this doesn't call
 * either; it re-expresses the same commission-rate-window logic pickEffectiveRate() encodes
 * (latest commission_rates row per scope with effective_from <= the transaction's own
 * created_at) as a LEFT JOIN LATERAL, since that JS function only works against an
 * already-fetched, already-org-filtered row array, not a set-based cross-org query. Backs
 * the admin dashboard's "Revenue (30d)"/"Payouts due" tiles (getAdminSummary()'s real
 * branch), previously hardcoded to 0 pending this. */
export async function getPlatformRevenueSummary(): Promise<PlatformRevenueSummary> {
  const row = await queryOne<{
    commission_30d_minor: string;
    net_all_time_minor: string;
    paid_minor: string;
  }>(
    `with rated as (
       select e.amount_minor, e.created_at, coalesce(e.platform_fee_bp / 100.0, cr.platform_share_pct, 0) as pct
       from entitlements e
       left join lateral (
         select platform_share_pct from commission_rates
         where scope = (case when e.kind = 'ppv' then 'ppv' else 'purchase_rental' end)
           and effective_from <= e.created_at
         order by effective_from desc limit 1
       ) cr on true
       union all
       select mp.amount_minor, mp.created_at, coalesce(cr.platform_share_pct, 0) as pct
       from membership_payments mp
       left join lateral (
         select platform_share_pct from commission_rates
         where scope = 'membership' and effective_from <= mp.created_at
         order by effective_from desc limit 1
       ) cr on true
     ),
     subs as (
       -- Platform-wide plan revenue: no creator attribution, no commission-rate lookup,
       -- the full amount is platform revenue, unlike the rated CTE above.
       select coalesce(sum(amount_minor), 0) as subs_30d_minor
       from subscription_payments
       where created_at >= now() - interval '30 days'
     ),
     ads as (
       -- Already split at write time (see /api/ads/impression) — summed directly, not
       -- re-rated through pickEffectiveRate()'s current-rate lookup, for the same
       -- "don't redate history" reason computeChannelNetRevenue() documents.
       select
         coalesce(sum(cost_minor) filter (where created_at >= now() - interval '30 days'), 0) as ads_gross_30d_minor,
         coalesce(sum(platform_fee_minor) filter (where created_at >= now() - interval '30 days'), 0) as ads_fee_30d_minor,
         coalesce(sum(creator_net_minor), 0) as ads_net_all_time_minor
       from ad_impressions
     ),
     tips as (
       -- Also already split at write time (see tipping.ts's splitTipAmount()) — summed
       -- directly for the same reason as the ads CTE above.
       select
         coalesce(sum(platform_fee_cents) filter (where created_at >= now() - interval '30 days'), 0) as tips_fee_30d_minor,
         coalesce(sum(creator_amount_cents), 0) as tips_net_all_time_minor
       from creator_tips where status = 'completed'
     ),
     paid as (
       select coalesce(sum(amount_minor), 0) as paid_minor from payouts where status = 'paid'
     )
     select
       coalesce(sum(case when rated.created_at >= now() - interval '30 days'
         then round(rated.amount_minor * rated.pct / 100.0) else 0 end), 0)
         + (select subs_30d_minor from subs)
         + (select ads_fee_30d_minor from ads)
         + (select tips_fee_30d_minor from tips) as commission_30d_minor,
       coalesce(sum(rated.amount_minor - round(rated.amount_minor * rated.pct / 100.0)), 0)
         + (select ads_net_all_time_minor from ads)
         + (select tips_net_all_time_minor from tips) as net_all_time_minor,
       (select paid_minor from paid) as paid_minor
     from rated`,
  );

  const netAllTime = Number(row?.net_all_time_minor ?? 0) + (await allPoolEarningsMinor());
  const paid = Number(row?.paid_minor ?? 0);

  return {
    commission30dMinor: Number(row?.commission_30d_minor ?? 0),
    payoutsDueMinor: Math.max(netAllTime - paid, 0),
    // Same single-currency simplification as every other Money value in this codebase —
    // no multi-currency handling exists anywhere yet.
    currency: "AUD",
  };
}

export interface RevenueStreamSlice {
  label: string;
  grossMinor: number;
}

/** Real gross revenue by stream, last `days` — replaces the finance page's old
 * hardcoded 42/52/6% Advertising/Subscriptions/Commerce split (neither Advertising nor
 * Commerce is real: no campaigns table, no ad-serving). Three independent scalar sums
 * rather than one combined query — each source is a distinct real table, not worth a
 * join for three numbers. */
export async function getPlatformRevenueByStream(days = 30): Promise<RevenueStreamSlice[]> {
  const rows = await query<{ label: string; gross_minor: string }>(
    `select 'Subscriptions' as label, coalesce(sum(amount_minor), 0) as gross_minor
       from subscription_payments where created_at >= now() - ($1::int) * interval '1 day'
     union all
     select 'Purchases & rentals' as label, coalesce(sum(amount_minor), 0) as gross_minor
       from entitlements where created_at >= now() - ($1::int) * interval '1 day'
     union all
     select 'Channel memberships' as label, coalesce(sum(amount_minor), 0) as gross_minor
       from membership_payments where created_at >= now() - ($1::int) * interval '1 day'
     union all
     select 'Advertising' as label, coalesce(sum(cost_minor), 0) as gross_minor
       from ad_impressions where created_at >= now() - ($1::int) * interval '1 day'
     union all
     select 'Fan tips' as label, coalesce(sum(amount_cents), 0) as gross_minor
       from creator_tips where status = 'completed' and created_at >= now() - ($1::int) * interval '1 day'`,
    [days],
  );
  return rows.map((row) => ({ label: row.label, grossMinor: Number(row.gross_minor) })).filter((s) => s.grossMinor > 0);
}

export interface RevenueTrendPoint {
  date: string;
  grossMinor: number;
  commissionMinor: number;
}

/** Real daily platform-revenue time series (gross + platform's own commission/subscription
 * take), zero-filled via generate_series exactly like moderation.ts's getModerationTrend()
 * — backs the admin finance page's chart, replacing the mock's mislabeled "Transactions"
 * bar chart (which actually plotted review/report counts, not revenue). */
export async function getPlatformRevenueTrend(days = 30): Promise<RevenueTrendPoint[]> {
  const rows = await query<{ date: string; gross_minor: string; commission_minor: string }>(
    `with rated as (
       select e.amount_minor, e.created_at, coalesce(e.platform_fee_bp / 100.0, cr.platform_share_pct, 0) as pct
       from entitlements e
       left join lateral (
         select platform_share_pct from commission_rates
         where scope = (case when e.kind = 'ppv' then 'ppv' else 'purchase_rental' end)
           and effective_from <= e.created_at
         order by effective_from desc limit 1
       ) cr on true
       union all
       select mp.amount_minor, mp.created_at, coalesce(cr.platform_share_pct, 0) as pct
       from membership_payments mp
       left join lateral (
         select platform_share_pct from commission_rates
         where scope = 'membership' and effective_from <= mp.created_at
         order by effective_from desc limit 1
       ) cr on true
       union all
       select sp.amount_minor, sp.created_at, 100 as pct
       from subscription_payments sp
       union all
       -- pct derived from the already-computed platform_fee_minor (not looked up), so
       -- round(amount_minor * pct / 100) reproduces platform_fee_minor exactly — see
       -- computeChannelNetRevenue()'s comment on why ad rows don't get re-rated.
       select ai.cost_minor as amount_minor, ai.created_at,
         case when ai.cost_minor > 0 then ai.platform_fee_minor * 100.0 / ai.cost_minor else 0 end as pct
       from ad_impressions ai
       union all
       select ct.amount_cents as amount_minor, ct.created_at,
         case when ct.amount_cents > 0 then ct.platform_fee_cents * 100.0 / ct.amount_cents else 0 end as pct
       from creator_tips ct where ct.status = 'completed'
     )
     select
       d::date::text as date,
       coalesce(r.gross_minor, 0) as gross_minor,
       coalesce(r.commission_minor, 0) as commission_minor
     from generate_series(current_date - ($1::int - 1) * interval '1 day', current_date, interval '1 day') d
     left join (
       select date_trunc('day', created_at)::date as day,
              sum(amount_minor) as gross_minor,
              sum(round(amount_minor * pct / 100.0)) as commission_minor
       from rated
       where created_at >= current_date - ($1::int - 1) * interval '1 day'
       group by 1
     ) r on r.day = d::date
     order by d`,
    [days],
  );
  return rows.map((row) => ({
    date: row.date,
    grossMinor: Number(row.gross_minor),
    commissionMinor: Number(row.commission_minor),
  }));
}

// Server-only. The MYHitch earnings pool (migration 20270101000001, maths in
// src/lib/earningPool.ts). NexBoard sets the weights, ratio and multipliers, then sends each
// month's MYHitch income: Nexus works out each title's share as a draft, NexBoard checks it
// and finalises it, and from then the amounts count in each channel's balance (commissions.ts).
//
// Counted per title, over the month's Sydney days, for published titles of channels that can
// earn (earning.ts's rule: someone on the channel holds an earning role):
//   views       viewers who played it that day (content_play_days rows)
//   watch time  seconds watched (content_play_days.watch_seconds)
//   follows     follows made from the title's page (channel_follows.source_video_id)
//   likes       likes made that month still standing (video_likes)
//   comments    published comments made that month (video_comments)
// The channel's own people are never counted on their own titles.
import "server-only";
import { EARNING_ROLES } from "@/lib/accountKind";
import {
  computeShares, contentGroup, DEFAULT_POOL_SETTINGS, periodDates, poolMinor,
  type ContentActivity, type ContentGroup, type PoolSettings,
} from "@/lib/earningPool";
import { query, queryOne, withTransaction } from "./db";

const SYDNEY_DAY = "(now() at time zone 'Australia/Sydney')::date";

interface SettingsRow {
  ratio: string;
  views_bp: number;
  watch_bp: number;
  follows_bp: number;
  likes_bp: number;
  comments_bp: number;
  song_multiplier: string;
  video_multiplier: string;
  film_multiplier: string;
  updated_at: string;
}

const toSettings = (row: SettingsRow | null): PoolSettings =>
  row
    ? {
        ratio: Number(row.ratio),
        weights: { views: row.views_bp, watchTime: row.watch_bp, follows: row.follows_bp, likes: row.likes_bp, comments: row.comments_bp },
        multipliers: { song: Number(row.song_multiplier), video: Number(row.video_multiplier), film: Number(row.film_multiplier) },
      }
    : DEFAULT_POOL_SETTINGS;

export async function readPoolSettings(): Promise<{ settings: PoolSettings; updatedAt: string | null }> {
  const row = await queryOne<SettingsRow>(`select * from earning_pool_settings where id = 1`);
  return { settings: toSettings(row), updatedAt: row ? new Date(row.updated_at).toISOString() : null };
}

export async function savePoolSettings(s: PoolSettings): Promise<{ settings: PoolSettings; updatedAt: string | null }> {
  await query(
    `insert into earning_pool_settings (id, ratio, views_bp, watch_bp, follows_bp, likes_bp, comments_bp,
       song_multiplier, video_multiplier, film_multiplier, updated_at)
     values (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, now())
     on conflict (id) do update set ratio = excluded.ratio, views_bp = excluded.views_bp, watch_bp = excluded.watch_bp,
       follows_bp = excluded.follows_bp, likes_bp = excluded.likes_bp, comments_bp = excluded.comments_bp,
       song_multiplier = excluded.song_multiplier, video_multiplier = excluded.video_multiplier,
       film_multiplier = excluded.film_multiplier, updated_at = now()`,
    [s.ratio, s.weights.views, s.weights.watchTime, s.weights.follows, s.weights.likes, s.weights.comments,
      s.multipliers.song, s.multipliers.video, s.multipliers.film],
  );
  return readPoolSettings();
}

export interface TitleActivity extends ContentActivity {
  channelId: string;
  title: string;
  contentType: string;
}

/** Activity per title from startsOn to the day before endsOn (Sydney). channelId: one channel
 * only, and counted whether or not it can earn (for its own dashboard). */
export async function titleActivity(startsOn: string, endsOn: string, channelId: string | null = null): Promise<TitleActivity[]> {
  const rows = await query<{
    id: string; channel_id: string; title: string; content_type: string;
    views: string; watch_seconds: string; follows: string; likes: string; comments: string;
  }>(
    `with titles as (
       select v.id, v.channel_id, v.title, v.content_type from videos v
       where v.status = 'published'
         and ($4::uuid is null or v.channel_id = $4)
         and ($4::uuid is not null or exists (
           select 1 from memberships m join account_roles r on r.account_id = m.account_id
           where m.organization_id = v.channel_id and r.role::text = any($3::text[])))
     ),
     own as (select organization_id, account_id from memberships),
     plays as (
       select p.video_id, count(*) as views, sum(p.watch_seconds) as watch_seconds
       from content_play_days p join titles t on t.id = p.video_id
       where p.day >= $1::date and p.day < $2::date
         and not exists (select 1 from own o where o.organization_id = t.channel_id and o.account_id = p.account_id)
       group by p.video_id
     ),
     likes as (
       select l.video_id, count(*) as n from video_likes l join titles t on t.id = l.video_id
       where (l.created_at at time zone 'Australia/Sydney')::date >= $1::date
         and (l.created_at at time zone 'Australia/Sydney')::date < $2::date
         and not exists (select 1 from own o where o.organization_id = t.channel_id and o.account_id = l.account_id)
       group by l.video_id
     ),
     comments as (
       select c.video_id, count(*) as n from video_comments c join titles t on t.id = c.video_id
       where c.status = 'published'
         and (c.created_at at time zone 'Australia/Sydney')::date >= $1::date
         and (c.created_at at time zone 'Australia/Sydney')::date < $2::date
         and not exists (select 1 from own o where o.organization_id = t.channel_id and o.account_id = c.account_id)
       group by c.video_id
     ),
     follows as (
       select f.source_video_id as video_id, count(*) as n
       from channel_follows f join titles t on t.id = f.source_video_id and t.channel_id = f.organization_id
       where (f.created_at at time zone 'Australia/Sydney')::date >= $1::date
         and (f.created_at at time zone 'Australia/Sydney')::date < $2::date
       group by f.source_video_id
     )
     select t.id, t.channel_id, t.title, t.content_type,
       coalesce(p.views, 0) as views, coalesce(p.watch_seconds, 0) as watch_seconds,
       coalesce(f.n, 0) as follows, coalesce(l.n, 0) as likes, coalesce(c.n, 0) as comments
     from titles t
     left join plays p on p.video_id = t.id
     left join follows f on f.video_id = t.id
     left join likes l on l.video_id = t.id
     left join comments c on c.video_id = t.id
     where coalesce(p.views, 0) + coalesce(f.n, 0) + coalesce(l.n, 0) + coalesce(c.n, 0) > 0
     order by t.title`,
    [startsOn, endsOn, [...EARNING_ROLES], channelId],
  );
  return rows.map((r) => ({
    id: r.id,
    channelId: r.channel_id,
    title: r.title,
    contentType: r.content_type,
    group: contentGroup(r.content_type),
    views: Number(r.views),
    watchSeconds: Number(r.watch_seconds),
    follows: Number(r.follows),
    likes: Number(r.likes),
    comments: Number(r.comments),
  }));
}

export interface PeriodItem {
  videoId: string | null;
  channelId: string;
  title: string;
  contentGroup: ContentGroup;
  views: number;
  watchSeconds: number;
  follows: number;
  likes: number;
  comments: number;
  score: number;
  multiplier: number;
  share: number;
  amountMinor: number;
}

export interface Period {
  period: string;
  startsOn: string;
  endsOn: string;
  status: "draft" | "final";
  incomeMinor: number;
  currency: string;
  ratio: number;
  settings: PoolSettings;
  poolMinor: number;
  allocatedMinor: number;
  titles: number;
  channels: number;
  calculatedAt: string;
  finalizedAt: string | null;
}

interface PeriodRow {
  id: string; period: string; starts_on: string; ends_on: string; status: "draft" | "final";
  income_minor: string; currency: string; ratio: string; settings: PoolSettings; pool_minor: string;
  allocated_minor: string; calculated_at: string; finalized_at: string | null; titles: string; channels: string;
}

const day = (d: string | Date) => (typeof d === "string" ? d.slice(0, 10) : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10));

const toPeriod = (r: PeriodRow): Period => ({
  period: r.period,
  startsOn: day(r.starts_on),
  endsOn: day(r.ends_on),
  status: r.status,
  incomeMinor: Number(r.income_minor),
  currency: r.currency,
  ratio: Number(r.ratio),
  settings: r.settings,
  poolMinor: Number(r.pool_minor),
  allocatedMinor: Number(r.allocated_minor),
  titles: Number(r.titles),
  channels: Number(r.channels),
  calculatedAt: new Date(r.calculated_at).toISOString(),
  finalizedAt: r.finalized_at ? new Date(r.finalized_at).toISOString() : null,
});

const PERIOD_SELECT = `select p.*, (select count(*) from earning_period_items i where i.period_id = p.id) as titles,
  (select count(distinct i.channel_id) from earning_period_items i where i.period_id = p.id) as channels
  from earning_periods p`;

export async function listPeriods(): Promise<Period[]> {
  return (await query<PeriodRow>(`${PERIOD_SELECT} order by p.period desc`)).map(toPeriod);
}

export async function getPeriod(period: string): Promise<{ period: Period; items: PeriodItem[] } | null> {
  const row = await queryOne<PeriodRow>(`${PERIOD_SELECT} where p.period = $1`, [period]);
  if (!row) return null;
  const items = await query<{
    video_id: string | null; channel_id: string; title: string; content_group: ContentGroup; views: number;
    watch_seconds: string; follows: number; likes: number; comments: number; score: string; multiplier: string;
    share: string; amount_minor: string;
  }>(`select * from earning_period_items where period_id = $1 order by amount_minor desc, share desc, title`, [row.id]);
  return {
    period: toPeriod(row),
    items: items.map((i) => ({
      videoId: i.video_id,
      channelId: i.channel_id,
      title: i.title,
      contentGroup: i.content_group,
      views: Number(i.views),
      watchSeconds: Number(i.watch_seconds),
      follows: Number(i.follows),
      likes: Number(i.likes),
      comments: Number(i.comments),
      score: Number(i.score),
      multiplier: Number(i.multiplier),
      share: Number(i.share),
      amountMinor: Number(i.amount_minor),
    })),
  };
}

export type CalculateResult =
  | { outcome: "ok"; period: Period; items: PeriodItem[] }
  | { outcome: "invalid"; reason: string }
  | { outcome: "final" };

/** Works out (or works out again) a month's draft from the income NexBoard gives, in cents. */
export async function calculatePeriod(period: string, incomeMinor: number, currency: string): Promise<CalculateResult> {
  const dates = periodDates(period);
  if (!dates) return { outcome: "invalid", reason: "period must be a month, like 2026-12." };
  if (!Number.isInteger(incomeMinor) || incomeMinor < 0 || incomeMinor > 1e15) {
    return { outcome: "invalid", reason: "income.amountCents must be whole cents from 0." };
  }
  if (currency !== "AUD") return { outcome: "invalid", reason: "income.currency must be AUD." };
  const today = await queryOne<{ today: string }>(`select ${SYDNEY_DAY}::text as today`);
  if (dates.endsOn > (today?.today ?? "")) return { outcome: "invalid", reason: `${period} hasn't ended yet (Sydney time).` };

  const existing = await queryOne<{ status: string }>(`select status from earning_periods where period = $1`, [period]);
  if (existing?.status === "final") return { outcome: "final" };

  const { settings } = await readPoolSettings();
  const activity = await titleActivity(dates.startsOn, dates.endsOn);
  const pool = poolMinor(incomeMinor, settings.ratio);
  const results = computeShares(activity, settings, pool);
  const byId = new Map(activity.map((a) => [a.id, a]));
  const allocated = results.reduce((sum, r) => sum + r.amountMinor, 0);

  await withTransaction(async (tx) => {
    const row = await tx.queryOne<{ id: string }>(
      `insert into earning_periods (period, starts_on, ends_on, income_minor, currency, ratio, settings, pool_minor, allocated_minor, status, calculated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'draft', now())
       on conflict (period) do update set income_minor = excluded.income_minor, currency = excluded.currency,
         ratio = excluded.ratio, settings = excluded.settings, pool_minor = excluded.pool_minor,
         allocated_minor = excluded.allocated_minor, calculated_at = now()
       where earning_periods.status = 'draft'
       returning id`,
      [period, dates.startsOn, dates.endsOn, incomeMinor, currency, settings.ratio, JSON.stringify(settings), pool, allocated],
    );
    if (!row) throw new Error("period became final meanwhile");
    await tx.query(`delete from earning_period_items where period_id = $1`, [row.id]);
    for (const r of results) {
      const a = byId.get(r.id)!;
      await tx.query(
        `insert into earning_period_items (period_id, video_id, channel_id, title, content_group, views, watch_seconds,
           follows, likes, comments, score, multiplier, share, amount_minor)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [row.id, r.id, a.channelId, a.title, r.group, r.views, r.watchSeconds, r.follows, r.likes, r.comments,
          r.score, r.multiplier, r.share, r.amountMinor],
      );
    }
  });
  const saved = await getPeriod(period);
  return { outcome: "ok", ...saved! };
}

/** Makes a draft final: its amounts join each channel's balance and it can't change. */
export async function finalizePeriod(period: string): Promise<{ period: Period; items: PeriodItem[] } | null> {
  await query(
    `update earning_periods set status = 'final', finalized_at = now() where period = $1 and status = 'draft'`,
    [period],
  );
  return getPeriod(period);
}

const missingTable = (err: unknown) => (err as { code?: string } | null)?.code === "42P01";

/** Final earnings per month for one channel, for its revenue (commissions.ts). */
export async function channelPoolEarnings(channelId: string): Promise<Array<{ id: string; period: string; amountMinor: number; currency: string; at: string }>> {
  try {
    const rows = await query<{ id: string; period: string; amount: string; currency: string; finalized_at: string }>(
      `select p.id, p.period, sum(i.amount_minor) as amount, p.currency, p.finalized_at
       from earning_period_items i join earning_periods p on p.id = i.period_id
       where i.channel_id = $1 and p.status = 'final'
       group by p.id having sum(i.amount_minor) > 0`,
      [channelId],
    );
    return rows.map((r) => ({ id: r.id, period: r.period, amountMinor: Number(r.amount), currency: r.currency, at: new Date(r.finalized_at).toISOString() }));
  } catch (err) {
    if (missingTable(err)) return [];
    throw err;
  }
}

/** Every channel's final pool earnings, for NexBoard's "payouts due" total. */
export async function allPoolEarningsMinor(): Promise<number> {
  try {
    const row = await queryOne<{ total: string }>(
      `select coalesce(sum(i.amount_minor), 0) as total
       from earning_period_items i join earning_periods p on p.id = i.period_id where p.status = 'final'`,
    );
    return Number(row?.total ?? 0);
  } catch (err) {
    if (missingTable(err)) return 0;
    throw err;
  }
}

/** A channel's own view: this month so far, and its finalised months. */
export async function channelEarningsView(channelId: string) {
  const today = (await queryOne<{ today: string }>(`select ${SYDNEY_DAY}::text as today`))?.today ?? "";
  const month = today.slice(0, 7);
  const dates = periodDates(month)!;
  const [{ settings }, thisMonth, earns] = await Promise.all([
    readPoolSettings(),
    titleActivity(dates.startsOn, dates.endsOn, channelId),
    queryOne<{ earns: boolean }>(
      `select exists (select 1 from memberships m join account_roles r on r.account_id = m.account_id
         where m.organization_id = $1 and r.role::text = any($2::text[])) as earns`,
      [channelId, [...EARNING_ROLES]],
    ),
  ]);
  const periodRows = await query<{ period: string }>(
    `select distinct p.period from earning_periods p join earning_period_items i on i.period_id = p.id
     where p.status = 'final' and i.channel_id = $1 order by p.period desc limit 12`,
    [channelId],
  );
  const periods = [];
  for (const { period } of periodRows) {
    const found = await getPeriod(period);
    if (!found) continue;
    const items = found.items.filter((i) => i.channelId === channelId);
    periods.push({
      period: found.period.period,
      poolMinor: found.period.poolMinor,
      currency: found.period.currency,
      finalizedAt: found.period.finalizedAt,
      amountMinor: items.reduce((s, i) => s + i.amountMinor, 0),
      share: items.reduce((s, i) => s + i.share, 0),
      items: items.map((item) => ({ ...item, channelId: undefined })),
    });
  }
  return {
    canEarn: earns?.earns === true,
    settings,
    thisMonth: {
      period: month,
      titles: thisMonth.map((t) => ({
        id: t.id, title: t.title, group: t.group, views: t.views, watchSeconds: t.watchSeconds,
        follows: t.follows, likes: t.likes, comments: t.comments,
      })),
    },
    periods,
  };
}

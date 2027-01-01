// MYHitch earnings pool: the pure maths (no imports), shared by the server, NexBoard and tests.
//
//   pool  = MYHitch income / ratio                      (1,000,000 : 1 by default)
//   score = V/Vt x 40% + T/Tt x 25% + F/Ft x 15% + L/Lt x 10% + C/Ct x 10%
//   share = score x type multiplier, over the sum of everyone's (so the whole pool is paid)
//
// Weights and multipliers are set from NexBoard. A factor nobody scored in (say no follows
// at all) adds nothing for anyone. Amounts are whole cents that add up exactly to the pool.

export type ContentGroup = "song" | "video" | "film";

export interface PoolSettings {
  ratio: number;
  /** Basis points: 100 = 1%. They add up to 10000. */
  weights: { views: number; watchTime: number; follows: number; likes: number; comments: number };
  multipliers: Record<ContentGroup, number>;
}

export const DEFAULT_POOL_SETTINGS: PoolSettings = {
  ratio: 1_000_000,
  weights: { views: 4000, watchTime: 2500, follows: 1500, likes: 1000, comments: 1000 },
  multipliers: { song: 1, video: 1.2, film: 2 },
};

export interface ContentActivity {
  id: string;
  group: ContentGroup;
  views: number;
  watchSeconds: number;
  follows: number;
  likes: number;
  comments: number;
}

export interface ContentResult extends ContentActivity {
  /** 0..1 before the multiplier (the chart's "earning score"). */
  score: number;
  multiplier: number;
  /** 0..1 of the pool. */
  share: number;
  amountMinor: number;
}

/** Which multiplier a title gets, from its content type. */
export function contentGroup(contentType: string): ContentGroup {
  if (contentType === "music") return "song";
  if (contentType === "film" || contentType === "documentary") return "film";
  return "video";
}

/** The pool in cents from income in cents: rounded down, so it never pays more than the ratio. */
export function poolMinor(incomeMinor: number, ratio: number): number {
  if (!(incomeMinor > 0) || !(ratio >= 1)) return 0;
  return Math.floor(incomeMinor / ratio);
}

/** Splits whole cents in proportion to weights, adding up exactly (largest remainder). */
export function splitCents(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0) || !(sum > 0)) return weights.map(() => 0);
  const exact = weights.map((w) => (w / sum) * total);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}

const FACTORS = [
  ["views", "views"],
  ["watchSeconds", "watchTime"],
  ["follows", "follows"],
  ["likes", "likes"],
  ["comments", "comments"],
] as const;

export function computeShares(items: readonly ContentActivity[], settings: PoolSettings, pool: number): ContentResult[] {
  const totals = FACTORS.map(([field]) => items.reduce((sum, item) => sum + Math.max(0, item[field]), 0));
  const scored = items.map((item) => {
    let score = 0;
    FACTORS.forEach(([field, weight], index) => {
      if (totals[index] > 0) score += (Math.max(0, item[field]) / totals[index]) * (settings.weights[weight] / 10_000);
    });
    const multiplier = settings.multipliers[item.group] ?? 1;
    return { item, score, multiplier, weighted: score * multiplier };
  });
  const weightedTotal = scored.reduce((sum, row) => sum + row.weighted, 0);
  const amounts = splitCents(pool, scored.map((row) => row.weighted));
  return scored.map((row, index) => ({
    ...row.item,
    score: row.score,
    multiplier: row.multiplier,
    share: weightedTotal > 0 ? row.weighted / weightedTotal : 0,
    amountMinor: amounts[index],
  }));
}

/** Checks settings sent from NexBoard. Weights come as whole percents or basis points. */
export function parsePoolSettings(body: unknown): { settings: PoolSettings } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const ratio = Number(b.ratio);
  if (!Number.isInteger(ratio) || ratio < 1 || ratio > 1e12) return { error: "ratio must be a whole number from 1." };
  const w = (b.weightsBp ?? {}) as Record<string, unknown>;
  const weights = {
    views: Number(w.views),
    watchTime: Number(w.watchTime),
    follows: Number(w.follows),
    likes: Number(w.likes),
    comments: Number(w.comments),
  };
  if (Object.values(weights).some((v) => !Number.isInteger(v) || v < 0 || v > 10_000)) {
    return { error: "weightsBp needs views, watchTime, follows, likes and comments, each a whole number from 0 to 10000." };
  }
  if (Object.values(weights).reduce((a, c) => a + c, 0) !== 10_000) return { error: "weightsBp must add up to 10000 (100%)." };
  const m = (b.multipliers ?? {}) as Record<string, unknown>;
  const multipliers = { song: Number(m.song), video: Number(m.video), film: Number(m.film) };
  if (Object.values(multipliers).some((v) => !Number.isFinite(v) || v < 0 || v > 100 || Math.round(v * 100) !== v * 100)) {
    return { error: "multipliers needs song, video and film, each from 0 to 100 with up to two decimals." };
  }
  return { settings: { ratio, weights, multipliers } };
}

/** "2026-12" to its first day and the first day after it. */
export function periodDates(period: string): { startsOn: string; endsOn: string } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
  return { startsOn: `${period}-01`, endsOn: `${next}-01` };
}

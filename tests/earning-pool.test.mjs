// MYHitch earnings pool maths, against the worked example on the monetisation chart.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeShares, contentGroup, DEFAULT_POOL_SETTINGS, parsePoolSettings, periodDates, poolMinor, splitCents,
} from "../src/lib/earningPool.ts";

const NO_MULTIPLIERS = { ...DEFAULT_POOL_SETTINGS, multipliers: { song: 1, video: 1, film: 1 } };
const min = (m) => m * 60;
const CHART = [
  { id: "songA", group: "song", views: 5_000_000, watchSeconds: min(12_000_000), follows: 20_000, likes: 150_000, comments: 12_000 },
  { id: "videoB", group: "video", views: 3_000_000, watchSeconds: min(9_000_000), follows: 10_000, likes: 90_000, comments: 8_000 },
  { id: "filmC", group: "film", views: 1_000_000, watchSeconds: min(5_000_000), follows: 5_000, likes: 30_000, comments: 3_000 },
  { id: "songD", group: "song", views: 500_000, watchSeconds: min(2_000_000), follows: 2_000, likes: 10_000, comments: 1_000 },
];

test("AUD 1,000,000 of income is a AUD 1.00 pool at 1,000,000 : 1", () => {
  assert.equal(poolMinor(1_000_000_00, 1_000_000), 100);
  assert.equal(poolMinor(100_000_00, 1_000_000), 10);
  assert.equal(poolMinor(100_000_000_00, 1_000_000), 10_000);
  assert.equal(poolMinor(999_999, 1_000_000), 0);
  assert.equal(poolMinor(0, 1_000_000), 0);
});

// The chart's table shows 50/30/15/5, rounded by hand; its own formula gives 50/31/13/5.
test("the chart example, by the chart's formula: 50%, 31%, 13% and 5% of a AUD 1.00 pool", () => {
  const out = computeShares(CHART, NO_MULTIPLIERS, 100);
  const shares = out.map((r) => Math.round(r.share * 100));
  assert.deepEqual(shares, [50, 31, 13, 5]);
  assert.deepEqual(out.map((r) => r.amountMinor), [50, 31, 13, 6]);
  assert.equal(out.reduce((s, r) => s + r.amountMinor, 0), 100);
  assert.ok(Math.abs(out.reduce((s, r) => s + r.score, 0) - 1) < 1e-9, "scores add up to 100%");
});

test("the formula, factor by factor", () => {
  const two = [
    { id: "a", group: "song", views: 3, watchSeconds: 0, follows: 0, likes: 1, comments: 0 },
    { id: "b", group: "song", views: 1, watchSeconds: 60, follows: 0, likes: 1, comments: 2 },
  ];
  const [a, b] = computeShares(two, NO_MULTIPLIERS, 0);
  // a: 3/4 x 40% + 0 + (no follows) + 1/2 x 10% + 0 = 35%.  b: 10% + 25% + 5% + 10% = 50%.
  assert.ok(Math.abs(a.score - 0.35) < 1e-9, String(a.score));
  assert.ok(Math.abs(b.score - 0.5) < 1e-9, String(b.score));
  // Nobody followed, so the shares are the scores over what was scored (85%).
  assert.ok(Math.abs(a.share - 0.35 / 0.85) < 1e-9);
});

test("multipliers favour films over songs for the same activity", () => {
  const same = { views: 10, watchSeconds: 600, follows: 1, likes: 1, comments: 1 };
  const out = computeShares(
    [{ id: "s", group: "song", ...same }, { id: "v", group: "video", ...same }, { id: "f", group: "film", ...same }],
    DEFAULT_POOL_SETTINGS,
    420,
  );
  assert.deepEqual(out.map((r) => r.amountMinor), [100, 120, 200]);
  assert.ok(out.every((r) => Math.abs(r.score - 1 / 3) < 1e-9));
});

test("cents always add up to the pool, and nothing is paid with no activity", () => {
  assert.deepEqual(splitCents(10, [1, 1, 1]), [4, 3, 3]);
  assert.equal(splitCents(7, [0.3, 0.2, 0.5]).reduce((a, b) => a + b, 0), 7);
  assert.deepEqual(splitCents(10, [0, 0]), [0, 0]);
  const idle = computeShares([{ id: "x", group: "video", views: 0, watchSeconds: 0, follows: 0, likes: 0, comments: 0 }], DEFAULT_POOL_SETTINGS, 100);
  assert.equal(idle[0].amountMinor, 0);
  assert.equal(idle[0].share, 0);
});

test("content types map to song, video and film", () => {
  assert.equal(contentGroup("music"), "song");
  assert.equal(contentGroup("film"), "film");
  assert.equal(contentGroup("documentary"), "film");
  assert.equal(contentGroup("podcast"), "video");
  assert.equal(contentGroup("education"), "video");
});

test("settings from NexBoard are checked", () => {
  const good = { ratio: 1_000_000, weightsBp: { views: 4000, watchTime: 2500, follows: 1500, likes: 1000, comments: 1000 }, multipliers: { song: 1, video: 1.2, film: 2 } };
  assert.deepEqual(parsePoolSettings(good), { settings: { ratio: 1_000_000, weights: good.weightsBp, multipliers: good.multipliers } });
  assert.match(parsePoolSettings({ ...good, weightsBp: { ...good.weightsBp, views: 4100 } }).error, /add up to 10000/);
  assert.match(parsePoolSettings({ ...good, ratio: 0 }).error, /ratio/);
  assert.match(parsePoolSettings({ ...good, multipliers: { song: 1, video: 1.234, film: 2 } }).error, /multipliers/);
  assert.match(parsePoolSettings({ ...good, weightsBp: { views: 10000 } }).error, /weightsBp/);
});

test("a period is one calendar month", () => {
  assert.deepEqual(periodDates("2026-12"), { startsOn: "2026-12-01", endsOn: "2027-01-01" });
  assert.deepEqual(periodDates("2027-02"), { startsOn: "2027-02-01", endsOn: "2027-03-01" });
  assert.equal(periodDates("2026-13"), null);
  assert.equal(periodDates("26-1"), null);
});

// Accounts and sign-ups for NexBoard (counts_v1; fields in NEXBOARD_DATA_CONTRACT.md). No
// imports, so tests/nexboard.test.mjs loads it directly. app/api/nexboard/counts/route.ts
// reads the counts and says which accounts count as what.

export const MEASURES = ["end_users", "business_accounts"] as const;
export type Measure = (typeof MEASURES)[number];
export type CountRow = { day: string; country: string | null; measure: Measure; n: number };

const DAY_MS = 86_400_000;
const MAX_SPAN_DAYS = 400;
const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const shift = (day: string, days: number) => new Date(toMs(day) + days * DAY_MS).toISOString().slice(0, 10);
/** A real calendar day written YYYY-MM-DD (so not 2026-02-30). */
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toMs(s)) && shift(s, 0) === s;

/** The calendar day in Sydney at `at`, YYYY-MM-DD. */
export const sydneyDay = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

/** `from` and `to`, both included. Without `to`, today in Sydney; without `from`, the 30 days
 * ending at `to`. A bad day, `from` after `to` or more than 400 days apart is an error (400). */
export function parseRange(params: URLSearchParams, now = new Date()): { from: string; to: string } | { error: string } {
  const bad = { error: "from and to must be calendar days written YYYY-MM-DD." };
  const to = params.get("to") ?? sydneyDay(now);
  if (!isDay(to)) return bad;
  const from = params.get("from") ?? shift(to, -29);
  if (!isDay(from)) return bad;
  if (from > to) return { error: "from must not be after to." };
  if ((toMs(to) - toMs(from)) / DAY_MS > MAX_SPAN_DAYS) return { error: `from and to must be at most ${MAX_SPAN_DAYS} days apart.` };
  return { from, to };
}

const order = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);

/** The shared test-and-staff email rule, case-insensitive. One pattern for JavaScript and for
 * Postgres (`email !~* TEST_OR_STAFF_EMAIL` in the counts route): a domain of example.com/net/org,
 * test.com, mailinator.com, yopmail.com or nexus-test.io (Nexus's own test domain); a domain
 * ending .test, .example, .invalid or .localhost; "+test" in the local part; or staff at
 * myhitch.com.au. */
export const TEST_OR_STAFF_EMAIL = String.raw`^[^@]*\+test[^@]*@|@(example\.(com|net|org)|test\.com|mailinator\.com|yopmail\.com|nexus-test\.io|myhitch\.com\.au)$|\.(test|example|invalid|localhost)$`;
const testOrStaff = new RegExp(TEST_OR_STAFF_EMAIL, "i");
/** True for an email that never counts (see TEST_OR_STAFF_EMAIL). */
export const isTestOrStaffEmail = (email: string) => testOrStaff.test(email.trim());

const iso = (c: string | null | undefined) => {
  const s = c?.trim() ?? "";
  return /^[A-Za-z]{2}$/.test(s) ? s.toUpperCase() : null;
};

/** What Nexus holds about where an account is. `country` is the sign-up country of the row (the
 * channel's for a channel), `accountCountry` the account's own; `abns` and `phones` come from the
 * verification details of channels the account owns. */
export type CountryFacts = { country: string | null; accountCountry?: string | null; abns?: string[] | null; phones?: string[] | null };

/** The sign-up country (ISO two-letter, upper case); without one, AU if the account gave an
 * 11-digit ABN or a +61 phone number; otherwise null (unknown). Never from an IP, never a default. */
export function countryOf(r: CountryFacts): string | null {
  const known = iso(r.country) ?? iso(r.accountCountry);
  if (known) return known;
  const abn = r.abns?.some((a) => /^\d{11}$/.test(a.replace(/\s/g, "")));
  const phone = r.phones?.some((p) => p.replace(/[\s().-]/g, "").startsWith("+61"));
  return abn || phone ? "AU" : null;
}

/** The counts as NexBoard reads them: country as countryOf gives it, one row per day, measure and
 * country, only counts above zero, ordered by day, measure, country (unknown last). */
export function countsData(rows: (CountryFacts & { day: string; measure: Measure; n: number | string })[]): CountRow[] {
  const merged = new Map<string, CountRow>();
  for (const r of rows) {
    const country = countryOf(r);
    const key = `${r.day}|${r.measure}|${country}`;
    const row = merged.get(key) ?? { day: r.day, country, measure: r.measure, n: 0 };
    row.n += Number(r.n);
    merged.set(key, row);
  }
  return [...merged.values()]
    .filter((r) => r.n > 0)
    .sort((a, b) => order(a.day, b.day) || order(a.measure, b.measure) || order(a.country, b.country));
}

// One business's own terms from NexBoard (business_accounts_v1, account_terms_v1; fields in
// NEXBOARD_DATA_CONTRACT.md). No imports, so tests/nexboard.test.mjs loads it directly.
// server/nexboardTerms.ts stores the terms and lists the businesses; commissions.ts reads
// termsAt() at every sale, subscriptions.ts when it prices a subscription.
//
// The terms of an account are a history, like commission_rates: each row starts at its
// effectiveFrom (never earlier than when Nexus received it, so no past sale is re-priced) and
// a later row replaces it from its own effectiveFrom. The fee and the subscription price are
// read apart: a row that leaves one out keeps whatever an earlier row set for it.

export type Terms = {
  termsId: string;
  accountId: string;
  fee: { rateBp?: unknown; amountCents?: unknown; reset?: unknown } | null;
  subscriptionAdjustBp: unknown;
  effectiveFrom: string | null;
  effectiveUntil: string | null;
  notice: boolean;
  reason: string | null;
};

/** A stored terms row, as termsAt() reads it. */
export type TermsRow = {
  termsId: string;
  feeRateBp: number | null;
  feeReset: boolean;
  subscriptionAdjustBp: number | null;
  effectiveFrom: string;
  effectiveUntil: string | null;
  status: "applied" | "scheduled" | "refused";
  receivedAt: string;
};

export type TermsRefusal = { code: "unknown_account" | "invalid_value" | "not_supported" | "needs_development"; reason: string };

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isoOrNull = (v: unknown): string | null | undefined => {
  if (v == null) return null;
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
};

/** The terms in `body` for `accountId`, or what makes it not a terms request (a 400). Wrong
 * values are not a 400: refusalOf() refuses them with invalid_value. */
export function parseTerms(accountId: string, body: unknown): { terms: Terms } | { error: string } {
  if (!isObject(body)) return { error: "The body must be a JSON object." };
  const { termsId, fee = null, subscriptionAdjustBp = null, notice = false, reason = null } = body;
  if (typeof termsId !== "string" || !/^[A-Za-z0-9_.:-]{1,200}$/.test(termsId)) return { error: "termsId must be 1 to 200 letters, digits, ., :, - or _." };
  if (fee !== null && !isObject(fee)) return { error: "fee must be an object: { rateBp }, { amountCents } or { reset: true }." };
  const effectiveFrom = isoOrNull(body.effectiveFrom);
  const effectiveUntil = isoOrNull(body.effectiveUntil);
  if (effectiveFrom === undefined || effectiveUntil === undefined) return { error: "effectiveFrom and effectiveUntil must be ISO times or null." };
  if (typeof notice !== "boolean") return { error: "notice must be true or false." };
  if (reason !== null && (typeof reason !== "string" || reason.length > 2000)) return { error: "reason must be text of at most 2000 characters." };
  return { terms: { termsId, accountId, fee, subscriptionAdjustBp, effectiveFrom, effectiveUntil, notice, reason } };
}

const wholeIn = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

/** Why Nexus can't take these terms, or null. `known`: the account is a business on Nexus. */
export function refusalOf(t: Terms, known: boolean, now = Date.now()): TermsRefusal | null {
  if (!known) return { code: "unknown_account", reason: `Nexus has no business account ${t.accountId}.` };
  const f = t.fee;
  if (f == null && t.subscriptionAdjustBp == null) return { code: "invalid_value", reason: "Send a fee, a subscriptionAdjustBp, or both." };
  if (f) {
    const kinds = ["rateBp", "amountCents", "reset"].filter((k) => f[k as keyof typeof f] != null);
    if (kinds.length !== 1) return { code: "invalid_value", reason: "fee must be exactly one of { rateBp }, { amountCents } or { reset: true }." };
    if (f.amountCents != null) return { code: "not_supported", reason: "Every fee Nexus takes is a percentage of the sale; it has no per-unit fee to set." };
    if (f.reset != null && f.reset !== true) return { code: "invalid_value", reason: "fee.reset must be true." };
    if (f.rateBp != null && !wholeIn(f.rateBp, 0, 10_000)) return { code: "invalid_value", reason: "fee.rateBp must be a whole number from 0 to 10000." };
  }
  if (t.subscriptionAdjustBp != null && !wholeIn(t.subscriptionAdjustBp, -10_000, 10_000)) {
    return { code: "invalid_value", reason: "subscriptionAdjustBp must be a whole number from -10000 to 10000." };
  }
  if (t.effectiveUntil && Date.parse(t.effectiveUntil) <= Math.max(now, t.effectiveFrom ? Date.parse(t.effectiveFrom) : 0)) {
    return { code: "invalid_value", reason: "effectiveUntil must be after effectiveFrom and in the future." };
  }
  return null;
}

/** Whether two requests ask for the same thing (the database stores JSON with its keys reordered). */
export function sameTerms(a: Terms, b: Terms): boolean {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sorted) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

/** What an account's terms say at `at`: its own fee in basis points (null: the catalogue's),
 * its subscription adjustment (0: the list price), and the latest terms in effect. */
export function termsAt(rows: TermsRow[], at = Date.now()) {
  const started = rows
    .filter((r) => r.status !== "refused" && Date.parse(r.effectiveFrom) <= at)
    .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom) || (a.receivedAt < b.receivedAt ? 1 : -1));
  const live = (r: TermsRow) => !r.effectiveUntil || Date.parse(r.effectiveUntil) > at;
  const feeRow = started.find((r) => r.feeRateBp != null || r.feeReset);
  const subRow = started.find((r) => r.subscriptionAdjustBp != null);
  return {
    feeRateBp: feeRow && live(feeRow) && !feeRow.feeReset ? feeRow.feeRateBp : null,
    adjustBp: subRow && live(subRow) ? (subRow.subscriptionAdjustBp ?? 0) : 0,
    current: started.find(live) ?? null,
  };
}

/** A list price after an adjustment in basis points, rounded to the cent. */
export const adjustedCents = (listCents: number, adjustBp: number) => Math.round((listCents * (10_000 + adjustBp)) / 10_000);

/** The `terms` field of a business: what is special about it now, or null. */
export function termsField(rows: TermsRow[], at = Date.now()) {
  const { feeRateBp, adjustBp, current } = termsAt(rows, at);
  if (!current || (feeRateBp == null && adjustBp === 0)) return null;
  return {
    termsId: current.termsId, feeRateBp, feeAmountCents: null, subscriptionAdjustBp: adjustBp,
    from: current.effectiveFrom, until: current.effectiveUntil,
  };
}

const SYDNEY_DAY = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "long", year: "numeric" });
const pct = (bp: number) => `${(bp / 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** The email that tells a business its new terms (`notice: true`), from `from`. */
export function termsNoticeMail(t: Terms, from: string) {
  const lines: string[] = [];
  if (typeof t.fee?.rateBp === "number") lines.push(`MYHitch's fee on your sales on Nexus will be ${pct(t.fee.rateBp)}.`);
  if (t.fee?.reset === true) lines.push("MYHitch's fee on your sales on Nexus goes back to the standard rate.");
  const adj = typeof t.subscriptionAdjustBp === "number" ? t.subscriptionAdjustBp : null;
  if (adj) lines.push(`Your Nexus subscription will cost ${pct(Math.abs(adj))} ${adj > 0 ? "more" : "less"} than the plan's list price, from your first renewal on or after that day.`);
  if (adj === 0) lines.push("Your Nexus subscription goes back to the plan's list price from your first renewal on or after that day.");
  const until = t.effectiveUntil ? ` These terms end on ${SYDNEY_DAY.format(new Date(t.effectiveUntil))}.` : "";
  const text = `From ${SYDNEY_DAY.format(new Date(from))}:\n\n${lines.join("\n")}\n${until}\n`;
  const html = `<p>From ${SYDNEY_DAY.format(new Date(from))}:</p>${lines.map((l) => `<p>${l}</p>`).join("")}${until ? `<p>${until.trim()}</p>` : ""}`;
  return { subject: "Your new terms on MYHitch Nexus", text, html };
}

/** A business as NexBoard reads it. Personal data: names of the business only; the email only
 * as `emailHash`, worked out by the caller. */
export type BusinessIn = {
  accountId: string;
  portalUserId: string | null;
  emailHash: string | null;
  name: string;
  legalName: string | null;
  abn: string | null;
  country: string | null;
  status: string;
  createdAt: string;
  /** subscriptions_v1 rows of the account that have not ended, with the plan's list price. */
  subscriptions: { id: string; itemId: string; status: string; currency: string; interval: string; amountCents: number; currentPeriodEnd: string | null; listAmountCents: number }[];
  terms: TermsRow[];
};

/** The catalogue fees a business's sales pay (plans_v1 percent items). */
export type CatalogueFee = { itemId: string; rateBp: number; unit: string | null };

export function businessAccount(b: BusinessIn, fees: CatalogueFee[], at = Date.now()) {
  const { feeRateBp, adjustBp } = termsAt(b.terms, at);
  const abn = b.abn?.replace(/\s/g, "") ?? null;
  return {
    accountId: b.accountId,
    portalUserId: b.portalUserId,
    emailHash: b.emailHash,
    name: b.name,
    legalName: b.legalName || null,
    abn: abn && /^\d{11}$/.test(abn) ? abn : null,
    country: b.country,
    status: ["active", "pending", "suspended", "closed"].includes(b.status) ? b.status : "active",
    createdAt: new Date(b.createdAt).toISOString(),
    subscriptions: b.subscriptions.map((s) => ({
      subscriptionId: s.id, itemId: s.itemId, status: s.status, currency: s.currency, interval: s.interval,
      listAmountCents: s.listAmountCents,
      amountCents: adjustBp ? adjustedCents(s.listAmountCents, adjustBp) : s.amountCents,
      renewsAt: s.status === "cancelling" ? null : s.currentPeriodEnd,
    })),
    fees: fees.map((f) => ({
      itemId: f.itemId, basis: "percent", rateBp: feeRateBp ?? f.rateBp, amountCents: null, unit: f.unit, listRateBp: f.rateBp, listAmountCents: null,
    })),
    terms: termsField(b.terms, at),
  };
}

// Unit tests for the NexBoard data contract (NEXBOARD_DATA_CONTRACT.md). Pure: no database,
// no network. Run with `npm run test:nexboard` (Node 22.6+; loads the TypeScript modules
// with type stripping).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { paymentRows, planItemId, parsePaging, sinceSorted, subscriptionRows } from "../src/lib/nexboard/revenueRows.ts";
import {
  catalogueItems, moveAt, planMoveMail, planOfItem, plansData, parseChange, refusal, sameChange, switchable,
} from "../src/lib/nexboard/planRules.ts";
import {
  copyrightMatter, documentsOf, handTyped, listed, matterItem, noticeDue, noticeEmail, noticeLate, noticeRecipients, pagePath, parseDecision,
  parseDocument, reportMatter, runNotices, statusOf,
} from "../src/lib/nexboard/legalRules.ts";
import { formatAud, PLAN_CATALOG, PLAN_TEXT, TIP_PLATFORM_FEE_BP, yearlySavingPercent } from "../src/lib/planCatalog.ts";
import { countryOf, countsData, isTestOrStaffEmail, MEASURES, parseRange } from "../src/lib/nexboard/countRules.ts";
import { adjustedCents, businessAccount, parseTerms, refusalOf, termsAt, termsNoticeMail } from "../src/lib/nexboard/termsRules.ts";
import { registerHooks } from "node:module";

const fields = (o) => Object.keys(o).sort();
const same = (o, list) => assert.deepEqual(fields(o), [...list].sort());

// --- transactions_v1 -----------------------------------------------------------

const TX_FIELDS = ["id", "kind", "originalId", "occurredAt", "recordedAt", "country", "currency", "soldVia", "grossCents", "feeCents",
  "taxCents", "thirdPartyCents", "processingCents", "processingPaidBy", "itemId", "amountCents", "rateBp", "subscriptionId", "objectType", "objectId"];
const balanced = (r) =>
  [r.grossCents, r.feeCents, r.taxCents, r.thirdPartyCents, r.processingCents].every((n) => Number.isInteger(n) && n >= 0) &&
  r.grossCents === r.feeCents + r.taxCents + r.thirdPartyCents;

test("a video sale splits into MYHitch's fee and the creator's share, and every field is there", () => {
  const [sale] = paymentRows({
    id: "entitlement:e1", at: "2026-11-01T10:00:00Z", currency: "aud", soldVia: "stripe", grossCents: 1299, feeCents: 390,
    itemId: "commission_purchase_rental", amountCents: null, rateBp: 3000, objectType: "video", objectId: "v1",
  });
  same(sale, TX_FIELDS);
  assert.deepEqual(
    { kind: sale.kind, gross: sale.grossCents, fee: sale.feeCents, third: sale.thirdPartyCents, cur: sale.currency, rate: sale.rateBp, amount: sale.amountCents },
    { kind: "sale", gross: 1299, fee: 390, third: 909, cur: "AUD", rate: 3000, amount: null },
  );
  assert.ok(balanced(sale));
});

test("a refund is its own row pointing at the sale, with the fee given back in proportion", () => {
  const rows = paymentRows({
    id: "wallet:q1", at: "2026-11-01T10:00:00Z", currency: "AUD", soldVia: "wallet", grossCents: 1000, feeCents: 333,
    itemId: "commission_purchase_rental", amountCents: null, rateBp: 3000, objectType: "video", objectId: "v1",
    refund: { id: "wallet-refund:q1", at: "2026-11-03T00:00:00Z", grossCents: 500 },
  });
  assert.equal(rows.length, 2);
  const [sale, refund] = rows;
  same(refund, TX_FIELDS);
  assert.deepEqual(
    { kind: refund.kind, original: refund.originalId, gross: refund.grossCents, fee: refund.feeCents, at: refund.recordedAt },
    { kind: "refund", original: sale.id, gross: 500, fee: 167, at: "2026-11-03T00:00:00.000Z" },
  );
  assert.ok(rows.every(balanced));
});

test("a plan payment is all MYHitch's, priced by amount not rate; a payment of nothing makes no row", () => {
  const [p] = paymentRows({
    id: "subscription-payment:p1", at: "2026-11-01T00:00:00Z", currency: "AUD", soldVia: "stripe", grossCents: 999, feeCents: 999,
    itemId: planItemId("premium", "month"), amountCents: 999, rateBp: null, subscriptionId: "s1", objectType: "subscription", objectId: "s1",
  });
  assert.deepEqual({ fee: p.feeCents, third: p.thirdPartyCents, item: p.itemId, amount: p.amountCents, rate: p.rateBp, sub: p.subscriptionId },
    { fee: 999, third: 0, item: "premium_month", amount: 999, rate: null, sub: "s1" });
  assert.ok(balanced(p));
  assert.equal(paymentRows({ ...p, id: "x", at: p.occurredAt, grossCents: 0, feeCents: 0 }).length, 0);
  // a fee larger than the payment is capped, so the row still adds up
  assert.ok(paymentRows({ ...p, id: "y", at: p.occurredAt, grossCents: 100, feeCents: 150 }).every(balanced));
});

test("plan item ids match the database's subscription_item_id()", () => {
  assert.equal(planItemId("business", "year"), "business_year");
  assert.equal(planItemId("enterprise", "month"), "enterprise");
});

test("paging: oldest first, since inclusive, wrong values refused", () => {
  const rows = [
    { id: "b", recordedAt: "2026-11-02T00:00:00.000Z" },
    { id: "a", recordedAt: "2026-11-02T00:00:00.000Z" },
    { id: "c", recordedAt: "2026-11-01T00:00:00.000Z" },
  ];
  assert.deepEqual(sinceSorted(rows, "2026-11-02T00:00:00Z").map((r) => r.id), ["a", "b"]);
  assert.deepEqual(parsePaging(new URLSearchParams(""), true), { since: null, limit: 100, offset: 0 });
  for (const q of ["limit=501", "limit=0", "offset=-1", "since=yesterday"]) assert.ok("error" in parsePaging(new URLSearchParams(q), true));
});

// --- subscriptions_v1 ----------------------------------------------------------

test("subscriptions: every field, Nexus statuses mapped, never-paid ones left out", () => {
  const base = { accountId: "a", plan: "premium", interval: "month", cancelAtPeriodEnd: false, priceMinor: 999, currency: "aud",
    createdAt: "2026-10-01T00:00:00Z", currentPeriodEnd: "2026-12-01T00:00:00Z", endedAt: null };
  const rows = subscriptionRows([
    { ...base, id: "s3", status: "incomplete" },
    { ...base, id: "s2", status: "cancelled", endedAt: "2026-11-05T00:00:00Z" },
    { ...base, id: "s1", status: "active", cancelAtPeriodEnd: true },
    { ...base, id: "s4", status: "past_due", plan: "business", interval: "year", priceMinor: 29000 },
  ]);
  same(rows[0], ["id", "accountId", "itemId", "status", "amountCents", "currency", "interval", "startedAt", "currentPeriodEnd", "endedAt", "country", "soldVia"]);
  assert.deepEqual(rows.map((r) => [r.id, r.status, r.itemId, r.endedAt]), [
    ["s1", "cancelling", "premium_month", null],
    ["s2", "ended", "premium_month", "2026-11-05T00:00:00.000Z"],
    ["s4", "past_due", "business_year", null],
  ]);
});

// --- plans_v1 / plan_change_v1 -------------------------------------------------

const catalogueIn = {
  plans: PLAN_CATALOG, text: PLAN_TEXT, tipBp: TIP_PLATFORM_FEE_BP, termsUrl: "https://example.test/terms/",
  rates: [
    { scope: "purchase_rental", pct: 30, effectiveFrom: "2025-01-01T00:00:00Z" },
    { scope: "ppv", pct: 25, effectiveFrom: "2025-01-01T00:00:00Z" },
    { scope: "membership", pct: 15, effectiveFrom: "2026-09-01T00:00:00Z" },
    { scope: "ad_revenue", pct: 30, effectiveFrom: "2026-09-25T00:00:00Z" },
  ],
};
const items = catalogueItems(catalogueIn);
const ITEM_FIELDS = ["id", "kind", "name", "description", "country", "currency", "basis", "interval", "amountCents", "rateBp", "unit", "minCents",
  "maxCents", "tax", "trialDays", "features", "limits", "effectiveFrom", "status", "termsUrl", "soldVia", "storeProductIds", "stripe"];

test("plans: every item has every field, prices come from the one catalogue", () => {
  const data = plansData(items);
  same(data, ["platform", "platformName", "catalogueVersion", "changedAt", "items", "promoCodes", "switchable"]);
  for (const i of items) same(i, ITEM_FIELDS);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(byId.premium_month.amountCents, PLAN_CATALOG.premium.prices.month);
  assert.equal(byId.business_year.amountCents, PLAN_CATALOG.business.prices.year);
  assert.equal(byId.family_year, undefined);
  assert.equal(byId.enterprise.basis, "quote");
  assert.equal(byId.commission_purchase_rental.rateBp, 3000);
  assert.equal(byId.commission_membership.status, "legacy");
  assert.ok(items.every((i) => /^[a-z0-9_]+$/.test(i.id)));
  assert.deepEqual(data.switchable.commission_ppv, ["rateBp"]);
  assert.deepEqual(data.switchable.premium_month, ["amountCents"]);
  assert.deepEqual(data.switchable.business_year, ["amountCents"]);
  assert.deepEqual(data.switchable.free, []);
  assert.deepEqual(data.switchable.enterprise, []);
  assert.deepEqual(data.switchable.tip_platform_fee, []);
  // the version moves when an item does
  assert.notEqual(plansData(items.map((i) => (i.id === "commission_ppv" ? { ...i, rateBp: 2000 } : i))).catalogueVersion, data.catalogueVersion);
});

test("plan changes: commissions and plan prices apply, wording needs development, bad bodies are 400s", () => {
  const sw = switchable(items);
  const check = (body) => {
    const p = parseChange(body);
    if ("error" in p) return "400";
    return refusal(p.change, items.find((i) => i.id === p.change.itemId), sw[p.change.itemId] ?? [])?.code ?? "ok";
  };
  assert.equal(check({ changeId: "c1", itemId: "commission_ppv", changes: { rateBp: 2000 } }), "ok");
  assert.equal(check({ changeId: "c2", itemId: "commission_ppv", changes: { rateBp: 2050 } }), "invalid_value");
  assert.equal(check({ changeId: "c3", itemId: "premium_month", changes: { amountCents: 1099 } }), "ok");
  assert.equal(check({ changeId: "c3b", itemId: "business_month", changes: { amountCents: 3900 }, existingCustomers: "move_at_renewal" }), "ok");
  assert.equal(check({ changeId: "c3c", itemId: "premium_month", changes: { amountCents: 10.5 } }), "invalid_value");
  assert.equal(check({ changeId: "c3d", itemId: "premium_month", changes: { amountCents: 99 } }), "invalid_value");
  assert.equal(check({ changeId: "c3e", itemId: "premium_month", changes: { amountCents: 1_000_001 } }), "invalid_value");
  assert.equal(check({ changeId: "c3f", itemId: "premium_month", changes: { amountCents: "999" } }), "invalid_value");
  assert.equal(check({ changeId: "c3g", itemId: "premium_month", changes: { name: "Nexus Plus" } }), "needs_development");
  assert.equal(check({ changeId: "c3h", itemId: "premium_month", changes: { amountCents: 1099, features: [] } }), "needs_development");
  assert.equal(check({ changeId: "c3i", itemId: "enterprise", changes: { amountCents: 100000 } }), "needs_development");
  assert.equal(check({ changeId: "c3j", itemId: "free", changes: { amountCents: 500 } }), "needs_development");
  assert.equal(check({ changeId: "c3k", itemId: "commission_ppv", changes: { amountCents: 500 } }), "needs_development");
  assert.equal(check({ changeId: "c4", itemId: "tip_platform_fee", changes: { rateBp: 500 } }), "needs_development");
  assert.equal(check({ changeId: "c5", itemId: "commission_membership", changes: { rateBp: 500 } }), "not_active");
  assert.equal(check({ changeId: "c6", itemId: "nope", changes: { rateBp: 500 } }), "unknown_item");
  assert.equal(check({ changeId: "c7", itemId: "commission_ppv", changes: { colour: "red" } }), "unknown_field");
  assert.equal(check({ changeId: "c8", itemId: "premium_month", action: "add" }), "needs_development");
  assert.equal(check({ changeId: "c9", itemId: "premium_month", action: "retire" }), "needs_development");
  assert.equal(check({ itemId: "commission_ppv", changes: { rateBp: 2000 } }), "400");
  assert.equal(check({ changeId: "c10", itemId: "commission_ppv" }), "400");
  const a = parseChange({ changeId: "c1", itemId: "commission_ppv", changes: { rateBp: 2000 }, effectiveFrom: "2027-01-01T00:00:00Z" }).change;
  assert.ok(sameChange(a, JSON.parse(JSON.stringify({ ...a }))));
  assert.ok(!sameChange(a, { ...a, changes: { rateBp: 1000 } }));
});

// --- legal_document_v1 / legal_documents_v1 -----------------------------------

const body = "# Terms of Use\n\n## 1. Who we are\n\nMYHitch Nexus.";
const doc = (over = {}) => ({
  sendId: "s1", documentId: "11111111-2222-4333-8444-555555555555", type: "terms_of_use", platform: "nexus", version: 1, title: "Terms of Use",
  country: "AU", language: "en", effectiveFrom: "2026-12-01T00:00:00Z", body, sha256: createHash("sha256").update(body).digest("hex"),
  summaryOfChanges: null, acceptance: "new_users", noticeDays: 0, approvedAt: "2026-11-30T00:00:00Z", ...over,
});

test("documents: checked before storing, refused with the standard's codes", () => {
  assert.ok("row" in parseDocument(doc()));
  assert.equal(parseDocument(doc({ sha256: "0".repeat(64) })).refusal.code, "hash_mismatch");
  assert.equal(parseDocument(doc({ country: "ZZ" })).refusal.code, "unknown_country");
  assert.equal(parseDocument(doc({ language: "qq" })).refusal.code, "unknown_language");
  assert.ok("error" in parseDocument(doc({ documentId: "nope" })));
  assert.ok("error" in parseDocument([]));
  assert.equal(parseDocument(doc({ group: true })).row.platform, "group");
});

test("documents: the highest started version is live, a later one is scheduled, others are stored", () => {
  const now = Date.parse("2026-12-10T00:00:00Z");
  const row = (version, effective_from, more = {}) => ({ ...parseDocument(doc({ version, effectiveFrom: effective_from, sendId: `s${version}` })).row, received_at: effective_from, ...more });
  const rows = [row(1, "2026-12-01T00:00:00Z"), row(2, "2026-12-05T00:00:00Z"), row(3, "2027-01-01T00:00:00Z")];
  assert.deepEqual(rows.map((r) => statusOf(r, rows, now)), ["stored", "live", "scheduled"]);
  const [d] = documentsOf(rows, now);
  assert.equal(d.live.version, 2);
  assert.equal(d.next.version, 3);
  assert.equal(pagePath(rows[0]), "/terms/");
  assert.equal(pagePath({ ...rows[0], type: "cookie_policy" }), `/legal/${rows[0].document_id}/`);
  assert.equal(pagePath({ ...rows[0], platform: "pass" }), null);
  assert.equal(statusOf({ ...rows[0], country: "NZ" }, rows, now), "stored");
  // a page leaves the hand-typed list once its document is live
  assert.ok(handTyped(new Set()).some((p) => p.path === "/terms/"));
  assert.ok(!handTyped(new Set(["terms_of_use"])).some((p) => p.path === "/terms/"));
  for (const p of handTyped(new Set())) same(p, ["path", "title"]);
});

// --- legal_matters_v1 / legal_decision_v1 -------------------------------------

const MATTER_FIELDS = ["matterId", "kind", "status", "openedAt", "updatedAt", "dueAt", "dueReason", "risk", "summary", "subject", "actions", "decisionId"];

test("matters: copyright cases and reports, with every field and no personal details", () => {
  const c = copyrightMatter({ id: "c1", status: "counter-notice-received", videoId: "v1", createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-02T00:00:00Z", decidedAt: null, restorationEligibleAt: "2026-12-16T00:00:00Z" }, null);
  same(matterItem(c), MATTER_FIELDS);
  assert.deepEqual({ id: c.matterId, kind: c.kind, status: c.status, due: c.dueAt, subject: c.subject },
    { id: "copyright:c1", kind: "copyright_claim", status: "waiting", due: "2026-12-16T00:00:00.000Z", subject: { type: "video", id: "v1" } });
  assert.ok(c.actions.includes("restore_content"));

  const report = (over = {}) => ({ id: "r1", kind: "content", queue: "reported", targetId: "v2", status: "open", priority: "normal",
    reasons: ["spam-misleading"], reportCount: 2, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-03T00:00:00Z", ...over });
  const r = reportMatter(report(), { decisionId: "d1", receivedAt: "2026-12-04T00:00:00Z" });
  assert.deepEqual({ kind: r.kind, status: r.status, decision: r.decisionId, updated: r.updatedAt },
    { kind: "complaint", status: "decided", decision: "d1", updated: "2026-12-04T00:00:00.000Z" });
  const child = reportMatter(report({ reasons: ["child-safety"] }), null);
  assert.deepEqual({ kind: child.kind, risk: child.risk }, { kind: "child_safety_report", risk: "urgent" });

  const now = Date.parse("2026-12-10T00:00:00Z");
  const old = reportMatter(report({ id: "r2", status: "dismissed", updatedAt: "2026-08-01T00:00:00Z" }), null);
  const recent = reportMatter(report({ id: "r3", status: "actioned", updatedAt: "2026-12-05T00:00:00Z" }), null);
  assert.deepEqual(listed([c, r, old, recent], false, null, now).map((m) => m.matterId).sort(), ["copyright:c1", "report:r1"]);
  assert.deepEqual(listed([c, r, old, recent], true, null, now).map((m) => m.matterId).sort(), ["copyright:c1", "report:r1", "report:r3"]);
  assert.deepEqual(listed([c, r], false, "2026-12-03T12:00:00Z", now).map((m) => m.matterId), ["report:r1"]);
});

test("decisions: checked before anything is done", () => {
  assert.ok("decision" in parseDecision({ decisionId: "d1", action: "uphold", reasons: "Infringing." }));
  assert.ok("error" in parseDecision({ decisionId: "d1", action: "explode" }));
  assert.ok("error" in parseDecision({ action: "uphold" }));
  assert.ok("error" in parseDecision({ decisionId: "d1", action: "refund", amountCents: 1.5 }));
});

// --- notices of a changed legal document (noticeDays) --------------------------

const NDAY = 86_400_000;
const NNOW = Date.parse("2026-12-17T00:00:00Z");
const nat = (days) => new Date(NNOW + days * NDAY).toISOString();
const nver = (over = {}) => ({
  document_id: "11111111-1111-4111-8111-111111111111", version: 2, platform: "nexus", type: "terms_of_use", title: "Terms of Use",
  country: "AU", language: "en", effective_from: nat(30), received_at: nat(-1), sha256: "0".repeat(64),
  summary_of_changes: "Clause 4 now covers refunds.", acceptance: "new_users", notice_days: 30, ...over,
});
const nacct = (id, email, over = {}) => ({ id, email, status: "active", created_at: nat(-10), publisher: false, ...over });

/** legal_notices in memory, one document version. */
function noticeStore(versions, accounts) {
  const rows = new Map();
  return {
    rows,
    dueVersions: async () => versions,
    accounts: async () => accounts,
    noticed: async () => [...rows.keys()],
    retry: async (v, limit) => [...rows.values()].filter((r) => r.status === "failed" && r.attempts < 5).slice(0, limit)
      .map((r) => (Object.assign(r, { status: "sending", attempts: r.attempts + 1 }), { email: r.email, accountId: r.accountId })),
    claim: async (v, r) => (rows.has(r.email) ? false : (rows.set(r.email, { ...r, status: "sending", attempts: 1 }), true)),
    mark: async (v, email, sent) => void (rows.get(email).status = sent ? "sent" : "failed"),
  };
}

test("notices: due before effectiveFrom only, with a summary, for a document Nexus shows; late under noticeDays", () => {
  assert.equal(noticeDue(nver(), NNOW), true);
  assert.equal(noticeDue(nver({ effective_from: nat(-1) }), NNOW), false);
  assert.equal(noticeDue(nver({ notice_days: 0 }), NNOW), false);
  assert.equal(noticeDue(nver({ summary_of_changes: null }), NNOW), false);
  assert.equal(noticeDue(nver({ platform: "pass" }), NNOW), false);
  assert.equal(noticeLate(nver({ effective_from: nat(31) }), NNOW), false);
  assert.equal(noticeLate(nver({ effective_from: nat(10) }), NNOW), true);
});

test("notices: existing accounts, not closed, not noticed before; a publisher's agreement only to publishers", () => {
  const accounts = [nacct("a", "A@x.org"), nacct("b", "b@x.org", { status: "closed" }), nacct("c", "c@x.org", { created_at: nat(0) }),
    nacct("d", "d@x.org"), nacct("e", "e@x.org", { publisher: true, status: "suspended" })];
  assert.deepEqual(noticeRecipients(accounts, ["d@x.org"], nver()), [{ accountId: "a", email: "a@x.org" }, { accountId: "e", email: "e@x.org" }]);
  assert.deepEqual(noticeRecipients(accounts, [], nver({ type: "creator_agreement" })).map((r) => r.accountId), ["e"]);
  const m = noticeEmail(nver({ summary_of_changes: "<b>x</b>", effective_from: "2027-01-15T14:00:00Z" }), "https://n.test/terms/");
  assert.match(m.text, /16 January 2027/);
  assert.match(m.html, /&lt;b&gt;x&lt;\/b&gt;/);
});

test("notices: once only, failed sends retried, nothing claimed without a mailer, batch limit", async () => {
  const accounts = [nacct("a", "a@x.org"), nacct("b", "b@x.org"), nacct("c", "c@x.org")];
  const url = () => "https://n.test/terms/";
  const none = noticeStore([nver()], accounts);
  assert.equal((await runNotices(none, null, url, { now: NNOW })).waiting, 3);
  assert.equal(none.rows.size, 0, "no mailer: no one is marked, so all are emailed once there is one");

  const s = noticeStore([nver()], accounts);
  s.rows.set("c@x.org", { email: "c@x.org", accountId: "c", status: "sending", attempts: 1 }); // another run holds it
  const sent = [];
  let fail = "b@x.org";
  const send = async (to) => (to === fail ? { sent: false } : (sent.push(to), { sent: true }));
  assert.deepEqual(await runNotices(s, send, url, { now: NNOW, batch: 1 }), { versions: 1, sent: 1, failed: 0, late: 0, waiting: 0 });
  assert.deepEqual(await runNotices(s, send, url, { now: NNOW }), { versions: 1, sent: 0, failed: 1, late: 0, waiting: 0 });
  fail = null;
  assert.deepEqual(await runNotices(s, send, url, { now: NNOW }), { versions: 1, sent: 1, failed: 0, late: 0, waiting: 0 });
  assert.deepEqual(await runNotices(s, send, url, { now: NNOW }), { versions: 1, sent: 0, failed: 0, late: 0, waiting: 0 });
  assert.deepEqual(sent, ["a@x.org", "b@x.org"]);
  assert.equal((await runNotices(noticeStore([nver()], accounts), send, url, { now: NNOW + 31 * NDAY })).versions, 0, "not after it applies");
});

// --- counts_v1 -----------------------------------------------------------------

test("counts: the range defaults to the 30 Sydney days ending today; bad ranges are 400s", () => {
  // 15 Dec 14:00 UTC is already 16 Dec in Sydney.
  assert.deepEqual(parseRange(new URLSearchParams(""), new Date("2026-12-15T14:00:00Z")), { from: "2026-11-17", to: "2026-12-16" });
  assert.deepEqual(parseRange(new URLSearchParams("from=2025-11-11&to=2026-12-16")), { from: "2025-11-11", to: "2026-12-16" });
  for (const q of ["from=2026-12-10&to=2026-12-01", "from=2025-11-10&to=2026-12-16", "from=2026-02-30", "to=yesterday", "from=", "from=2026-1-01"]) {
    assert.ok("error" in parseRange(new URLSearchParams(q)), q);
  }
});

test("counts: one row per day, measure and country, only above zero, ordered, country ISO or null", () => {
  const rows = countsData([
    { day: "2026-12-02", measure: "end_users", country: "au", n: 2 },
    { day: "2026-12-02", measure: "end_users", country: "AU", n: "1" },
    { day: "2026-12-01", measure: "end_users", country: null, n: 4 },
    { day: "2026-12-01", measure: "end_users", country: "Australia", n: 1 },
    { day: "2026-12-01", measure: "end_users", country: "GB", n: 1 },
    { day: "2026-12-01", measure: "business_accounts", country: "AU", n: 1 },
    { day: "2026-12-03", measure: "business_accounts", country: "AU", n: 0 },
  ]);
  for (const r of rows) same(r, ["day", "country", "measure", "n"]);
  assert.deepEqual(rows.map((r) => [r.day, r.measure, r.country, r.n]), [
    ["2026-12-01", "business_accounts", "AU", 1],
    ["2026-12-01", "end_users", "GB", 1],
    ["2026-12-01", "end_users", null, 5],
    ["2026-12-02", "end_users", "AU", 3],
  ]);
  assert.deepEqual([...MEASURES].sort(), ["business_accounts", "end_users"]);
});

test("counts: test-domain and staff emails are left out, real ones count", () => {
  for (const e of ["a@example.com", "a@EXAMPLE.org", "a@test.com", "a@mailinator.com", "a@yopmail.com", "a@nexus-test.io",
    "a@shop.test", "a@x.example", "a@x.invalid", "a@localhost.localhost", "jo+test@gmail.com", "Jo+Test2@outlook.com",
    "staff@myhitch.com.au", "Staff@MYHITCH.COM.AU"]) {
    assert.ok(isTestOrStaffEmail(e), e);
  }
  for (const e of ["jo@gmail.com", "jo+news@gmail.com", "a@contest.com", "a@test.com.au", "a@example.com.au", "a@notmyhitch.com.au", "a@testing.io"]) {
    assert.ok(!isTestOrStaffEmail(e), e);
  }
});

test("counts: country is the sign-up country, else AU from an ABN or a +61 phone, else unknown", () => {
  assert.equal(countryOf({ country: "nz", abns: ["51824753556"], phones: ["+61 400 000 000"] }), "NZ");
  assert.equal(countryOf({ country: null, accountCountry: "gb" }), "GB");
  assert.equal(countryOf({ country: null, phones: ["+61 (4) 1234-5678"] }), "AU");
  assert.equal(countryOf({ country: "Australia", abns: ["51 824 753 556"] }), "AU");
  assert.equal(countryOf({ country: null, abns: ["n/a"], phones: ["0412 345 678", "+64 21 000 000"] }), null);
  assert.equal(countryOf({ country: null }), null);
  assert.deepEqual(countsData([
    { day: "2026-12-01", measure: "end_users", country: null, abns: [], phones: ["+61400000000"], n: 1 },
    { day: "2026-12-01", measure: "end_users", country: null, abns: [], phones: [], n: 2 },
  ]).map((r) => [r.country, r.n]), [["AU", 1], [null, 2]]);
});

test("counts route: 401 without the key, 400 on a bad range, before any database read", async () => {
  // Load the real route under plain Node: "server-only" is empty, "@/..." is src/, and
  // extensionless imports inside src/ are .ts files (next/server is next/server.js).
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
      if (specifier === "next/server") return next("next/server.js", context);
      if (specifier.startsWith("@/")) return next(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
      if (specifier.startsWith(".") && context.parentURL?.includes("/src/") && !/\.[a-z]+$/.test(specifier)) return next(`${specifier}.ts`, context);
      return next(specifier, context);
    },
  });
  process.env.NEXBOARD_API_KEY = "test-key";
  const { GET } = await import("../src/app/api/nexboard/counts/route.ts");
  const url = "https://nexus.test/api/nexboard/counts/";
  const noKey = await GET(new Request(url));
  assert.equal(noKey.status, 401);
  assert.deepEqual(await noKey.json(), { error: "Unauthorized" });
  const bad = await GET(new Request(`${url}?from=2026-12-10&to=2026-12-01`, { headers: { "x-api-key": "test-key" } }));
  assert.equal(bad.status, 400);
  assert.equal(bad.headers.get("cache-control"), "no-store");
  assert.ok(typeof (await bad.json()).error === "string");
});

// --- business_accounts_v1 and account_terms_v1 ------------------------------------

const BIZ_FIELDS = ["accountId", "portalUserId", "emailHash", "name", "legalName", "abn", "country", "status", "createdAt", "subscriptions", "fees", "terms"];
const termsRow = (over) => ({
  termsId: "t1", feeRateBp: null, feeReset: false, subscriptionAdjustBp: null, effectiveFrom: "2026-12-01T00:00:00Z",
  effectiveUntil: null, status: "applied", receivedAt: "2026-12-01T00:00:00Z", ...over,
});
const FEES = [{ itemId: "commission_purchase_rental", rateBp: 3000, unit: "video_sale" }, { itemId: "tip_platform_fee", rateBp: TIP_PLATFORM_FEE_BP, unit: "tip" }];
const biz = (terms) => ({
  accountId: "a1", portalUserId: "auth0|abc", emailHash: "f".repeat(64), name: "Shop", legalName: "Shop Pty Ltd", abn: "12 345 678 901",
  country: "AU", status: "active", createdAt: "2026-10-01T00:00:00Z", terms,
  subscriptions: [{ id: "s1", itemId: "business_month", status: "active", currency: "AUD", interval: "month", amountCents: 2900, currentPeriodEnd: "2027-01-01T00:00:00.000Z", listAmountCents: 2900 }],
});

test("business accounts: every field; the business's own fee replaces the catalogue's, the list rate stays", () => {
  const plain = businessAccount(biz([]), FEES, Date.parse("2026-12-19T00:00:00Z"));
  same(plain, BIZ_FIELDS);
  assert.equal(plain.abn, "12345678901");
  assert.equal(plain.terms, null);
  assert.deepEqual(plain.fees.map((f) => [f.rateBp, f.listRateBp]), [[3000, 3000], [1000, 1000]]);
  same(plain.subscriptions[0], ["subscriptionId", "itemId", "status", "currency", "interval", "listAmountCents", "amountCents", "renewsAt"]);

  const own = businessAccount(biz([termsRow({ feeRateBp: 500, subscriptionAdjustBp: -1500 })]), FEES, Date.parse("2026-12-19T00:00:00Z"));
  assert.deepEqual(own.fees.map((f) => [f.itemId, f.rateBp, f.listRateBp]), [["commission_purchase_rental", 500, 3000], ["tip_platform_fee", 500, 1000]]);
  assert.deepEqual([own.subscriptions[0].listAmountCents, own.subscriptions[0].amountCents], [2900, 2465]);
  assert.deepEqual(own.terms, { termsId: "t1", feeRateBp: 500, feeAmountCents: null, subscriptionAdjustBp: -1500, from: "2026-12-01T00:00:00Z", until: null });
});

test("terms: start at effectiveFrom, end at effectiveUntil, a later row replaces only what it sets, reset goes back", () => {
  const rows = [
    termsRow({ termsId: "a", feeRateBp: 500, subscriptionAdjustBp: 1000, effectiveUntil: "2027-06-01T00:00:00Z" }),
    termsRow({ termsId: "b", subscriptionAdjustBp: -2000, effectiveFrom: "2027-01-01T00:00:00Z", receivedAt: "2026-12-10T00:00:00Z" }),
    termsRow({ termsId: "c", feeReset: true, effectiveFrom: "2027-03-01T00:00:00Z", receivedAt: "2026-12-11T00:00:00Z" }),
    termsRow({ termsId: "x", feeRateBp: 0, status: "refused" }),
  ];
  const at = (d) => termsAt(rows, Date.parse(d));
  assert.deepEqual([at("2026-11-30T00:00:00Z").feeRateBp, at("2026-11-30T00:00:00Z").adjustBp], [null, 0]);
  assert.deepEqual([at("2026-12-15T00:00:00Z").feeRateBp, at("2026-12-15T00:00:00Z").adjustBp], [500, 1000]);
  assert.deepEqual([at("2027-02-01T00:00:00Z").feeRateBp, at("2027-02-01T00:00:00Z").adjustBp], [500, -2000]);
  assert.deepEqual([at("2027-03-02T00:00:00Z").feeRateBp, at("2027-03-02T00:00:00Z").adjustBp], [null, -2000]);
  assert.equal(termsAt([rows[0]], Date.parse("2027-06-01T00:00:00Z")).feeRateBp, null);
  assert.equal(adjustedCents(2900, 1000), 3190);
  assert.equal(adjustedCents(999, -1500), 849);
});

test("terms requests: bad bodies are 400s, wrong values refused with the standard's codes", () => {
  assert.ok("error" in parseTerms("a1", null));
  assert.ok("error" in parseTerms("a1", { fee: { rateBp: 500 } }));
  assert.ok("error" in parseTerms("a1", { termsId: "t", effectiveFrom: "soon" }));
  const t = (body) => parseTerms("a1", { termsId: "t1", ...body }).terms;
  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.equal(refusalOf(t({ fee: { rateBp: 500 } }), false, now).code, "unknown_account");
  assert.equal(refusalOf(t({ fee: { rateBp: 500 } }), true, now), null);
  assert.equal(refusalOf(t({ subscriptionAdjustBp: -1500, notice: false }), true, now), null);
  assert.equal(refusalOf(t({}), true, now).code, "invalid_value");
  assert.equal(refusalOf(t({ fee: { rateBp: 10_001 } }), true, now).code, "invalid_value");
  assert.equal(refusalOf(t({ subscriptionAdjustBp: 1.5 }), true, now).code, "invalid_value");
  assert.equal(refusalOf(t({ fee: { rateBp: 500, reset: true } }), true, now).code, "invalid_value");
  assert.equal(refusalOf(t({ fee: { amountCents: 150 } }), true, now).code, "not_supported");
  assert.equal(refusalOf(t({ fee: { reset: true }, effectiveUntil: "2026-12-01T00:00:00Z" }), true, now).code, "invalid_value");
  const mail = termsNoticeMail(t({ subscriptionAdjustBp: 1000, effectiveUntil: "2027-12-31T13:00:00Z" }), "2027-02-01T00:00:00Z");
  assert.match(mail.text, /10% more/);
  assert.match(mail.text, /1 January 2028/);
});

test("customer price text follows the prices in effect: yearly saving in whole percent, prices as $", () => {
  assert.equal(yearlySavingPercent(PLAN_CATALOG.premium.prices), 17); // 9900 vs 12 x 999
  assert.equal(yearlySavingPercent(PLAN_CATALOG.business.prices), 17); // 29000 vs 12 x 2900
  assert.equal(yearlySavingPercent(PLAN_CATALOG.family.prices), 0); // month-only
  assert.equal(yearlySavingPercent({ month: 3900, year: 29000 }), 38); // NexBoard raised only the monthly price
  assert.equal(yearlySavingPercent({ month: 1000, year: 13000 }), 0); // a yearly price above 12 months never says "save"
  assert.equal(formatAud(1499), "$14.99");
  assert.equal(formatAud(29000), "$290");
});

test("plan prices from NexBoard: the catalogue shows them with their start, moves wait 30 days after the email", () => {
  const set = catalogueItems({
    ...catalogueIn,
    plans: { ...catalogueIn.plans, premium: { ...catalogueIn.plans.premium, prices: { month: 1199, year: 9900 } } },
    priceFrom: { premium_month: "2027-01-10T00:00:00.000Z" },
  });
  const p = set.find((i) => i.id === "premium_month");
  assert.equal(p.amountCents, 1199);
  assert.equal(p.effectiveFrom, "2027-01-10T00:00:00.000Z");
  assert.equal(set.find((i) => i.id === "premium_year").effectiveFrom, items.find((i) => i.id === "premium_year").effectiveFrom);
  assert.notEqual(plansData(set).catalogueVersion, plansData(items).catalogueVersion);

  assert.deepEqual(planOfItem("business_year"), { plan: "business", interval: "year" });
  assert.equal(planOfItem("enterprise"), null);
  assert.equal(planOfItem("commission_ppv"), null);

  // 30 days after the email, or the price's own start when that is later
  assert.equal(moveAt("2027-01-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"), "2027-01-31T00:00:00.000Z");
  assert.equal(moveAt("2027-01-01T00:00:00.000Z", "2027-03-01T00:00:00.000Z"), "2027-03-01T00:00:00.000Z");

  const mail = planMoveMail({
    planName: "Nexus Premium (monthly)", interval: "month", fromCents: 999, toCents: 1199,
    noticeAt: "2027-01-01T00:00:00.000Z", effectiveFrom: "2027-01-01T00:00:00.000Z", accountUrl: "https://nexus.test/account/subscriptions/",
  });
  assert.equal(mail.subject, "Your Nexus Premium (monthly) price is changing");
  assert.match(mail.text, /from \$9\.99 to \$11\.99 a month/);
  assert.match(mail.text, /on or after 31 January 2027/);
  assert.match(mail.html, /<a href="https:\/\/nexus\.test\/account\/subscriptions\/">/);
});

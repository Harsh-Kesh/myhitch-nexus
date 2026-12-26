// node --experimental-strip-types --no-warnings --test tests/nexboard-admin.test.mjs
// What NexBoard may send to make the decisions only a Nexus admin could make before.
import assert from "node:assert/strict";
import { test } from "node:test";

const { parseReview, parseAccountStatus, parseLiveAction, isReviewType } = await import("../src/lib/nexboard/adminRules.ts");

test("only the four kinds of item can be reviewed", () => {
  for (const t of ["moderation", "campaign", "organisation", "enterprise"]) assert.equal(isReviewType(t), true);
  assert.equal(isReviewType("payout"), false);
  assert.equal(isReviewType("copyright"), false, "copyright claims go through legal matters");
});

test("a decision is approved or rejected, and a rejection needs a reason", () => {
  assert.deepEqual(parseReview("campaign", { status: "approved" }), { decision: { status: "approved", reasons: [] } });
  assert.match(parseReview("campaign", { status: "maybe" }).error, /approved/);
  assert.match(parseReview("campaign", { status: "rejected" }).error, /reason/);
  assert.match(parseReview("campaign", { status: "rejected", reasons: ["  "] }).error, /reason/);
  assert.match(parseReview("campaign", null).error, /JSON/);
  assert.deepEqual(parseReview("organisation", { status: "rejected", reasons: [" ABN not active "] }).decision, {
    status: "rejected",
    reasons: ["ABN not active"],
  });
  assert.match(parseReview("campaign", { status: "rejected", reasons: Array(11).fill("x") }).error, /10/);
});

test("a moderation decision defaults its action from the status, and the two must agree", () => {
  assert.equal(parseReview("moderation", { status: "approved" }).decision.action, "approve");
  assert.equal(parseReview("moderation", { status: "rejected", reasons: ["spam"] }).decision.action, "reject");
  assert.equal(parseReview("moderation", { status: "rejected", reasons: ["spam"], action: "remove" }).decision.action, "remove");
  assert.match(parseReview("moderation", { status: "approved", action: "remove" }).error, /doesn't go with/);
  assert.match(parseReview("moderation", { status: "rejected", reasons: ["x"], action: "suspend" }).error, /action must be/);
  assert.equal(parseReview("moderation", { status: "rejected", reasons: ["x"], issueStrike: true }).decision.issueStrike, true);
  assert.equal(parseReview("moderation", { status: "approved", issueStrike: true }).decision.issueStrike, false, "no strike on an approval");
  assert.match(parseReview("campaign", { status: "approved", action: "approve" }).error, /only for moderation/);
});

test("approving an Enterprise application needs the agreed price and how often it's billed", () => {
  assert.match(parseReview("enterprise", { status: "approved" }).error, /priceCents/);
  assert.match(parseReview("enterprise", { status: "approved", priceCents: 0, interval: "month" }).error, /priceCents/);
  assert.match(parseReview("enterprise", { status: "approved", priceCents: 12.5, interval: "month" }).error, /priceCents/);
  assert.match(parseReview("enterprise", { status: "approved", priceCents: 50000, interval: "week" }).error, /interval/);
  assert.deepEqual(parseReview("enterprise", { status: "approved", priceCents: 50000, interval: "year" }).decision, {
    status: "approved",
    reasons: [],
    priceCents: 50000,
    interval: "year",
  });
  assert.equal(parseReview("enterprise", { status: "rejected", reasons: ["no deal"] }).decision.priceCents, undefined);
});

test("an account can be suspended or made active again, with a reason", () => {
  assert.deepEqual(parseAccountStatus({ status: "suspended", reason: "Repeated spam uploads" }), {
    status: "suspended",
    reason: "Repeated spam uploads",
  });
  assert.match(parseAccountStatus({ status: "closed", reason: "Repeated spam" }).error, /active/);
  assert.match(parseAccountStatus({ status: "suspended", reason: "short" }).error, /reason/);
  assert.match(parseAccountStatus(null).error, /JSON/);
});

test("a live stream can be ended, muted, age-restricted or warned, with a reason", () => {
  for (const action of ["terminate", "disable-chat", "age-gate", "warn"]) {
    assert.equal(parseLiveAction({ action, reason: "Breaks the guidelines" }).action, action);
  }
  assert.match(parseLiveAction({ action: "delete", reason: "Breaks the guidelines" }).error, /action must be/);
  assert.match(parseLiveAction({ action: "terminate" }).error, /reason/);
});

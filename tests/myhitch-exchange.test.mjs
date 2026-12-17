// node --experimental-strip-types --no-warnings --test tests/myhitch-exchange.test.mjs
// Signing, refusals and form rules for the Exchange Hub page. No network and no real secret.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import { after, before, beforeEach, test } from "node:test";

// "server-only" exists to break browser bundles; it has nothing to run here.
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "server-only"
      ? { url: "data:text/javascript,export{}", shortCircuit: true }
      : next(specifier, context),
});

const { callExchange, signExchange } = await import("../src/lib/server/myhitch-exchange.ts");
const { checkPost, dayFromNow, EMPTY_DRAFT, toCents } = await import("../src/components/sponsors/post-rules.ts");

const SECRET = "example-secret-only-for-this-test-0001";
let hub;
let answer;
let seen;
let logged;
const realError = console.error;

before(async () => {
  hub = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      seen = { method: req.method, url: req.url, headers: req.headers, body };
      res.writeHead(answer.status, { "Content-Type": "application/json" });
      res.end(typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body));
    });
  });
  await new Promise((done) => hub.listen(0, "127.0.0.1", done));
  console.error = (...args) => logged.push(args.join(" "));
});

after(() => {
  console.error = realError;
  hub.close();
});

beforeEach(() => {
  logged = [];
  seen = null;
  process.env.MYHITCH_HUB_URL = `http://127.0.0.1:${hub.address().port}/`;
  process.env.MYHITCH_EXCHANGE_SECRET = SECRET;
});

test("the signature matches MYHitch's published example", () => {
  assert.equal(
    signExchange(
      SECRET,
      "1797400000",
      "3f1c2a52-7f0b-4f0e-9c59-5a6f0c2d8e11",
      "/v1/exchange/private/nexus/posts/list",
      '{"siteToken":"example-session-token"}',
    ),
    "dabdc307a4f3b2683753fff66ad873d85f749cac9a5f369dd3063836a67e1ca1",
  );
});

test("a call is signed over the exact body it sends, with no Origin", async () => {
  answer = { status: 200, body: { posts: [] } };
  const out = await callExchange("posts/list", { siteToken: "tök€n" });
  assert.deepEqual(out, { status: 200, body: { posts: [] } });
  assert.equal(seen.method, "POST");
  assert.equal(seen.url, "/v1/exchange/private/nexus/posts/list");
  assert.equal(seen.headers.origin, undefined);
  assert.match(seen.headers["x-myhitch-timestamp"], /^\d{10}$/);
  assert.equal(
    seen.headers["x-myhitch-signature"],
    signExchange(SECRET, seen.headers["x-myhitch-timestamp"], seen.headers["x-myhitch-nonce"], seen.url, seen.body),
  );
});

test("every call uses a new nonce", async () => {
  answer = { status: 200, body: {} };
  await callExchange("check", {});
  const first = seen.headers["x-myhitch-nonce"];
  await callExchange("check", {});
  assert.notEqual(seen.headers["x-myhitch-nonce"], first);
});

test("without the settings it says it isn't open, and calls nothing", async () => {
  delete process.env.MYHITCH_EXCHANGE_SECRET;
  const out = await callExchange("check", {});
  assert.equal(out.status, 503);
  assert.equal(out.body.code, "not_live");
  assert.equal(seen, null);
});

test("our own mistakes are logged without the session, and shown only as 'isn't answering'", async () => {
  for (const [status, body] of [
    [401, { error: "Bad signature.", code: "bad_signature" }],
    [401, { error: "Expired.", code: "expired" }],
    [403, { error: "Server only.", code: "server_only" }],
    [409, { error: "Replayed.", code: "replayed" }],
    [413, { error: "Too large.", code: "too_large" }],
    [400, { error: "Not an object." }],
    [404, { error: "No such call." }],
    [500, { error: "Boom." }],
    [502, "<html>bad gateway</html>"],
  ]) {
    answer = { status, body };
    logged = [];
    const out = await callExchange("check", { siteToken: "private-session" });
    assert.equal(out.status, 502, `${status}`);
    assert.equal(out.body.code, "hub_down", `${status}`);
    assert.equal(logged.length, 1);
    assert.doesNotMatch(logged[0], /private-session|example-secret/);
  }
});

test("refusals meant for the business are passed on", async () => {
  for (const [status, code] of [
    [403, "owner_only"],
    [403, "not_approved"],
    [403, null],
    [404, "not_found"],
    [409, "duplicate"],
    [422, null],
    [429, "too_many"],
    [502, "site_unavailable"],
    [503, "not_live"],
  ]) {
    answer = { status, body: { error: "Words for the business.", ...(code ? { code } : {}) } };
    const out = await callExchange("posts", {});
    assert.equal(out.status, status);
    assert.equal(out.body.code, code);
  }
});

test("'sign in again' isn't a 401, so our page doesn't think its own login ended", async () => {
  for (const body of [{ code: "sign_in" }, { siteLoginRequired: true }]) {
    answer = { status: 401, body: { error: "Sign in again.", ...body } };
    const out = await callExchange("check", {});
    assert.equal(out.status, 409);
    assert.equal(out.body.code, "sign_in");
  }
});

test("a hub that can't be reached is 'isn't answering'", async () => {
  process.env.MYHITCH_HUB_URL = "http://127.0.0.1:1";
  assert.equal((await callExchange("check", {})).body.code, "hub_down");
});

test("dollars become whole cents, and only real amounts are accepted", () => {
  assert.equal(toCents("250"), 25000);
  assert.equal(toCents("$1,250.50"), 125050);
  assert.equal(toCents("19.99"), 1999);
  assert.equal(toCents("0"), 0);
  assert.equal(toCents("1000000"), 100_000_000);
  for (const bad of ["1000000.01", "-5", "abc", "1.234", ""]) assert.equal(toCents(bad), null, bad);
});

test("each type of post sends only its own fields", () => {
  const full = {
    ...EMPTY_DRAFT,
    title: "  A title  ",
    needs: ["money"],
    lookingFor: ["partner"],
    packages: [{ key: 1, name: "Gold", price: "10", gives: "" }],
  };
  const wanted = checkPost({ ...full, kind: "wanted" });
  assert.deepEqual(wanted.errors, {});
  assert.deepEqual(wanted.post, {
    kind: "wanted",
    title: "A title",
    needs: ["money"],
    packages: [{ name: "Gold", cents: 1000 }],
  });
  assert.deepEqual(checkPost({ ...full, kind: "available" }).post, {
    kind: "available",
    title: "A title",
    needs: ["money"],
  });
  assert.deepEqual(checkPost({ ...full, kind: "project" }).post, {
    kind: "project",
    title: "A title",
    lookingFor: ["partner"],
  });
});

test("the form catches what the hub would refuse", () => {
  const { errors } = checkPost({
    ...EMPTY_DRAFT,
    title: "ab",
    budget: "lots",
    closesOn: dayFromNow(-1),
    packages: [
      { key: 1, name: "Gold", price: "10", gives: "" },
      { key: 2, name: "gold", price: "", gives: "" },
    ],
  });
  assert.deepEqual(Object.keys(errors).sort(), ["budget", "closesOn", "name-2", "needs", "price-2", "title"]);
  assert.ok(checkPost({ ...EMPTY_DRAFT, closesOn: dayFromNow(367) }).errors.closesOn);
  assert.ok(!checkPost({ ...EMPTY_DRAFT, closesOn: dayFromNow(366) }).errors.closesOn);
});

// node --experimental-strip-types --no-warnings --test tests/myhitch-exchange-who.test.mjs
// What the Exchange Hub is told about a Nexus session. The database is a stand-in.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, before, beforeEach, test } from "node:test";

const SRC = new URL("../src/", import.meta.url);
const inline = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true });

registerHooks({
  resolve: (specifier, context, next) => {
    if (specifier === "server-only") return inline("export{}");
    if (/^next\/\w+$/.test(specifier)) return next(`${specifier}.js`, context);
    if (!context.parentURL?.startsWith(SRC.href) && !specifier.startsWith("../src/")) return next(specifier, context);
    if (specifier === "./db") {
      return inline(
        "export const query = async (...a) => globalThis.fakeDb(...a);" +
          "export const queryOne = async (...a) => (await globalThis.fakeDb(...a))[0] ?? null;",
      );
    }
    const path = specifier.startsWith("@/") ? new URL(specifier.slice(2), SRC).href : specifier;
    return next(/^(file:|\.)/.test(path) && !path.endsWith(".ts") ? `${path}.ts` : path, context);
  },
});

const { NextRequest } = await import("next/server.js");
const { GET } = await import("../src/app/api/myhitch-exchange/who/route.ts");

const TOKEN = "ab".repeat(32);
const realError = console.error;
let person;
let logged;

before(() => {
  console.error = (...args) => logged.push(args.join(" "));
});
after(() => {
  console.error = realError;
});
beforeEach(() => {
  logged = [];
  person = { roles: ["business"], channel: "channel-1", orgRole: "owner", auth0: "auth0|owner" };
  globalThis.fakeDb = (sql) => {
    if (sql.includes("from sessions")) return person ? [{ id: "account-1" }] : [];
    if (sql.includes("from account_roles")) return person.roles.map((role) => ({ role }));
    if (sql.includes("a.auth0_user_id")) {
      assert.match(sql, /m\.org_role = 'owner'/);
      return person.orgRole === "owner" ? [{ auth0_user_id: person.auth0 }] : [];
    }
    if (sql.includes("from memberships")) return person.channel ? [{ organization_id: person.channel }] : [];
    throw new Error(`Unexpected query: ${sql}`);
  };
});

const ask = async (cookie = `nx_session=${TOKEN}`, query = "") => {
  const res = await GET(
    new NextRequest(`http://localhost/api/myhitch-exchange/who/${query}`, { headers: cookie ? { cookie } : {} }),
  );
  assert.equal(res.headers.get("cache-control"), "no-store");
  return { status: res.status, body: await res.json() };
};

test("a channel's owner gets their own login id and nothing else", async () => {
  assert.deepEqual(await ask(), { status: 200, body: { auth0UserId: "auth0|owner" } });
});

test("anyone who may not post gets null", async () => {
  const owner = person;
  for (const change of [{ orgRole: "member" }, { roles: ["viewer"] }, { channel: null }, { auth0: null }]) {
    person = { ...owner, ...change };
    assert.deepEqual(await ask(), { status: 200, body: { auth0UserId: null } }, JSON.stringify(change));
  }
});

test("a missing or ended session is a 401", async () => {
  assert.equal((await ask("")).status, 401);
  person = null;
  assert.equal((await ask()).status, 401);
});

test("an id sent with the request is ignored", async () => {
  person.orgRole = "member";
  assert.deepEqual((await ask(undefined, "?auth0UserId=auth0|someone")).body, { auth0UserId: null });
});

test("a failure is a 500, and the session is never logged", async () => {
  globalThis.fakeDb = () => {
    throw new Error("database is away");
  };
  const out = await ask();
  assert.equal(out.status, 500);
  assert.equal(out.body.auth0UserId, undefined);
  assert.equal(logged.length, 1);
  assert.ok(!logged[0].includes(TOKEN));
});

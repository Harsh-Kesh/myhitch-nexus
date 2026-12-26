// node --experimental-strip-types --no-warnings --test tests/portal-business.test.mjs
// "Sign in with MYHitch Business": a business the portal has approved becomes a business on
// Nexus; everyone else stays a personal account. Both databases are stand-ins.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, before, beforeEach, test } from "node:test";

const SRC = new URL("../src/", import.meta.url);
const inline = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true });

registerHooks({
  resolve: (specifier, context, next) => {
    if (specifier === "server-only") return inline("export{}");
    if (!context.parentURL?.startsWith(SRC.href) && !specifier.startsWith("../src/")) return next(specifier, context);
    if (specifier === "./db") {
      return inline(
        "export const query = async (...a) => globalThis.fakeDb(...a);" +
          "export const queryOne = async (...a) => (await globalThis.fakeDb(...a))[0] ?? null;",
      );
    }
    if (specifier === "./portalDb") {
      return inline(
        "export class PortalDbError extends Error {}" +
          "export const loadPortalProfile = async () => globalThis.portal.profile;" +
          "export const loadPortalBusiness = async () => globalThis.portal.business();",
      );
    }
    if (specifier === "./channelProvisioning") {
      return inline("export const provisionChannelForRole = async (...a) => { globalThis.provisioned.push(a); return 'org-new'; };");
    }
    if (specifier === "./session") {
      return inline("export const createSession = async () => ({ token: 'tok', maxAgeSeconds: 60 });");
    }
    if (specifier === "./legalAcceptance") return inline("export const recordSignUpAcceptances = async () => {};");
    return next(/^(file:|\.)/.test(specifier) && !specifier.endsWith(".ts") ? `${specifier}.ts` : specifier, context);
  },
});

const { signInPortalUser } = await import("../src/lib/server/portalSignIn.ts");
const { isPortalBusinessApproved } = await import("../src/lib/portalApproval.ts");

const VERIFIED = { details_submitted: true, charges_enabled: true, requirements_due: [] };
const realError = console.error;
let state;
let writes;
let logged;

before(() => {
  console.error = (...args) => logged.push(args.join(" "));
});
after(() => {
  console.error = realError;
});

beforeEach(() => {
  logged = [];
  writes = [];
  globalThis.provisioned = [];
  // An existing Nexus account, already linked, with its personal channel.
  state = {
    linked: true,
    earns: false,
    channel: { id: "org-1", type: "creator", name: "sam" },
  };
  globalThis.portal = {
    profile: { email: "sam@example.com", emailVerified: true },
    business: async () => ({ approved: true, name: "Sam's Films", country: "AU" }),
  };
  globalThis.fakeDb = (sql, params) => {
    if (sql.includes("from accounts where auth0_user_id")) {
      return state.linked ? [{ id: "acct-1", status: "active", must_change_password: false }] : [];
    }
    if (sql.includes("update accounts set auth0_user_id")) return [];
    if (sql.includes("select id from accounts where lower(email)")) return [];
    if (sql.includes("insert into accounts")) return [{ id: "acct-new", status: "active", must_change_password: false }];
    if (sql.includes("as earns")) {
      return [{ email: "sam@example.com", full_name: "Sam", country: null, earns: state.earns }];
    }
    if (sql.includes("from memberships m join organizations o")) return state.channel ? [state.channel] : [];
    if (/insert into account_roles|update organizations|insert into organization_verification/.test(sql)) {
      writes.push({ sql, params });
      return [];
    }
    throw new Error(`Unexpected query: ${sql}`);
  };
});

const signIn = () => signInPortalUser("auth0|sam", { userAgent: null, ip: null });
const roleWrites = (role) => writes.filter((w) => w.sql.includes("insert into account_roles") && w.sql.includes(`'${role}'`));

test("an approved business gets the verified business role, and its personal channel becomes its business channel", async () => {
  const result = await signIn();
  assert.equal(result.ok, true);
  assert.equal(roleWrites("business").length, 1);
  assert.match(roleWrites("business")[0].sql, /do update set verified = true/);
  const update = writes.find((w) => w.sql.includes("update organizations"));
  assert.ok(update, "the channel is turned into a business channel");
  assert.match(update.sql, /type = 'business'/);
  assert.match(update.sql, /where id = \$1 and type = 'creator'/);
  assert.deepEqual(update.params, ["org-1", "Sam's Films"], "still the automatic name, so it takes the business name");
  assert.ok(writes.some((w) => w.sql.includes("insert into organization_verification")));
});

test("a channel the person already named keeps its name", async () => {
  state.channel = { id: "org-1", type: "creator", name: "Sam's travel videos" };
  await signIn();
  assert.deepEqual(writes.find((w) => w.sql.includes("update organizations")).params, ["org-1", null]);
});

test("a business that isn't approved stays a personal account", async () => {
  globalThis.portal.business = async () => ({ approved: false, name: "Sam's Films", country: "AU" });
  const result = await signIn();
  assert.equal(result.ok, true);
  assert.deepEqual(writes, []);
});

test("someone with no business registration stays a personal account", async () => {
  globalThis.portal.business = async () => null;
  assert.equal((await signIn()).ok, true);
  assert.deepEqual(writes, []);
});

test("if the portal can't be read, sign-in still works and nothing changes", async () => {
  globalThis.portal.business = async () => {
    throw new Error("portal down");
  };
  const result = await signIn();
  assert.equal(result.ok, true);
  assert.deepEqual(writes, []);
  assert.ok(logged.some((line) => line.includes("could not read the portal")));
});

test("a creator's own channel is left as it is; only the role is added", async () => {
  state.earns = true;
  await signIn();
  assert.equal(roleWrites("business").length, 1);
  assert.ok(!writes.some((w) => w.sql.includes("update organizations")));
});

test("an approved business with no channel gets a new business channel named after it", async () => {
  state.channel = null;
  await signIn();
  assert.equal(globalThis.provisioned.length, 1);
  const [accountId, role, input] = globalThis.provisioned[0];
  assert.equal(accountId, "acct-1");
  assert.equal(role, "business");
  assert.equal(input.orgName, "Sam's Films");
});

test("a first sign-in by an approved business opens the account and makes it a business", async () => {
  state.linked = false;
  const result = await signIn();
  assert.equal(result.ok, true);
  assert.equal(roleWrites("viewer").length, 1);
  assert.equal(roleWrites("business").length, 1);
});

test("the portal's approval rule: all three have to agree", () => {
  const ok = { progressStatus: "submitted", reviewStatus: "approved", stripe: VERIFIED };
  assert.equal(isPortalBusinessApproved(ok), true);
  assert.equal(isPortalBusinessApproved({ ...ok, progressStatus: "in_review" }), true);
  assert.equal(isPortalBusinessApproved({ ...ok, progressStatus: "approved" }), true);
  assert.equal(isPortalBusinessApproved({ ...ok, progressStatus: "in_progress" }), false);
  assert.equal(isPortalBusinessApproved({ ...ok, progressStatus: "rejected" }), false);
  assert.equal(isPortalBusinessApproved({ ...ok, progressStatus: undefined }), false);
  assert.equal(isPortalBusinessApproved({ ...ok, reviewStatus: "pending" }), false);
  assert.equal(isPortalBusinessApproved({ ...ok, stripe: null }), false);
  assert.equal(isPortalBusinessApproved({ ...ok, stripe: { ...VERIFIED, charges_enabled: false } }), false);
  assert.equal(isPortalBusinessApproved({ ...ok, stripe: { ...VERIFIED, requirements_due: ["individual.verification.document"] } }), false);
  assert.equal(isPortalBusinessApproved({ ...ok, stripe: { ...VERIFIED, requirements_due: null } }), false);
});

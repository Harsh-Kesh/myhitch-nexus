// Server-only. Turns a redeemed MYHitch Business Portal ticket (an Auth0 user id the portal
// vouched for) into a Nexus account and a normal Nexus session — the web twin of
// /api/hub/session/, which does the same for the MYHitch mobile app.
//
// The account is found the same way /api/hub/session/ finds it:
//  1. already linked to this MYHitch identity (accounts.auth0_user_id);
//  2. an existing Nexus account with the same email — linked, so its channel, videos and
//     purchases stay attached. Only when the portal says that email is verified (the portal
//     only mints tickets for verified emails, but this is checked again here);
//  3. otherwise a new Nexus viewer account, set up exactly like a Google sign-up
//     (viewer role, default viewer channel, sign-up acceptances — the portal already showed
//     the person Nexus's legal documents before minting the ticket).
//
// The account has no Nexus password unless it already had one: it's opened through the portal.
// Anyone with a MYHitch Business login can open Nexus this way (the portal doesn't gate Nexus on
// business approval). After the account is found, portalBusiness.ts checks the portal: a business
// the portal has approved and Stripe has verified gets the business role and a business channel,
// on every sign-in, so an approval that came later is picked up. Everyone else stays a personal
// account, which can post short videos but can't earn.
import "server-only";
import { provisionChannelForRole } from "./channelProvisioning";
import { query, queryOne } from "./db";
import { recordSignUpAcceptances } from "./legalAcceptance";
import { applyPortalBusinessApproval } from "./portalBusiness";
import { loadPortalProfile } from "./portalDb";
import { createSession } from "./session";

export type PortalSignInResult =
  | { ok: true; accountId: string; token: string; maxAgeSeconds: number | undefined; mustChangePassword: boolean }
  | { ok: false; status: number; error: string };

export async function signInPortalUser(
  auth0UserId: string,
  meta: { userAgent: string | null; ip: string | null },
): Promise<PortalSignInResult> {
  let account = await queryOne<{ id: string; status: string; must_change_password: boolean }>(
    `select id, status, must_change_password from accounts where auth0_user_id = $1`,
    [auth0UserId],
  );

  if (!account) {
    // Throws PortalDbError if the portal can't be read — the route turns that into a 502.
    const profile = await loadPortalProfile(auth0UserId);
    if (!profile) {
      return { ok: false, status: 403, error: "We couldn't find your MYHitch Business account. Please sign in again." };
    }
    if (!profile.emailVerified || !/.+@.+\..+/.test(profile.email)) {
      return { ok: false, status: 403, error: "Please verify your email address with MYHitch first, then sign in again." };
    }

    account = await queryOne<{ id: string; status: string; must_change_password: boolean }>(
      `update accounts set auth0_user_id = $2
         where lower(email) = $1 and auth0_user_id is null
       returning id, status, must_change_password`,
      [profile.email, auth0UserId],
    );

    if (!account) {
      const existing = await queryOne<{ id: string }>(`select id from accounts where lower(email) = $1`, [profile.email]);
      if (existing) {
        // Same email, but already linked to a DIFFERENT MYHitch identity. Never re-link silently.
        return {
          ok: false,
          status: 409,
          error: "This email is already linked to another MYHitch account on Nexus. Contact support.",
        };
      }
      const fullName = profile.email.split("@")[0];
      const created = await queryOne<{ id: string; status: string; must_change_password: boolean }>(
        `insert into accounts (email, full_name, auth0_user_id)
         values ($1, $2, $3)
         on conflict do nothing
         returning id, status, must_change_password`,
        [profile.email, fullName, auth0UserId],
      );
      if (!created) {
        // Lost a race with a concurrent first sign-in of the same person: that one created it.
        account = await queryOne<{ id: string; status: string; must_change_password: boolean }>(
          `select id, status, must_change_password from accounts where auth0_user_id = $1`,
          [auth0UserId],
        );
      } else {
        account = created;
        await recordSignUpAcceptances(created.id, meta.ip, { publisher: false });
        await query(
          `insert into account_roles (account_id, role, verified)
           values ($1, 'viewer', true)
           on conflict (account_id, role) do nothing`,
          [created.id],
        );
        await provisionChannelForRole(created.id, "viewer", { name: fullName, email: profile.email, country: null });
      }
    }
  }

  if (!account) {
    return { ok: false, status: 500, error: "Could not open your Nexus account. Please try again." };
  }
  if (account.status === "suspended" || account.status === "closed") {
    return {
      ok: false,
      status: 403,
      error: "This account has been suspended. Contact support if you think this is a mistake.",
    };
  }

  await applyPortalBusinessApproval(account.id, auth0UserId);

  const session = await createSession(account.id, { remember: true, userAgent: meta.userAgent, ip: meta.ip });
  return {
    ok: true,
    accountId: account.id,
    token: session.token,
    maxAgeSeconds: session.maxAgeSeconds,
    mustChangePassword: account.must_change_password,
  };
}

// Server-only. The MYHitch Business Portal's own Supabase database, read with its
// service-role key (PORTAL_SUPABASE_URL + PORTAL_SUPABASE_SERVICE_ROLE_KEY). Shared by:
//  - portalAccounts.ts: a business's Portal-owned Stripe connected account (wallet payouts);
//  - portalBusiness.ts: whether the portal has approved a business (its business role on Nexus);
//  - the "Sign in with MYHitch Business" round trip (/auth/login/ -> portal ->
//    /auth/callback/ -> /api/auth/portal-consume/): redeeming the portal's one-time ticket.
//
// The portal mints the ticket at GET /api/sso/nexus (business_account repo,
// src/app/api/sso/nexus/route.ts): a 60-second, single-use row in `sso_tickets` holding only
// the SHA-256 of the ticket, the user's auth0_user_id and audience 'nexus'.
import "server-only";
import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isPortalBusinessApproved, type PortalStripeFlags } from "../portalApproval";

export class PortalDbError extends Error {}

let portalClient: SupabaseClient | null = null;

/** Null when the portal database isn't configured. */
export function getPortalDb(): SupabaseClient | null {
  if (portalClient) return portalClient;
  const url = process.env.PORTAL_SUPABASE_URL;
  const key = process.env.PORTAL_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  portalClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return portalClient;
}

function requirePortalDb(): SupabaseClient {
  const db = getPortalDb();
  if (!db) throw new PortalDbError("Portal database is not configured.");
  return db;
}

/** Must equal what the portal's /api/sso/nexus mints. A ticket minted for pass/lens/impact never matches. */
const TICKET_AUDIENCE = "nexus";
const VERIFIER_RE = /^[A-Za-z0-9_-]{43,128}$/;

/**
 * Redeems a one-time portal ticket. Returns the Auth0 user id, or null (unknown / expired /
 * already used / wrong audience / PKCE verifier does not match). Throws PortalDbError when
 * the portal can't be reached or isn't configured.
 *
 * ONE atomic conditional UPDATE ... RETURNING inside the database (consume_sso_ticket): of N
 * concurrent requests for the same ticket exactly one gets a row, expiry is judged on the
 * DATABASE clock, and a ticket the portal bound to a PKCE challenge needs the matching
 * verifier. Do NOT turn this into SELECT then UPDATE.
 */
export async function consumePortalTicket(ticket: string, verifier: string): Promise<string | null> {
  const db = requirePortalDb();
  const tokenHash = createHash("sha256").update(ticket).digest("hex");
  const challenge = VERIFIER_RE.test(verifier)
    ? createHash("sha256").update(verifier).digest("base64url")
    : null;

  const { data, error } = await db.rpc("consume_sso_ticket", {
    p_token_hash: tokenHash,
    p_audience: TICKET_AUDIENCE,
    p_challenge: challenge,
  });
  if (!error) {
    const rows = (data ?? []) as Array<{ auth0_user_id?: string | null }>;
    return rows[0]?.auth0_user_id ?? null;
  }

  // PGRST202 = function not found: the portal's sso_hardening migration isn't applied in
  // this environment yet. Fall back to the original single conditional UPDATE so sign-in
  // keeps working (no PKCE binding / DB clock until it is applied).
  if (error.code !== "PGRST202") throw new PortalDbError(error.message);
  const now = new Date().toISOString();
  const legacy = await db
    .from("sso_tickets")
    .update({ consumed_at: now })
    .eq("token_hash", tokenHash)
    .eq("audience", TICKET_AUDIENCE)
    .is("consumed_at", null)
    .gt("expires_at", now)
    .select("auth0_user_id")
    .maybeSingle();
  if (legacy.error) throw new PortalDbError(legacy.error.message);
  return (legacy.data as { auth0_user_id?: string | null } | null)?.auth0_user_id ?? null;
}

export interface PortalProfile {
  email: string;
  emailVerified: boolean;
}

/**
 * The portal profile for one Auth0 user: its email and whether the portal verified it.
 * Null = no portal profile. Throws PortalDbError when the portal can't be read (callers
 * must fail, not treat it as "not found"). Selects only those two columns.
 */
export async function loadPortalProfile(auth0UserId: string): Promise<PortalProfile | null> {
  const db = requirePortalDb();
  const { data, error } = await db
    .from("profiles")
    .select("email, email_verified")
    .eq("auth0_user_id", auth0UserId)
    .maybeSingle();
  if (error) throw new PortalDbError(error.message);
  const row = data as { email: string | null; email_verified: boolean | null } | null;
  if (!row?.email) return null;
  return { email: row.email.trim().toLowerCase(), emailVerified: row.email_verified === true };
}

export interface PortalBusiness {
  /** The portal counts this business as approved (see portalApproval.ts). */
  approved: boolean;
  /** Its trading name, else its legal name. */
  name: string | null;
  /** Two-letter country of registration, when the portal has one in that form. */
  country: string | null;
}

/**
 * The portal's business registration for one Auth0 user and whether the portal counts it as
 * approved. Null = no portal profile. Throws PortalDbError when any part can't be read, so a
 * failed lookup is never mistaken for an approval. Reads status flags and names only.
 */
export async function loadPortalBusiness(auth0UserId: string): Promise<PortalBusiness | null> {
  const db = requirePortalDb();
  const profile = await db.from("profiles").select("id").eq("auth0_user_id", auth0UserId).maybeSingle();
  if (profile.error) throw new PortalDbError(profile.error.message);
  const profileId = (profile.data as { id?: string } | null)?.id;
  if (!profileId) return null;

  const [progress, business, stripe] = await Promise.all([
    db.from("onboarding_progress").select("status").eq("profile_id", profileId).maybeSingle(),
    db
      .from("business_profiles")
      .select("review_status, trading_name, legal_entity_name, country_of_registration")
      .eq("profile_id", profileId)
      .maybeSingle(),
    db
      .from("stripe_accounts")
      .select("details_submitted, charges_enabled, requirements_due")
      .eq("profile_id", profileId)
      .maybeSingle(),
  ]);
  const failed = progress.error ?? business.error ?? stripe.error;
  if (failed) throw new PortalDbError(failed.message);

  const biz = business.data as {
    review_status?: string | null;
    trading_name?: string | null;
    legal_entity_name?: string | null;
    country_of_registration?: string | null;
  } | null;
  const country = biz?.country_of_registration?.trim().toUpperCase() ?? "";
  return {
    approved: isPortalBusinessApproved({
      progressStatus: (progress.data as { status?: string | null } | null)?.status,
      reviewStatus: biz?.review_status,
      stripe: stripe.data as PortalStripeFlags | null,
    }),
    name: biz?.trading_name?.trim() || biz?.legal_entity_name?.trim() || null,
    country: /^[A-Z]{2}$/.test(country) ? country : null,
  };
}

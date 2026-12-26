// Server-only. Makes a business the MYHitch Business Portal has approved a business on Nexus too.
// Run on every "Sign in with MYHitch Business" (portalSignIn.ts), so a business approved after it
// first signed in is picked up the next time it signs in.
//
// When the portal counts the business as approved (portalApproval.ts: registration finished,
// MYHitch's review approved, Stripe fully verified), the account gets the verified business role:
//  - no channel yet: a new business channel, named after the business;
//  - only a personal channel (the one every new account gets): that channel becomes the business
//    channel, so its videos and followers stay. It takes the business's name only if it still has
//    the name it was given automatically;
//  - any other channel (a creator's, for example) is left exactly as it is.
//
// Nothing is taken away here. A business the portal stops approving keeps its Nexus role until
// an admin changes it. If the portal can't be read, sign-in still goes ahead without a change.
import "server-only";
import { EARNING_ROLES } from "../accountKind";
import { provisionChannelForRole } from "./channelProvisioning";
import { query, queryOne } from "./db";
import { loadPortalBusiness, type PortalBusiness } from "./portalDb";

export async function applyPortalBusinessApproval(
  accountId: string,
  auth0UserId: string,
): Promise<boolean> {
  let business: PortalBusiness | null;
  try {
    business = await loadPortalBusiness(auth0UserId);
  } catch (err) {
    console.error("[portalBusiness] could not read the portal; signing in without a change", {
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
  if (!business?.approved) return false;

  const account = await queryOne<{ email: string; full_name: string | null; country: string | null; earns: boolean }>(
    `select a.email, a.full_name, a.country,
            exists (select 1 from account_roles r
                     where r.account_id = a.id and r.role::text = any($2::text[])) as earns
       from accounts a where a.id = $1`,
    [accountId, EARNING_ROLES],
  );
  if (!account) return false;

  await query(
    `insert into account_roles (account_id, role, verified)
     values ($1, 'business', true)
     on conflict (account_id, role) do update set verified = true`,
    [accountId],
  );

  const channel = await queryOne<{ id: string; type: string; name: string }>(
    `select o.id, o.type::text as type, o.name
       from memberships m join organizations o on o.id = m.organization_id
      where m.account_id = $1 and m.org_role = 'owner'
      order by m.created_at asc
      limit 1`,
    [accountId],
  );
  const defaultName = account.email.split("@")[0];
  const country = business.country ?? account.country ?? "AU";

  if (!channel) {
    await provisionChannelForRole(accountId, "business", {
      name: account.full_name || defaultName,
      email: account.email,
      country,
      orgName: business.name ?? undefined,
    });
    return true;
  }

  // A personal channel: no earning role before this sign-in, and still the plain type every new
  // account's channel gets.
  if (!account.earns && channel.type === "creator") {
    const rename = business.name && channel.name === defaultName ? business.name : null;
    await query(
      `update organizations
          set type = 'business', verification_status = 'verified', name = coalesce($2, name)
        where id = $1 and type = 'creator'`,
      [channel.id, rename],
    );
    await query(
      `insert into organization_verification (organization_id, legal_entity_name, country_of_registration, submitted_at)
       values ($1, $2, $3, now())
       on conflict (organization_id) do nothing`,
      [channel.id, business.name ?? channel.name, country],
    );
  }
  return true;
}

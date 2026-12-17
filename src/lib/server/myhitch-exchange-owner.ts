// Server-only. Who may use the Exchange Hub from Nexus: the owner of a business or
// enterprise channel who signed in with a MYHitch login. Everyone else is refused here,
// before anything reaches the hub.
import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { queryOne } from "./db";
import { hasAnyRole } from "./rbac";
import { getSessionAccount, readSessionToken } from "./session";

type Owner =
  | { signedOut: true }
  | { signedOut: false; siteToken: string; channelId: string | null; auth0UserId: string | null };

/** auth0UserId is null unless they own a business channel and signed in with a MYHitch login. */
export async function exchangeOwner(request: NextRequest): Promise<Owner> {
  const siteToken = readSessionToken(request);
  const account = siteToken ? await getSessionAccount(siteToken) : null;
  if (!siteToken || !account) return { signedOut: true };
  const row =
    account.channelId && hasAnyRole(account, ["business", "producer"])
      ? await queryOne<{ auth0_user_id: string | null }>(
          `select a.auth0_user_id from accounts a
             join memberships m on m.account_id = a.id
            where a.id = $1 and m.organization_id = $2 and m.org_role = 'owner'`,
          [account.id, account.channelId],
        )
      : null;
  return { signedOut: false, siteToken, channelId: account.channelId, auth0UserId: row?.auth0_user_id ?? null };
}

/** Our own answers are about one person's posts, so nothing may keep a copy. */
export function exchangeReply(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Runs `fn` for a channel owner only; anyone else gets a refusal and the hub is never called. */
export async function forExchangeOwner(
  request: NextRequest,
  fn: (owner: { siteToken: string; channelId: string }) => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    const owner = await exchangeOwner(request);
    if (owner.signedOut) return exchangeReply({ error: "Sign in required.", code: "signed_out" }, 401);
    if (!owner.auth0UserId || !owner.channelId) {
      return exchangeReply(
        {
          error: "Only the channel's owner can do this, signed in with a MYHitch business account.",
          code: "owner_only",
        },
        403,
      );
    }
    return await fn({ siteToken: owner.siteToken, channelId: owner.channelId });
  } catch (err) {
    console.error("[exchange] owner check failed", err instanceof Error ? err.message : "unknown error");
    return exchangeReply({ error: "Something went wrong. Try again in a minute.", code: "failed" }, 500);
  }
}

/** Reads a JSON object. JSON only, so a form on another website can't act in their name. */
export async function readExchangeJson(
  request: NextRequest,
): Promise<{ data: Record<string, unknown> } | { refusal: NextResponse }> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return { refusal: exchangeReply({ error: "Send JSON." }, 415) };
  }
  const data: unknown = await request.json().catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { refusal: exchangeReply({ error: "Check the form." }, 400) };
  }
  return { data: data as Record<string, unknown> };
}

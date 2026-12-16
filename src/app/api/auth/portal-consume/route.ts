// POST /api/auth/portal-consume/ — the server half of "Sign in with MYHitch Business".
// /auth/callback/ posts the one-time ticket the portal sent back plus the PKCE verifier this
// browser kept; we redeem the ticket against the portal database (single use, 60 s, audience
// 'nexus', bound to the verifier), map the Auth0 user to a Nexus account and set the normal
// Nexus session cookie. See src/lib/server/portalDb.ts and portalSignIn.ts.
import { NextResponse, type NextRequest } from "next/server";
import { consumePortalTicket } from "@/lib/server/portalDb";
import { signInPortalUser } from "@/lib/server/portalSignIn";
import { checkRateLimit } from "@/lib/server/rateLimit";
import { clientIpFromHeaders } from "@/lib/server/requestMeta";
import { setSessionCookie } from "@/lib/server/session";

export async function POST(request: NextRequest) {
  const ip = clientIpFromHeaders(request.headers);
  const limit = await checkRateLimit(`portal-consume:${ip}`, 20, 60);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again in a minute." }, { status: 429 });
  }

  let body: { ticket?: unknown; verifier?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const ticket = typeof body.ticket === "string" ? body.ticket : "";
  const verifier = typeof body.verifier === "string" ? body.verifier : "";
  if (!ticket || ticket.length > 200) {
    return NextResponse.json({ error: "Missing ticket." }, { status: 422 });
  }

  let auth0UserId: string | null;
  try {
    auth0UserId = await consumePortalTicket(ticket, verifier);
  } catch (err) {
    console.error("[portal-consume] ticket redeem failed", { message: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not complete sign-in. Please try again." }, { status: 502 });
  }
  if (!auth0UserId) {
    return NextResponse.json({ error: "This sign-in link has expired or was already used." }, { status: 401 });
  }

  let result;
  try {
    result = await signInPortalUser(auth0UserId, {
      userAgent: request.headers.get("user-agent"),
      ip: request.headers.get("x-forwarded-for"),
    });
  } catch (err) {
    console.error("[portal-consume] sign-in failed", { message: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not complete sign-in. Please try again." }, { status: 502 });
  }
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  const response = NextResponse.json({ ok: true, mustChangePassword: result.mustChangePassword });
  setSessionCookie(response, result.token, result.maxAgeSeconds);
  return response;
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

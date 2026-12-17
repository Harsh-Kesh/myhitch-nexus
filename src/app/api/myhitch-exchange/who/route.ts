// Who is signed in? The Exchange Hub asks with the visitor's own session before it lets them
// post. It gets the channel owner's MYHitch login id, or null for anyone who may not post.
import type { NextRequest } from "next/server";
import { exchangeOwner, exchangeReply } from "@/lib/server/myhitch-exchange-owner";

export async function GET(request: NextRequest) {
  try {
    const owner = await exchangeOwner(request);
    if (owner.signedOut) return exchangeReply({ error: "Sign in required.", code: "signed_out" }, 401);
    return exchangeReply({ auth0UserId: owner.auth0UserId }, 200);
  } catch (err) {
    console.error("[exchange] who failed", err instanceof Error ? err.message : "unknown error");
    return exchangeReply({ error: "Something went wrong. Try again in a minute.", code: "failed" }, 500);
  }
}

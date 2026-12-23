// POST /api/account/close: the account holder closing their own account.
import { NextResponse, type NextRequest } from "next/server";
import { closeAccount } from "@/lib/server/accountAccess";
import { getRequestAccount } from "@/lib/server/rbac";
import { clearSessionCookie } from "@/lib/server/session";

export async function POST(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  try {
    const result = await closeAccount(account);
    if (result.outcome === "still_paying") {
      return NextResponse.json(
        { error: "You still have a plan or membership that renews. Cancel it under Subscriptions first, so you aren't charged again." },
        { status: 409 },
      );
    }
    const response = NextResponse.json({ ok: true });
    clearSessionCookie(response);
    return response;
  } catch (err) {
    console.error("POST /api/account/close failed", err);
    return NextResponse.json({ error: "Your account couldn't be closed. Try again." }, { status: 500 });
  }
}

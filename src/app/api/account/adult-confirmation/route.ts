// POST /api/account/adult-confirmation/ — the signed-in account holder confirms they are 18
// or over, before their first R18+ title. Kept on the account (adultConfirmation.ts).
import { NextResponse, type NextRequest } from "next/server";
import { confirmAdult } from "@/lib/server/adultConfirmation";
import { getRequestAccount } from "@/lib/server/rbac";

export async function POST(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  let body: { confirm?: unknown };
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  if (body.confirm !== true) {
    return NextResponse.json({ error: "Confirm that you are 18 or over." }, { status: 400 });
  }
  try {
    await confirmAdult(account.id);
    return NextResponse.json({ confirmed: true });
  } catch (err) {
    console.error("POST /api/account/adult-confirmation failed", err);
    return NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });
  }
}

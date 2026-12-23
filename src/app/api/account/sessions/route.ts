// GET /api/account/sessions: the devices this account is signed in on.
// DELETE /api/account/sessions?id=: signs one of them out; without an id, every other one.
import { NextResponse, type NextRequest } from "next/server";
import { listSignedInDevices, signOutDevices } from "@/lib/server/accountAccess";
import { getRequestAccount } from "@/lib/server/rbac";
import { readSessionToken } from "@/lib/server/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  return NextResponse.json({ devices: await listSignedInDevices(account.id, readSessionToken(request)) });
}

export async function DELETE(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const id = request.nextUrl.searchParams.get("id") ?? undefined;
  if (id !== undefined && !UUID.test(id)) return NextResponse.json({ error: "Device not found." }, { status: 404 });
  const signedOut = await signOutDevices(account.id, readSessionToken(request), id);
  return NextResponse.json({ signedOut });
}

// POST /api/auth/reset-password: sets a new password from an emailed reset link.
import { NextResponse, type NextRequest } from "next/server";
import { resetPassword } from "@/lib/server/passwordReset";
import { checkRateLimit } from "@/lib/server/rateLimit";
import { clientIpFromHeaders } from "@/lib/server/requestMeta";

export async function POST(request: NextRequest) {
  const limit = await checkRateLimit(`reset-password:${clientIpFromHeaders(request.headers)}`, 20, 15 * 60);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { token?: unknown; newPassword?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
  if (newPassword.length < 8 || newPassword.length > 200) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }
  try {
    if (await resetPassword(token, newPassword)) return NextResponse.json({ ok: true });
    return NextResponse.json({ error: "This link has expired or was already used. Ask for a new one." }, { status: 400 });
  } catch (err) {
    console.error("POST /api/auth/reset-password failed", err);
    return NextResponse.json({ error: "Failed to set your password." }, { status: 500 });
  }
}

// POST /api/auth/forgot-password: emails a reset link. The answer is the same whether or not the
// address has an account, so it can't be used to find out who is registered.
import { NextResponse, type NextRequest } from "next/server";
import { emailConfigured } from "@/lib/server/email";
import { requestPasswordReset } from "@/lib/server/passwordReset";
import { checkRateLimit } from "@/lib/server/rateLimit";
import { clientIpFromHeaders } from "@/lib/server/requestMeta";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (!emailConfigured()) {
    return NextResponse.json({ error: "Password reset emails aren't available yet." }, { status: 503 });
  }

  const byIp = await checkRateLimit(`forgot-password-ip:${clientIpFromHeaders(request.headers)}`, 10, 15 * 60);
  if (!byIp.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });
  }
  // Too many for one address just stops the emails: saying so would tell a stranger something.
  const byEmail = await checkRateLimit(`forgot-password:${email}`, 3, 15 * 60);
  if (byEmail.allowed) {
    // Not awaited, so the time taken doesn't show whether the account exists.
    void requestPasswordReset(email).catch((err) => console.error("[forgot-password] failed", err));
  }
  return NextResponse.json({ ok: true });
}

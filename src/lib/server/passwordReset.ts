// Server-only. "Forgot password?" for Nexus email and password accounts. Accounts opened through
// MYHitch Business have no Nexus password; their password belongs to the portal, so they are
// told to sign in there instead.
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { query, queryOne } from "./db";
import { nexusEmail, sendEmail } from "./email";
import { clearFailures, setPassword } from "./localPassword";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** Emails a reset link if the address has an account. The caller must answer the same either way. */
export async function requestPasswordReset(email: string): Promise<void> {
  const account = await queryOne<{ id: string; email: string; status: string; has_password: boolean }>(
    `select id, email, status, password_hash is not null as has_password from accounts where lower(email) = $1`,
    [email.trim().toLowerCase()],
  );
  if (!account || account.status !== "active") return;

  if (!account.has_password) {
    await sendEmail(
      account.email,
      nexusEmail({
        subject: "Signing in to MYHitch Nexus",
        paragraphs: [
          "You asked to reset your Nexus password. This account signs in with MYHitch Business, so it has no separate Nexus password.",
          "Sign in with MYHitch Business. You can reset your password there if you need to.",
          "If you didn't ask for this, you can ignore this email.",
        ],
        action: { label: "Sign in", path: "/auth/login/" },
      }),
    );
    return;
  }

  const token = randomBytes(32).toString("base64url");
  await query(
    `insert into password_resets (token_hash, account_id, expires_at) values ($1, $2, now() + interval '1 hour')`,
    [hashOf(token), account.id],
  );
  await sendEmail(
    account.email,
    nexusEmail({
      subject: "Reset your MYHitch Nexus password",
      paragraphs: [
        "Use the button below to choose a new password. It works once, for one hour.",
        "If you didn't ask for this, you can ignore this email. Your password stays the same.",
      ],
      // After the #, so the code never reaches a server log.
      action: { label: "Choose a new password", path: `/auth/reset-password/#${token}` },
    }),
  );
}

/** Uses up a reset link and sets the password. False when the link is unknown, used or expired. */
export async function resetPassword(token: string, newPassword: string): Promise<boolean> {
  if (!TOKEN_RE.test(token)) return false;
  // One atomic update, so a link can't be used twice at the same moment.
  const used = await queryOne<{ account_id: string; email: string }>(
    `update password_resets r set used_at = now() from accounts a
      where r.token_hash = $1 and r.used_at is null and r.expires_at > now()
        and a.id = r.account_id and a.status = 'active'
      returning r.account_id, a.email`,
    [hashOf(token)],
  );
  if (!used) return false;

  await setPassword(used.account_id, newPassword);
  // Whoever was signed in with the old password is signed out, and older links stop working.
  await query(`delete from sessions where account_id = $1`, [used.account_id]);
  await query(`update password_resets set used_at = now() where account_id = $1 and used_at is null`, [used.account_id]);
  await clearFailures(used.email.trim().toLowerCase());
  void sendEmail(
    used.email,
    nexusEmail({
      subject: "Your MYHitch Nexus password was changed",
      paragraphs: [
        "Your password was just changed, and every device was signed out.",
        "If this wasn't you, reset your password again straight away.",
      ],
      action: { label: "Reset password", path: "/auth/forgot-password/" },
    }),
  );
  return true;
}

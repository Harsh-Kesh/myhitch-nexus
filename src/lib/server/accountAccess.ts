// Server-only. Where an account is signed in, and closing it.
import "server-only";
import { query, queryOne } from "./db";
import { recordAudit } from "./moderation";
import { revokeAccountSessions, revokeSessionById, sessionIdFor } from "./session";

export interface SignedInDevice {
  id: string;
  name: string;
  kind: "desktop" | "mobile" | "tv";
  signedInAt: string;
  current: boolean;
}

/** "Chrome on Windows", as far as the browser says. Never a guess beyond that. */
export function describeDevice(userAgent: string | null): Pick<SignedInDevice, "name" | "kind"> {
  const ua = userAgent ?? "";
  const tv = /smart-?tv|appletv|googletv|web0s|tizen|bravia|\bAFT/i.test(ua);
  const system = /iphone/i.test(ua) ? "iPhone"
    : /ipad/i.test(ua) ? "iPad"
    : tv ? "TV"
    : /android/i.test(ua) ? "Android"
    : /windows/i.test(ua) ? "Windows"
    : /mac os x|macintosh/i.test(ua) ? "Mac"
    : /cros/i.test(ua) ? "ChromeOS"
    : /linux/i.test(ua) ? "Linux"
    : null;
  const browser = /edg(e|a|ios)?\//i.test(ua) ? "Edge"
    : /opr\/|opera/i.test(ua) ? "Opera"
    : /samsungbrowser/i.test(ua) ? "Samsung Internet"
    : /firefox|fxios/i.test(ua) ? "Firefox"
    : /chrome|crios/i.test(ua) ? "Chrome"
    : /safari/i.test(ua) ? "Safari"
    : null;
  const name = browser && system ? `${browser} on ${system}` : (browser ?? system ?? "Unknown device");
  return { name, kind: tv ? "tv" : /iphone|ipad|android|mobile/i.test(ua) ? "mobile" : "desktop" };
}

export async function listSignedInDevices(accountId: string, token: string | null): Promise<SignedInDevice[]> {
  const [rows, currentId] = await Promise.all([
    query<{ id: string; user_agent: string | null; created_at: string }>(
      `select id, user_agent, created_at from sessions
       where account_id = $1 and expires_at > now() order by created_at desc limit 50`,
      [accountId],
    ),
    token ? sessionIdFor(token) : null,
  ]);
  return rows
    .map((row) => ({ id: row.id, ...describeDevice(row.user_agent), signedInAt: row.created_at, current: row.id === currentId }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

/** Signs one device out, or every other one. The one asking stays signed in. */
export async function signOutDevices(accountId: string, token: string | null, id?: string): Promise<number> {
  const currentId = token ? await sessionIdFor(token) : null;
  return revokeSessionById(accountId, id ?? null, currentId);
}

export type CloseAccountResult = { outcome: "success" } | { outcome: "still_paying"; plan: string };

/** Closing signs the person out everywhere and stops them signing in again. Nothing is deleted, so
 * MYHitch can reopen it. A plan still being charged for has to be cancelled first. */
export async function closeAccount(account: { id: string; fullName: string; roles: string[] }): Promise<CloseAccountResult> {
  const paying = await queryOne<{ plan: string | null }>(
    `select plan from subscriptions
     where account_id = $1 and status in ('active', 'past_due')
       and stripe_subscription_id is not null and not cancel_at_period_end limit 1`,
    [account.id],
  );
  if (paying) return { outcome: "still_paying", plan: paying.plan ?? "membership" };

  await query(`update accounts set status = 'closed' where id = $1`, [account.id]);
  await revokeAccountSessions(account.id);
  await recordAudit({
    actorAccountId: account.id,
    actorName: account.fullName,
    actorRole: account.roles[0] ?? "viewer",
    action: "user.closed_own_account",
    targetType: "user",
    targetId: account.id,
    reason: "Closed by the account holder from Settings.",
    severity: "notice",
  });
  return { outcome: "success" };
}

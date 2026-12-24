// Personal accounts and earning accounts. Shared by the browser and the server.
//
// Every signed-in account gets a channel. A personal account (only the viewer role, what
// "Sign in with MYHitch Business" and a plain sign-up open) may post clips of up to 10
// minutes, but those posts never earn: no ad share, no tips, no sales, no shop links, no
// payouts. Earning needs a channel-running role, which comes from a verified MYHitch
// Business account (or the creator, education and organisation sign-ups that already
// existed). Roles are additive, so an account that holds viewer *and* business is a
// business, not a personal account.

/** Roles that run a channel which can earn, in both spellings (account_roles and the
 * browser's, see rbac.ts's role maps). */
export const EARNING_ROLES = [
  "creator",
  "business",
  "advertiser",
  "producer",
  "enterprise",
  "education",
  "organisation",
] as const;

/** Longest post a personal account may publish. */
export const PERSONAL_MAX_SECONDS = 600;

export function isPersonalAccount(roles: readonly string[] | undefined | null): boolean {
  return !(roles ?? []).some((role) => (EARNING_ROLES as readonly string[]).includes(role));
}

/** What a personal account is told when a post is too long. */
export const PERSONAL_TOO_LONG =
  "Posts from a personal account can be up to 10 minutes. For longer videos, open a MYHitch Business account, get it verified, and choose the Business plan.";

/** What a personal account is told when it tries to earn. */
export const PERSONAL_CANNOT_EARN =
  "Posts from a personal account can't earn money. To earn, open a MYHitch Business account and get it verified.";

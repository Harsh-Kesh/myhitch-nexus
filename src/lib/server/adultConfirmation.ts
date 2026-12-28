// Server-only. R18+ titles: the account holder confirms once that they are 18 or over, and
// the time is kept on the account (accounts.adult_confirmed_at). Playback of an R18+ title
// needs it (playbackAuthorization.ts), so it holds for the website and the MYHitch app alike.
import "server-only";
import { query, queryOne } from "./db";

/** Whether the account has confirmed it is 18 or over. False if the column isn't there yet
 * (migration 20261228000001 not applied), so R18+ stays closed rather than open. */
export async function hasConfirmedAdult(accountId: string | null): Promise<boolean> {
  if (!accountId) return false;
  try {
    const row = await queryOne<{ adult_confirmed_at: string | null }>(
      `select adult_confirmed_at from accounts where id = $1`,
      [accountId],
    );
    return Boolean(row?.adult_confirmed_at);
  } catch (err) {
    if ((err as { code?: unknown } | null)?.code === "42703") return false;
    throw err;
  }
}

/** Records the confirmation. Keeps the first time if it was already given. */
export async function confirmAdult(accountId: string): Promise<void> {
  await query(
    `update accounts set adult_confirmed_at = coalesce(adult_confirmed_at, now()) where id = $1`,
    [accountId],
  );
}

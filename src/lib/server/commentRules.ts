// Server-only. What each channel wants held for review before it shows under its videos, chosen
// in Studio's Comments page. No classifier and no vendor: a link, a word from the channel's own
// list, or a brand-new account. Nothing is ever refused outright; the channel can publish it.
import "server-only";
import { query, queryOne } from "./db";

export interface CommentRules {
  holdLinks: boolean;
  holdNewAccounts: boolean;
  blockedWords: string[];
}

/** For a channel that hasn't chosen: the same as the table's own defaults. */
const DEFAULT_RULES: CommentRules = {
  holdLinks: true,
  holdNewAccounts: false,
  blockedWords: ["scam", "free money", "click here", "crypto giveaway"],
};

interface RulesRow {
  hold_links: boolean | null;
  hold_new_accounts: boolean | null;
  blocked_words: string[] | null;
}

// Every column is null when the channel has no row of its own.
const toRules = (row: RulesRow | null): CommentRules => ({
  holdLinks: row?.hold_links ?? DEFAULT_RULES.holdLinks,
  holdNewAccounts: row?.hold_new_accounts ?? DEFAULT_RULES.holdNewAccounts,
  blockedWords: Array.isArray(row?.blocked_words) ? row.blocked_words : DEFAULT_RULES.blockedWords,
});

export async function getCommentRules(channelId: string): Promise<CommentRules> {
  return toRules(
    await queryOne<RulesRow>(
      `select hold_links, hold_new_accounts, blocked_words from channel_comment_settings where channel_id = $1`,
      [channelId],
    ),
  );
}

export async function saveCommentRules(channelId: string, patch: Partial<CommentRules>): Promise<CommentRules> {
  const next = { ...(await getCommentRules(channelId)), ...patch };
  await query(
    `insert into channel_comment_settings (channel_id, hold_links, hold_new_accounts, blocked_words)
     values ($1, $2, $3, $4)
     on conflict (channel_id) do update set
       hold_links = excluded.hold_links,
       hold_new_accounts = excluded.hold_new_accounts,
       blocked_words = excluded.blocked_words,
       updated_at = now()`,
    [channelId, next.holdLinks, next.holdNewAccounts, JSON.stringify(next.blockedWords)],
  );
  return next;
}

const LINK_PATTERN = /https?:\/\/|www\./i;

/** Whole words only, so blocking "ass" doesn't hold "class". */
function containsWord(text: string, word: string): boolean {
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return escaped !== "" && new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

/** Why this comment should wait for the channel, or null to publish it. The channel's own
 * people are never held on their own videos: they are who it would wait for. */
export async function reasonToHold(
  accountId: string,
  videoId: string,
  body: string,
): Promise<{ reason: string | null; channelId: string | null; videoTitle: string }> {
  const row = await queryOne<
    RulesRow & { channel_id: string; title: string; is_member: boolean; is_new: boolean }
  >(
    `select v.channel_id, v.title, s.hold_links, s.hold_new_accounts, s.blocked_words,
       exists(select 1 from memberships m
               where m.organization_id = v.channel_id and m.account_id = $2) as is_member,
       coalesce((select a.created_at > now() - interval '7 days' from accounts a where a.id = $2), false) as is_new
     from videos v
     left join channel_comment_settings s on s.channel_id = v.channel_id
     where v.id = $1`,
    [videoId, accountId],
  );
  if (!row) return { reason: null, channelId: null, videoTitle: "" };

  const rules = toRules(row);
  const reason = row.is_member
    ? null
    : rules.holdLinks && LINK_PATTERN.test(body)
      ? "Contains a link — awaiting channel review."
      : rules.blockedWords.some((word) => containsWord(body, word))
        ? "Contains a word this channel reviews — awaiting channel review."
        : rules.holdNewAccounts && row.is_new
          ? "From an account under 7 days old — awaiting channel review."
          : null;
  return { reason, channelId: row.channel_id, videoTitle: row.title };
}

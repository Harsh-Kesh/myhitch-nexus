// Server-only. Who may read a video's subtitles, ask for a translation, or change its files.
import "server-only";
import { queryOne } from "./db";
import { isChannelMember } from "./channelSettings";
import { authorizeVideoAccess } from "./playbackAuthorization";

/** Anyone who may watch it, or watch its free preview (a paid title still shows its preview
 * with captions). Not when it is refused for region, age or adults-only reasons. */
export async function maySeeSubtitles(accountId: string | null, videoId: string, profileId: string | null, country: string | null): Promise<boolean> {
  const result = await authorizeVideoAccess({ accountId, videoId, profileId, country });
  return result.granted || result.blockReason === "entitlement-required";
}

/** The video's channel when the account is a member of it, else null (or "missing"). */
export async function channelOfOwnVideo(accountId: string, videoId: string): Promise<"missing" | "not_member" | "ok"> {
  if (!/^[0-9a-f-]{36}$/i.test(videoId)) return "missing";
  const row = await queryOne<{ channel_id: string }>(`select channel_id from videos where id = $1`, [videoId]);
  if (!row) return "missing";
  return (await isChannelMember(accountId, row.channel_id)) ? "ok" : "not_member";
}

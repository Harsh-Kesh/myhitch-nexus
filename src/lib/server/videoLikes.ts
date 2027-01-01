// Server-only. Real likes on a title (migration 20270101000001). videos.likes keeps the
// shown count: it starts from the catalogue's own number and moves with each real like.
import "server-only";
import { query, queryOne } from "./db";

export async function isVideoLiked(accountId: string, videoId: string): Promise<boolean> {
  const row = await queryOne<{ x: number }>(`select 1 as x from video_likes where account_id = $1 and video_id = $2`, [accountId, videoId]);
  return Boolean(row);
}

/** Likes or unlikes. null when the title doesn't exist. */
export async function toggleVideoLike(accountId: string, videoId: string): Promise<{ liked: boolean; likes: number } | null> {
  const video = await queryOne<{ id: string }>(`select id from videos where id = $1`, [videoId]);
  if (!video) return null;
  const removed = await query(`delete from video_likes where account_id = $1 and video_id = $2 returning video_id`, [accountId, videoId]);
  let liked = false;
  if (removed.length === 0) {
    const added = await query(
      `insert into video_likes (video_id, account_id) values ($1, $2) on conflict do nothing returning video_id`,
      [videoId, accountId],
    );
    liked = added.length > 0;
  }
  const changed = liked ? 1 : removed.length > 0 ? -1 : 0;
  const row = await queryOne<{ likes: number }>(
    `update videos set likes = greatest(likes + $2, 0) where id = $1 returning likes`,
    [videoId, changed],
  );
  return { liked, likes: Number(row?.likes ?? 0) };
}

// Server-only. The real, server-side counterpart of what mock-api/index.ts's
// getEntitlement() used to decide entirely in the browser for a real video: owner
// bypass, geo-restriction, age-gating, and the free/ad-supported/paid split. Found live
// during the 2026-09-24/25 platform audit — commerce.ts's checkRealEntitlement() already
// closed this for the one case that goes through a real payment (subscription/purchase),
// but a signed-in viewer's active profile, and a guest's request country, were both read
// straight from client-side mock store state for every free or ad-supported real video
// (the majority of the catalogue) — trivially spoofable, and never checked at all for an
// anonymous visitor. This is the single gate GET /api/videos/[id]/entitlement now applies
// unconditionally, for every real video and every caller (signed in or not).
import "server-only";
import { queryOne } from "./db";
import { isChannelMember } from "./channelSettings";
import { hasConfirmedAdult } from "./adultConfirmation";
import { checkRealEntitlement, isBlockedByProfileAgeRating } from "./commerce";
import { checkRealContentAccess } from "./subscriptions";
import { createMasterDownloadUrl } from "./storage";
import { absoluteUrl } from "@/lib/utils";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PlaybackAuthResult {
  granted: boolean;
  reason?: "owner" | "free" | "ad-supported" | "subscription" | "membership" | "purchased" | "rented" | "ticket";
  // adults-only: an R18+ title, and the viewer isn't signed in or hasn't confirmed they are 18 or over.
  blockReason?: "unavailable" | "geo-restricted" | "age-gate" | "adults-only" | "entitlement-required";
  expiresAt?: string;
}

interface VideoGateRow {
  is_member: boolean;
  channel_id: string;
  permitted_countries: string[] | null;
  blocked_countries: string[] | null;
  access_models: string[] | null;
  age_rating: string | null;
}

export interface AuthorizeVideoAccessInput {
  accountId: string | null;
  videoId: string;
  profileId?: string | null;
  /** Raw ISO 3166-1 alpha-2 code (requestMeta.ts's countryCodeFromHeaders()), or null
   * when it can't be determined — geo-restriction fails open in that case (see below). */
  country: string | null;
}

/** Mirrors getVideoById()'s own `status = 'published'` filter (catalogue.ts) — a video
 * that isn't published has already 404'd on the video-detail fetch for anyone but its
 * owner, so this only needs to re-derive channel/rights/pricing, not re-check status. */
async function loadGateRow(videoId: string, accountId: string | null): Promise<VideoGateRow | null> {
  if (!UUID_PATTERN.test(videoId)) return null;
  return queryOne<VideoGateRow>(
    `select v.channel_id, r.permitted_countries, r.blocked_countries, p.access_models, r.age_rating,
       exists(select 1 from memberships m
               where m.organization_id = v.channel_id and m.account_id = $2::uuid) as is_member
     from videos v
     left join video_rights r on r.video_id = v.id
     left join video_pricing p on p.video_id = v.id
     where v.id = $1 and v.status = 'published'`,
    [videoId, accountId],
  );
}

/** The one real authorization gate for watching a video — owner bypass, then geo, then
 * age-gate + payment (free/ad-supported content only needs the age-gate; anything else
 * defers fully to checkRealEntitlement(), which already does its own age-gate + payment
 * check together, so it's never duplicated here). */
export async function authorizeVideoAccess(input: AuthorizeVideoAccessInput): Promise<PlaybackAuthResult> {
  const video = await loadGateRow(input.videoId, input.accountId);
  if (!video) return { granted: false, blockReason: "unavailable" };

  if (video.is_member) {
    return { granted: true, reason: "owner" };
  }

  const permitted = video.permitted_countries ?? [];
  const blocked = video.blocked_countries ?? [];
  const geoBlocked =
    input.country != null && (blocked.includes(input.country) || (permitted.length > 0 && !permitted.includes(input.country)));
  if (geoBlocked) {
    return { granted: false, blockReason: "geo-restricted" };
  }

  // R18+ is for adults only: the viewer must be signed in and have confirmed they are 18 or
  // over (the Restricted Access System rules for R18+ online). A family profile below 18+
  // is refused first, with its own reason.
  if (video.age_rating === "18") {
    if (await isBlockedByProfileAgeRating(input.accountId, input.videoId, input.profileId)) {
      return { granted: false, blockReason: "age-gate" };
    }
    if (!(await hasConfirmedAdult(input.accountId))) {
      return { granted: false, blockReason: "adults-only" };
    }
  }

  const models = video.access_models ?? [];
  const isFreeAccess = models.includes("free") || models.includes("ad-supported");

  if (isFreeAccess) {
    if (await isBlockedByProfileAgeRating(input.accountId, input.videoId, input.profileId)) {
      return { granted: false, blockReason: "age-gate" };
    }
    return { granted: true, reason: models.includes("free") ? "free" : "ad-supported" };
  }

  if (!input.accountId) {
    return { granted: false, blockReason: "entitlement-required" };
  }

  const result = await checkRealEntitlement(input.accountId, input.videoId, input.profileId);
  if (!result.granted) {
    return { granted: false, blockReason: result.ageGated ? "age-gate" : "entitlement-required" };
  }
  const reason =
    result.kind === "rent"
      ? "rented"
      : result.kind === "ppv"
        ? "ticket"
        : result.kind === "subscription"
          ? "subscription"
          : result.kind === "membership"
            ? "membership"
            : "purchased";
  return { granted: true, reason, expiresAt: result.expiresAt };
}

export type MintDownloadUrlResult =
  | { outcome: "success"; url: string; expiresAt: string }
  | { outcome: "not_found" }
  | { outcome: "not_premium" }
  | { outcome: "not_entitled" }
  | { outcome: "not_processed" };

interface DownloadableVideoRow {
  channel_id: string;
  master_asset_path: string | null;
  kind: "video" | "audio";
}

/** Real signed download URL for offline playback — the "Download" button used to pass
 * `video.thumbnailUrl` (an image!) or a fabricated `/videos/{id}.mp4` path (a route that
 * has never existed) straight to the browser's `fetch()`, so every real download failed
 * with a 404. Neither was ever a real media URL. This mints one against the actual
 * uploaded master file, gated on the same real checks that matter here: (1) Downloads is
 * a Premium/Family-only perk (checkRealContentAccess()), not just "can this account watch
 * the video" — a free/ad-supported video is still not downloadable without a real paid
 * plan; (2) the account must still be genuinely entitled to the video itself
 * (authorizeVideoAccess()) — a Premium subscription doesn't bypass age-gating/geo-
 * restriction/ownership for what it lets you download, only for the payment gate. A
 * longer-than-usual expiry (1 hour, vs. the 5-minute default used for internal server-side
 * probing) since a real client-side download of a large file can take a while and this
 * signed URL has to stay valid for the whole fetch, not just the start of it. */
export async function mintVideoDownloadUrl(
  accountId: string,
  videoId: string,
  profileId: string | null | undefined,
  country: string | null,
): Promise<MintDownloadUrlResult> {
  const video = await queryOne<DownloadableVideoRow>(
    `select channel_id, master_asset_path, kind from videos where id = $1 and status = 'published'`,
    [videoId],
  );
  if (!video) return { outcome: "not_found" };

  const isOwner = await isChannelMember(accountId, video.channel_id);
  if (!isOwner && !(await checkRealContentAccess(accountId))) {
    return { outcome: "not_premium" };
  }

  if (!isOwner) {
    const entitlement = await checkRealEntitlement(accountId, videoId, profileId);
    if (!entitlement.granted) {
      // Free/ad-supported content has no per-video entitlement row (checkRealEntitlement()
      // only tracks paid unlocks) — a Premium/Family account can still download it as long
      // as it isn't blocked by age/geo, so fall back to the general access gate rather than
      // treating "no entitlement row" as "not allowed."
      const general = await authorizeVideoAccess({ accountId, videoId, profileId, country });
      if (!general.granted) return { outcome: "not_entitled" };
    }
  }

  if (!video.master_asset_path) {
    return { outcome: "not_processed" };
  }

  const url = await createMasterDownloadUrl(video.master_asset_path, video.kind, 3600);
  return { outcome: "success", url, expiresAt: new Date(Date.now() + 3600 * 1000).toISOString() };
}

export type MintStreamUrlResult =
  | { outcome: "success"; url: string; expiresAt: string }
  | { outcome: "not_found" }
  | { outcome: "not_entitled"; blockReason: NonNullable<PlaybackAuthResult["blockReason"]> }
  | { outcome: "not_processed" };

/** A short-lived link to *watch* a video — the MYHitch app's player (appViewers.ts) —
 * behind the same single gate as the website (authorizeVideoAccess(): owner, geo, age,
 * then a real entitlement via checkRealEntitlement(), which lazily expires a rental that
 * ran out). Unlike mintVideoDownloadUrl() there's no Premium requirement: renting or
 * buying the video is the right to stream it. Plays the uploaded master (signed, like a
 * download) or, for seeded catalogue rows with no upload, their sample media. The link
 * lasts the video's length plus an hour (2-12 h) so a player making range requests
 * through a whole film isn't cut off part-way. */
export async function mintVideoStreamUrl(
  accountId: string | null,
  videoId: string,
  country: string | null,
  /** `profileId` applies that viewer profile's age limit; `kind` refuses anything else. */
  options: { profileId?: string | null; kind?: "video" | "audio" } = {},
): Promise<MintStreamUrlResult> {
  const access = await authorizeVideoAccess({
    accountId,
    videoId,
    profileId: options.profileId ?? null,
    country,
  });
  if (!access.granted) {
    if (access.blockReason === "unavailable") return { outcome: "not_found" };
    return { outcome: "not_entitled", blockReason: access.blockReason ?? "entitlement-required" };
  }

  const video = await queryOne<{
    master_asset_path: string | null;
    kind: "video" | "audio";
    sample_src: string | null;
    duration_seconds: number | null;
  }>(
    `select master_asset_path, kind, sample_src, duration_seconds from videos where id = $1 and status = 'published'`,
    [videoId],
  );
  if (!video || (options.kind && video.kind !== options.kind)) return { outcome: "not_found" };

  const ttlSeconds = Math.min(Math.max((video.duration_seconds ?? 0) + 3600, 7200), 43_200);
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  if (video.master_asset_path) {
    const url = await createMasterDownloadUrl(video.master_asset_path, video.kind, ttlSeconds);
    return { outcome: "success", url, expiresAt };
  }
  const sample = absoluteUrl(video.sample_src);
  if (sample) return { outcome: "success", url: sample, expiresAt };
  return { outcome: "not_processed" };
}

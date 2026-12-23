"use client";

import {
  IconBookmark,
  IconBookmarkFilled,
  IconEye,
  IconHeadphones,
  IconLock,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconStarFilled,
  IconWorldOff,
} from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { isAudioTitle, useMusic } from "@/components/music/music-player";
import { useTilt } from "@/components/motion/use-tilt";
import { Avatar } from "@/components/ui/avatar";
import { Badge, LiveBadge, StatusBadge } from "@/components/ui/badge";
import { CONTENT_TYPE_LABELS } from "@/lib/mock-api/data/categories";
import { channelById } from "@/lib/mock-api/data/channels";
import { useReadyVideo } from "@/lib/mock-api/hooks";
import type { Video } from "@/lib/mock-api/types";
import {
  cn,
  compactNumber,
  formatCurrency,
  formatDuration,
  formatRuntime,
  relativeTime,
} from "@/lib/utils";
import { Poster, artFor } from "./poster";
import { RatingRing } from "./rating-ring";

export function accessLabel(video: Video): {
  label: string;
  /** For an upright card, where the whole label would run under the buttons. */
  short?: string;
  tone: "accent" | "neutral" | "info" | "success";
} | null {
  const { accessModels, rentPrice, buyPrice, ppvPrice } = video.pricing;
  if (accessModels.includes("free")) return null;
  if (accessModels.includes("rent") && rentPrice)
    return { label: `Rent ${formatCurrency(rentPrice.amount, rentPrice.currency)}`, tone: "accent" };
  if (accessModels.includes("buy") && buyPrice)
    return { label: `Buy ${formatCurrency(buyPrice.amount, buyPrice.currency)}`, tone: "accent" };
  if (accessModels.includes("ppv") && ppvPrice)
    return { label: `${formatCurrency(ppvPrice.amount, ppvPrice.currency)} ticket`, tone: "accent" };
  if (accessModels.includes("subscription")) return { label: "Nexus Premium", short: "Premium", tone: "info" };
  if (accessModels.includes("membership")) return { label: "Channel members", short: "Members", tone: "info" };
  if (accessModels.includes("ad-supported")) return null;
  return null;
}

/** Music and podcasts can start from any card, without leaving the page. */
function ListenButton({ video, shifted, row, stacked }: { video: Video; shifted: boolean; row: boolean; stacked: boolean }) {
  const { current, playing, play, toggle } = useMusic();
  const isCurrent = current?.id === video.id;
  const active = isCurrent && playing;
  return (
    <button
      type="button"
      aria-label={`${active ? "Pause" : "Listen to"} ${video.title}`}
      title={active ? "Pause" : "Play in music player"}
      onClick={() => (isCurrent ? toggle() : play([video]))}
      className={cn(
        "nx-glass-art absolute z-20 flex size-9 items-center justify-center rounded-full text-white transition-[color,background-color,transform] duration-300 hover:bg-accent hover:text-accent-fg",
        // An upright card is too narrow for two buttons beside its price: this one goes underneath.
        stacked ? "top-[3.25rem]" : "top-2.5",
        stacked
          ? "right-2.5"
          : row
          ? shifted
            ? "left-[4.5rem] sm:left-[6.5rem]"
            : "left-[7.25rem] sm:left-[9.25rem]"
          : shifted
            ? "right-[3.25rem]"
            : "right-2",
        isCurrent && "text-accent",
      )}
    >
      {active ? <IconPlayerPauseFilled className="size-4" /> : <IconHeadphones className="size-4" />}
    </button>
  );
}

/** The genre that says most about a title: the specific ones before the broad ones. */
const TELLING = ["Animation", "Horror", "Romance", "Comedy", "Thriller", "Sci-fi & fantasy", "Drama"];
export function leadGenre(video: Video): string | undefined {
  return TELLING.find((name) => video.genres?.includes(name)) ?? video.genres?.[0];
}

export interface VideoCardProps {
  video: Video;
  layout?: "wide" | "poster" | "row";
  /** 0–100. Renders the resume bar across the bottom of the thumbnail. */
  progress?: number;
  showChannel?: boolean;
  showStatus?: boolean;
  onToggleWatchlist?: (videoId: string) => void;
  inWatchlist?: boolean;
  className?: string;
  href?: string;
  /** Suppresses the metadata line — used in dense picker grids. */
  minimal?: boolean;
}

export function VideoCard({
  video,
  layout = "wide",
  progress,
  showChannel = true,
  showStatus,
  onToggleWatchlist,
  inWatchlist,
  className,
  href,
  minimal,
}: VideoCardProps) {
  // Real (Postgres) video objects — cast through as `Video` at the fetch boundary the
  // same way searchVideos()/getWatchlist() already do — carry their channel's name
  // directly (VideoSummary.channelName) rather than a mock-shaped channelId that
  // channelById() can resolve; without this fallback a real video's card silently
  // dropped its channel line entirely (channelById(uuid) finds nothing to mock-lookup).
  // No verified flag ships on that shape yet, so the checkmark just doesn't render here.
  const realChannelName = (video as { channelName?: string }).channelName;
  const channel = channelById(video.channelId);
  const channelDisplayName = channel?.name ?? realChannelName;
  const access = accessLabel(video);
  // The video detail page itself is fully viewable signed out (synopsis, cast, ratings,
  // comments) — only actually playing or buying something needs an account, and that's
  // gated on the video page itself, not here. Sending guests to /auth/login before they've
  // even seen what the video is was the reported bug (2026-09-20).
  const link = href ?? `/video/${video.id}`;
  const ready = useReadyVideo(video.id, Boolean(href));
  const isRow = layout === "row";
  const geoLimited =
    video.rights.blockedCountries.length > 0 ||
    video.rights.permittedCountries.length > 0;

  const tilt = useTilt(layout === "poster" ? 10 : 6);
  const upright = layout === "poster";
  const year = video.releaseDate?.slice(0, 4);
  const genre = leadGenre(video) ?? CONTENT_TYPE_LABELS[video.contentType];
  const rated = video.ratingCount > 0 && !isRow && !minimal;

  const actions = onToggleWatchlist ? (
    <button
      type="button"
      aria-label={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}
      title={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}
      onClick={() => onToggleWatchlist(video.id)}
      className={cn(
        "nx-glass-art absolute top-2.5 z-20 flex size-9 items-center justify-center rounded-full text-white transition-[opacity,background-color,color,transform] duration-300 hover:!scale-110 hover:bg-accent hover:text-accent-fg focus-visible:opacity-100",
        isRow ? "left-[7.25rem] sm:left-[9.25rem]" : "right-2.5 [@media(hover:hover)]:group-hover:-translate-y-2",
        // On a mouse the button waits for hover; on touch there is no hover to wait for.
        !inWatchlist && "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100",
        inWatchlist && "text-accent",
      )}
    >
      {inWatchlist ? <IconBookmarkFilled className="size-4" /> : <IconBookmark className="size-4" />}
    </button>
  ) : null;

  const listen =
    isAudioTitle(video) && !href ? (
      <ListenButton
        video={video}
        shifted={Boolean(onToggleWatchlist)}
        row={isRow}
        stacked={upright && Boolean(onToggleWatchlist)}
      />
    ) : null;

  const thumbnail = (
    <Poster
      src={artFor(video, upright ? "upright" : "wide")}
      alt={video.title}
      gradient={video.posterGradient}
      seed={video.id}
      contentType={video.contentType}
      lettering={upright ? video.title : undefined}
      ratio={upright ? "poster" : "video"}
      className={cn("rounded-lg", isRow ? "w-40 shrink-0 sm:w-48" : "nx-tilt")}
    >
      {/* Hover detail slides up over the artwork: what it is, and the way in. */}
      <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-[#050b26] via-[#07133d]/70 to-transparent opacity-0 transition-opacity duration-500 group-focus-within:opacity-100 group-hover:opacity-100">
        <span
          className={cn(
            "absolute inset-x-0 top-0 flex items-center justify-center",
            upright && !minimal ? "bottom-[38%]" : "bottom-0",
          )}
        >
          <span className="relative flex size-14 translate-y-4 scale-50 items-center justify-center rounded-full bg-accent text-accent-fg transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:translate-y-0 group-hover:scale-100">
            <span aria-hidden className="absolute inset-0 rounded-full border-2 border-accent group-hover:animate-ring-pulse" />
            <IconPlayerPlayFilled className="size-6 translate-x-px" />
          </span>
        </span>
        {upright && !minimal ? (
          <span className="relative block translate-y-6 p-4 pb-9 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-y-0">
            <span className="nx-clamp-3 text-xs leading-relaxed text-white/90">{video.synopsis}</span>
            <span className="mt-2 flex items-center gap-1 text-2xs text-white/75 nx-tnum">
              <IconEye className="size-3" />
              {compactNumber(video.views)} views
            </span>
          </span>
        ) : null}
      </div>

      <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1 pr-10 sm:pr-12">
        {video.contentType === "live" ? <LiveBadge size="sm" /> : null}
        {access ? (
          <span className="nx-glass-art inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-2xs font-semibold text-white">
            <IconLock className="size-3 text-accent" />
            {upright && access.short ? (
              <>
                <span aria-hidden>{access.short}</span>
                <span className="sr-only">{access.label}</span>
              </>
            ) : (
              access.label
            )}
          </span>
        ) : null}
        {video.pricing.sponsored ? (
          <Badge tone="outline" size="sm" className="bg-black/55 backdrop-blur-sm">
            Sponsored
          </Badge>
        ) : null}
        {showStatus && video.status !== "published" ? (
          <StatusBadge status={video.status} size="sm" />
        ) : null}
        {geoLimited ? (
          <span
            title="Availability is limited by territory"
            className="nx-glass-art flex size-6 items-center justify-center rounded-full text-white"
          >
            <IconWorldOff className="size-3.5" />
          </span>
        ) : null}
      </div>

      {upright ? null : (
        <span className={cn("nx-glass-art absolute bottom-2.5 rounded-full px-2.5 py-0.5 text-2xs font-semibold text-white nx-tnum", isRow ? "right-2" : "left-2.5")}>
          {formatDuration(video.durationSeconds)}
        </span>
      )}

      {progress != null && progress > 0 ? (
        <span className="absolute inset-x-0 bottom-0 z-[4] h-1.5 bg-white/25">
          <span
            className="block h-full rounded-r-full bg-accent"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </span>
      ) : null}
    </Poster>
  );

  return (
    <article className={cn("group relative", isRow && "w-full", className)} {...(isRow ? {} : tilt)}>
      {actions}
      {listen}
      <Link href={link} className={cn("block rounded-lg", isRow && "flex gap-3")} {...ready}>
        {isRow ? (
          thumbnail
        ) : (
          <div className="relative">
            {thumbnail}
            {upright && !minimal ? (
              <span className="absolute -bottom-3 right-3 z-10 max-w-[62%] truncate rounded-full border border-[#22A9D2]/45 bg-[#07133D] px-2.5 py-0.5 text-2xs font-semibold text-white transition-[transform,background-color,color] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] [@media(hover:hover)]:group-hover:-translate-y-2 [@media(hover:hover)]:group-hover:bg-[#22A9D2] [@media(hover:hover)]:group-hover:text-[#050608]">
                {genre}
              </span>
            ) : null}
            {rated ? (
              <RatingRing
                rating={video.ratingAverage}
                className={cn(
                  "absolute -bottom-4 z-10 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] [@media(hover:hover)]:group-hover:-translate-y-2 [@media(hover:hover)]:group-hover:scale-110",
                  upright ? "left-3" : "right-3",
                )}
              />
            ) : null}
          </div>
        )}
        {!minimal ? (
          <div
            className={cn(
              isRow ? "min-w-0 flex-1 pt-0.5" : upright ? (rated ? "mt-6 px-1" : "mt-3 px-1") : "mt-4 flex gap-3 px-1",
              !isRow && !upright && rated && "pr-14",
            )}
          >
            {showChannel && channelDisplayName && layout === "wide" ? (
              <Avatar
                name={channelDisplayName}
                gradient={channel?.avatarGradient}
                src={channel?.avatarUrl}
                size="sm"
                className="mt-0.5"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <h3 className={cn("text-[0.9375rem] font-semibold leading-snug text-fg transition-colors duration-300 group-hover:text-accent", upright ? "nx-clamp-1" : "nx-clamp-2")}>
                {video.title}
              </h3>
              {showChannel && channelDisplayName && !upright ? (
                <p className="mt-1 truncate text-xs text-fg-muted">
                  {channelDisplayName}
                  {channel?.verified ? (
                    <span className="ml-1 text-accent" role="img" aria-label="Verified">
                      ✓
                    </span>
                  ) : null}
                </p>
              ) : null}
              {upright ? (
                <p className="mt-1 flex items-center justify-between gap-2 text-xs text-fg-muted nx-tnum">
                  <span>{year}</span>
                  <span>{formatRuntime(video.durationSeconds)}</span>
                </p>
              ) : (
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-fg-subtle">
                  <span className="inline-flex items-center gap-1 nx-tnum">
                    <IconEye className="size-3" />
                    {compactNumber(video.views)}
                  </span>
                  {isRow && video.ratingCount > 0 ? (
                    <span className="inline-flex items-center gap-1 nx-tnum">
                      <IconStarFilled className="size-3 text-accent" />
                      {video.ratingAverage.toFixed(1)}
                    </span>
                  ) : null}
                  {video.publishedAt ? (
                    <span>{relativeTime(video.publishedAt)}</span>
                  ) : null}
                </p>
              )}
              {isRow ? (
                <p className="mt-1.5 nx-clamp-2 text-xs leading-relaxed text-fg-muted">
                  {video.synopsis}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </Link>
    </article>
  );
}

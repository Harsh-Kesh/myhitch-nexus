"use client";

import {
  IconArrowsShuffle,
  IconHeart,
  IconHeartFilled,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipBackFilled,
  IconPlayerSkipForwardFilled,
  IconRepeat,
  IconRepeatOnce,
  IconVolume,
  IconVolume2,
  IconVolume3,
} from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Poster } from "@/components/video/poster";
import type { Video } from "@/lib/mock-api/types";
import { useWatchlistAction } from "@/lib/use-watchlist-action";
import { cn, formatDuration } from "@/lib/utils";
import { artistName, useMusic, useMusicTime } from "./music-player";

/** The controls the mini-player and the full view share. */

export function Cover({ track, className }: { track: Video; className?: string }) {
  return (
    <Poster
      src={track.thumbnailUrl}
      gradient={track.posterGradient}
      seed={track.id}
      contentType={track.contentType}
      ratio="square"
      className={cn("!aspect-auto", className)}
    />
  );
}

export function Equaliser({ playing }: { playing: boolean }) {
  return (
    <span aria-hidden data-playing={playing} className="nx-eq">
      <i />
      <i />
      <i />
    </span>
  );
}

export function TrackTitle({
  track,
  heading,
  className,
}: {
  track: Video;
  heading?: boolean;
  className?: string;
}) {
  const Tag = heading ? "h2" : "p";
  return (
    <Tag className={cn("font-semibold text-fg", heading ? "nx-clamp-2" : "truncate", className)}>
      <Link href={`/video/${track.id}`} className="transition-colors hover:text-accent">
        {track.title}
      </Link>
    </Tag>
  );
}

/** The artist, or, when something is in the way of playing, what it is. */
export function StatusLine({ track, className }: { track: Video; className?: string }) {
  const { status, retry } = useMusic();
  if (status.kind === "blocked" || status.kind === "limit") {
    const unlock = status.kind === "limit" || status.unlock;
    return (
      <p role="status" className={cn("text-warning", className)}>
        {status.kind === "limit" ? "The preview has ended." : status.message}{" "}
        {unlock ? (
          <Link href={`/video/${track.id}`} className="font-semibold text-fg underline underline-offset-2">
            Ways to listen
          </Link>
        ) : status.kind === "blocked" && status.retry ? (
          <button
            type="button"
            onClick={retry}
            className="font-semibold text-fg underline underline-offset-2"
          >
            Try again
          </button>
        ) : null}
      </p>
    );
  }
  return (
    <p className={cn("truncate text-fg-muted", className)}>
      <Link href={`/channel/${track.channelId}`} className="transition-colors hover:text-fg">
        {artistName(track)}
      </Link>
    </p>
  );
}

export function PlayButton({ className }: { className?: string }) {
  const { playing, toggle, status } = useMusic();
  const busy = status.kind === "loading" || status.kind === "ad";
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-label={playing ? "Pause music" : "Play music"}
      title={playing ? "Pause" : "Play"}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg transition-[background-color,transform] duration-150 hover:bg-accent-hover active:scale-95 disabled:opacity-50 [&_svg]:size-5",
        className,
      )}
    >
      {busy ? (
        <span
          aria-hidden
          className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      ) : playing ? (
        <IconPlayerPauseFilled />
      ) : (
        <IconPlayerPlayFilled className="translate-x-px" />
      )}
    </button>
  );
}

export function PreviousButton({ large }: { large?: boolean }) {
  const { previous } = useMusic();
  return (
    <Button
      variant="ghost"
      size={large ? "icon-lg" : "icon"}
      className="text-fg"
      aria-label="Previous track"
      title="Previous"
      onClick={previous}
    >
      <IconPlayerSkipBackFilled />
    </Button>
  );
}

export function NextButton({ large }: { large?: boolean }) {
  const { next, queue, index, repeat } = useMusic();
  return (
    <Button
      variant="ghost"
      size={large ? "icon-lg" : "icon"}
      className="text-fg"
      aria-label="Next track"
      title="Next"
      disabled={repeat === "off" && index >= queue.length - 1}
      onClick={next}
    >
      <IconPlayerSkipForwardFilled />
    </Button>
  );
}

// Colour alone wouldn't tell everyone a toggle is on, so there's a mark under it too.
const ACTIVE =
  "relative text-accent hover:text-accent after:absolute after:bottom-1 after:size-1 after:rounded-full after:bg-accent";

export function ShuffleButton() {
  const { shuffle, toggleShuffle } = useMusic();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Shuffle"
      title={shuffle ? "Shuffle is on" : "Shuffle"}
      aria-pressed={shuffle}
      onClick={toggleShuffle}
      className={cn(shuffle && ACTIVE)}
    >
      <IconArrowsShuffle />
    </Button>
  );
}

export function RepeatButton() {
  const { repeat, cycleRepeat } = useMusic();
  const label = { off: "Repeat", all: "Repeat queue, on", one: "Repeat this track, on" }[repeat];
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={cycleRepeat}
      className={cn(repeat !== "off" && ACTIVE)}
    >
      {repeat === "one" ? <IconRepeatOnce /> : <IconRepeat />}
    </Button>
  );
}

export function FavouriteButton({
  track,
  size = "icon",
  className,
}: {
  track: Video;
  size?: "icon" | "icon-lg";
  className?: string;
}) {
  const { ids, toggle } = useWatchlistAction();
  const on = ids.includes(track.id);
  return (
    <Button
      variant="ghost"
      size={size}
      aria-label="Favourite"
      title={on ? "Saved to your watchlist" : "Save to your watchlist"}
      aria-pressed={on}
      onClick={() => toggle(track.id)}
      className={cn("shrink-0", on && "text-accent hover:text-accent", className)}
    >
      {on ? <IconHeartFilled /> : <IconHeart />}
    </Button>
  );
}

export function VolumeControl({ wide }: { wide?: boolean }) {
  const { volume, muted, setVolume, toggleMute } = useMusic();
  const level = muted ? 0 : volume;
  const Icon = level === 0 ? IconVolume3 : level < 0.5 ? IconVolume2 : IconVolume;
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={muted ? "Unmute music" : "Mute music"}
        title={muted ? "Unmute" : "Mute"}
        onClick={toggleMute}
      >
        <Icon />
      </Button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={level}
        onChange={(event) => setVolume(Number(event.target.value))}
        aria-label="Music volume"
        className={cn("nx-range", wide ? "w-40" : "w-24")}
        style={{ "--fill": `${level * 100}%` } as React.CSSProperties}
      />
    </div>
  );
}

export function Scrubber({ className, inline }: { className?: string; inline?: boolean }) {
  const { seek, status, previewSeconds } = useMusic();
  const { currentTime, duration } = useMusicTime();
  // While dragging, follow the finger; seek once on release rather than at every pixel.
  const [drag, setDrag] = React.useState<number | null>(null);
  const at = drag ?? currentTime;
  const disabled = duration === 0 || (status.kind !== "ready" && status.kind !== "limit");
  const commit = () => {
    if (drag === null) return;
    seek(drag);
    setDrag(null);
  };

  const slider = (
    <input
      type="range"
      min={0}
      max={Math.max(1, Math.floor(duration))}
      step={1}
      value={Math.floor(at)}
      disabled={disabled}
      onChange={(event) => setDrag(Number(event.target.value))}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
      aria-label="Seek in track"
      aria-valuetext={`${formatDuration(at)} of ${formatDuration(duration)}`}
      data-thumb={inline ? undefined : "always"}
      className="nx-range block w-full min-w-0 flex-1"
      style={
        {
          "--fill": `${duration ? Math.min(100, (at / duration) * 100) : 0}%`,
          "--limit":
            previewSeconds !== null && duration
              ? `${Math.min(100, (previewSeconds / duration) * 100)}%`
              : "100%",
        } as React.CSSProperties
      }
    />
  );

  return inline ? (
    <div className={cn("flex items-center gap-3 text-xs text-fg-muted nx-tnum", className)}>
      <span className="w-11 text-right">{formatDuration(at)}</span>
      {slider}
      <span className="w-11">{formatDuration(duration)}</span>
    </div>
  ) : (
    <div className={className}>
      {slider}
      <div className="flex justify-between text-sm text-fg-muted nx-tnum">
        <span>{formatDuration(at)}</span>
        <span>{formatDuration(duration)}</span>
      </div>
    </div>
  );
}

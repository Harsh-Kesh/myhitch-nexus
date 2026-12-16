"use client";

import {
  IconArrowsShuffle,
  IconBookmark,
  IconBookmarkFilled,
  IconLock,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlaylistAdd,
} from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Poster } from "@/components/video/poster";
import { accessLabel } from "@/components/video/video-card";
import type { Video } from "@/lib/mock-api/types";
import { cn, formatDuration } from "@/lib/utils";
import { Cover, Equaliser } from "./music-parts";
import { artistName, useMusic } from "./music-player";

/** Adds to the queue and says so. */
export function useQueueAction() {
  const { addToQueue, queue } = useMusic();
  const { toast } = useToast();
  return React.useCallback(
    (track: Video) => {
      if (queue.some((item) => item.id === track.id)) {
        toast({ title: "Already in your queue", description: track.title, tone: "info" });
        return;
      }
      addToQueue(track);
      toast({ title: "Added to queue", description: track.title });
    },
    [addToQueue, queue, toast],
  );
}

/**
 * A record sleeve: square art that opens the title, with play sitting on top of it.
 * Play hands the whole list to the player, so "next" goes on to the next sleeve.
 */
export function TrackCard({
  track,
  list,
  inWatchlist,
  onToggleWatchlist,
}: {
  track: Video;
  list: Video[];
  inWatchlist?: boolean;
  onToggleWatchlist?: (id: string) => void;
}) {
  const { current, playing, play, toggle } = useMusic();
  const queueTrack = useQueueAction();
  const isCurrent = current?.id === track.id;
  const active = isCurrent && playing;
  const access = accessLabel(track);

  return (
    <article className="group relative">
      <div className="relative">
        <Link href={`/video/${track.id}`} tabIndex={-1} aria-hidden className="block rounded-lg">
          <Poster
            src={track.thumbnailUrl}
            gradient={track.posterGradient}
            seed={track.id}
            contentType={track.contentType}
            ratio="square"
            className="rounded-lg ring-1 ring-inset ring-white/[0.06] transition-shadow duration-300 group-hover:shadow-lg"
          >
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
          </Poster>
        </Link>
        {access ? (
          <span className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-sm bg-black/80 px-2 py-1 text-xs font-semibold text-white">
            <IconLock className="size-3" />
            {access.label}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => (isCurrent ? toggle() : play(list, track.id))}
          aria-label={`${active ? "Pause" : "Listen to"} ${track.title}`}
          className={cn(
            "absolute bottom-3 right-3 flex size-12 items-center justify-center rounded-full bg-accent text-accent-fg shadow-lg transition-[transform,background-color,opacity] duration-200 hover:scale-105 hover:bg-accent-hover focus-visible:!translate-y-0 focus-visible:!opacity-100",
            // Waits for hover on a mouse; on touch there is no hover to wait for.
            !isCurrent &&
              "[@media(hover:hover)]:translate-y-2 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:translate-y-0 [@media(hover:hover)]:group-hover:opacity-100",
          )}
        >
          {active ? (
            <IconPlayerPauseFilled className="size-5" />
          ) : (
            <IconPlayerPlayFilled className="size-5 translate-x-px" />
          )}
        </button>
      </div>

      <h3
        className={cn(
          "nx-clamp-2 mt-3 text-[0.9375rem] font-semibold leading-snug",
          isCurrent ? "text-accent" : "text-fg",
        )}
      >
        <Link href={`/video/${track.id}`} className="transition-colors hover:text-accent">
          {track.title}
        </Link>
      </h3>
      <div className="mt-0.5 flex items-center justify-between gap-1">
        <p className="flex min-w-0 items-center gap-2 text-sm text-fg-muted">
          {isCurrent ? (
            <span className="text-accent">
              <Equaliser playing={playing} />
            </span>
          ) : null}
          <Link href={`/channel/${track.channelId}`} className="truncate hover:text-fg">
            {artistName(track)}
          </Link>
          <span className="hidden shrink-0 text-fg-subtle nx-tnum sm:inline">
            {formatDuration(track.durationSeconds)}
          </span>
        </p>
        <span className="-mr-1.5 flex shrink-0">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Add ${track.title} to queue`}
            title="Add to queue"
            onClick={() => queueTrack(track)}
          >
            <IconPlaylistAdd />
          </Button>
          {onToggleWatchlist ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}
              title={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}
              onClick={() => onToggleWatchlist(track.id)}
              className={cn(inWatchlist && "text-accent")}
            >
              {inWatchlist ? <IconBookmarkFilled /> : <IconBookmark />}
            </Button>
          ) : null}
        </span>
      </div>
    </article>
  );
}

/** On a title's own page: hand it to the music player, or line it up for later. */
export function ListenHere({ video }: { video: Video }) {
  const { current, playing, play, toggle } = useMusic();
  const queueTrack = useQueueAction();
  const isCurrent = current?.id === video.id;
  const active = isCurrent && playing;
  return (
    <>
      <Button variant="primary" size="sm" onClick={() => (isCurrent ? toggle() : play([video]))}>
        {active ? <IconPlayerPauseFilled /> : <IconPlayerPlayFilled />}
        {active ? "Pause music player" : "Play in music player"}
      </Button>
      <Button variant="secondary" size="sm" onClick={() => queueTrack(video)}>
        <IconPlaylistAdd />
        Add to queue
      </Button>
    </>
  );
}

export function TrackGrid({
  tracks,
  watchlist,
  onToggleWatchlist,
}: {
  tracks: Video[];
  watchlist?: string[];
  onToggleWatchlist?: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-5 xl:grid-cols-4 3xl:grid-cols-6">
      {tracks.map((track) => (
        <TrackCard
          key={track.id}
          track={track}
          list={tracks}
          inWatchlist={watchlist?.includes(track.id)}
          onToggleWatchlist={onToggleWatchlist}
        />
      ))}
    </div>
  );
}

/** Opens the Music and Podcasts pages: play everything listed, beside its sleeves. */
export function ListenActions({ tracks }: { tracks: Video[] }) {
  const { play } = useMusic();
  return (
    <div className="mt-7 flex flex-wrap gap-3">
      <Button
        variant="primary"
        size="lg"
        disabled={tracks.length === 0}
        onClick={() => play(tracks, undefined, { shuffle: false })}
      >
        <IconPlayerPlayFilled />
        Play all
      </Button>
      <Button
        variant="secondary"
        size="lg"
        disabled={tracks.length < 2}
        onClick={() => play(tracks, undefined, { shuffle: true })}
      >
        <IconArrowsShuffle />
        Shuffle
      </Button>
    </div>
  );
}

export function SleeveFan({ tracks }: { tracks: Video[] }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[58%] overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_50%)] lg:block"
    >
      <div className="flex h-full justify-end gap-2">
        {tracks.slice(0, 4).map((track) => (
          <div key={track.id} className="nx-slash -ml-[7%] h-full w-[34%] first:ml-0">
            <Cover track={track} className="size-full" />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/10 to-bg/40" />
    </div>
  );
}

"use client";

import { IconChevronDown, IconChevronUp, IconPlaylist, IconX } from "@tabler/icons-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { Video } from "@/lib/mock-api/types";
import { cn, formatDuration } from "@/lib/utils";
import {
  Cover,
  Equaliser,
  FavouriteButton,
  NextButton,
  PlayButton,
  PreviousButton,
  RepeatButton,
  Scrubber,
  ShuffleButton,
  StatusLine,
  TrackTitle,
  VolumeControl,
} from "./music-parts";
import { artistName, useMusic, useMusicTime } from "./music-player";

/**
 * The music player's UI: a bar docked to the bottom of every page, and the full view it
 * opens into.
 */
export function MusicDock() {
  const { current, docked, expanded } = useMusic();
  if (!current || !docked) return null;
  return (
    <>
      <MiniPlayer track={current} />
      {expanded ? <NowPlaying track={current} /> : null}
    </>
  );
}

function MiniPlayer({ track }: { track: Video }) {
  const { setExpanded, close, queue } = useMusic();

  return (
    <section
      aria-label="Music player"
      className="nx-glass fixed inset-x-0 bottom-0 z-[45] h-[var(--nx-dock-h)] border-t border-border-strong/50 pb-[env(safe-area-inset-bottom)] animate-slide-up"
    >
      <Hairline />

      <div className="grid h-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)_minmax(0,1fr)] lg:gap-8 lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Open now playing"
            title="Open now playing"
            className="group relative shrink-0 overflow-hidden rounded"
          >
            <Cover track={track} className="size-12 rounded lg:size-16" />
            <span className="absolute inset-0 hidden items-center justify-center bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 lg:flex">
              <IconChevronUp className="size-6" />
            </span>
          </button>
          <div className="min-w-0 flex-1 lg:max-w-[16rem] lg:flex-none">
            <TrackTitle track={track} className="text-sm lg:text-[0.9375rem]" />
            <StatusLine track={track} className="truncate text-xs lg:text-sm" />
          </div>
          <FavouriteButton track={track} className="hidden sm:inline-flex" />
        </div>

        {/* Phones and tablets: the essentials. Everything else is one tap away. */}
        <div className="flex items-center lg:hidden">
          <span className="hidden sm:contents">
            <PreviousButton />
          </span>
          <PlayButton className="size-11" />
          <NextButton />
          <Button variant="ghost" size="icon" aria-label="Open queue" onClick={() => setExpanded(true)}>
            <IconPlaylist />
          </Button>
        </div>

        <div className="hidden flex-col items-center lg:flex">
          <div className="flex items-center gap-1.5">
            <ShuffleButton />
            <PreviousButton />
            <PlayButton className="size-10" />
            <NextButton />
            <RepeatButton />
          </div>
          <Scrubber className="w-full" inline />
        </div>

        <div className="hidden items-center justify-end gap-1 lg:flex">
          <VolumeControl />
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Open queue, ${queue.length} ${queue.length === 1 ? "track" : "tracks"}`}
            title="Queue"
            onClick={() => setExpanded(true)}
          >
            <IconPlaylist />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close music player"
            title="Close player"
            onClick={close}
          >
            <IconX />
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Small screens have no room for the scrubber, so progress runs along the top edge. */
function Hairline() {
  const { currentTime, duration } = useMusicTime();
  return (
    <span aria-hidden className="absolute inset-x-0 -top-px h-0.5 bg-fg/15 lg:hidden">
      <span
        className="block h-full bg-accent"
        style={{ width: `${duration ? Math.min(100, (currentTime / duration) * 100) : 0}%` }}
      />
    </span>
  );
}

function NowPlaying({ track }: { track: Video }) {
  const { setExpanded, queue, index, jumpTo, removeFromQueue, playing, close } = useMusic();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const currentRowRef = React.useRef<HTMLLIElement>(null);

  // Focus moves in, stays in, and goes back to where it was.
  React.useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.querySelector<HTMLElement>("button")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
      if (event.key !== "Tab") return;
      const items = panelRef.current?.querySelectorAll<HTMLElement>(
        "a[href], button:not([disabled]), input:not([disabled])",
      );
      if (!items?.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, [setExpanded]);

  React.useEffect(() => {
    // Only on wide screens, where the queue scrolls by itself; on a phone this would
    // drag the whole view away from the cover.
    if (window.matchMedia("(min-width: 1024px)").matches) {
      currentRowRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [index]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Now playing"
      data-surface="cinema"
      className="fixed inset-0 z-[70] overflow-hidden bg-bg text-fg animate-fade-in"
    >
      {/* The room takes its light from the cover. */}
      <div aria-hidden className="absolute inset-0 scale-125 opacity-45 blur-[70px]">
        <Cover track={track} className="size-full" />
      </div>
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-bg/40 via-bg/75 to-bg" />

      <div className="nx-scrollbar relative flex h-full flex-col overflow-y-auto lg:overflow-hidden">
        <div className="flex shrink-0 items-center justify-between px-3 py-3 lg:px-8 lg:py-5">
          <Button
            variant="ghost"
            size="icon"
            className="text-fg"
            aria-label="Minimise player"
            title="Minimise"
            onClick={() => setExpanded(false)}
          >
            <IconChevronDown />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="text-fg"
            aria-label="Close music player"
            title="Close player"
            onClick={close}
          >
            <IconX />
          </Button>
        </div>

        <div className="mx-auto grid w-full max-w-[84rem] flex-1 grid-cols-[minmax(0,1fr)] gap-10 px-5 pb-10 lg:min-h-0 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-20 lg:px-10">
          <div className="mx-auto flex w-full max-w-[30rem] flex-col justify-center lg:min-h-0">
            <div className="mx-auto aspect-square w-full max-w-[min(100%,max(14rem,calc(100dvh-25rem)))]">
              <Cover track={track} className="size-full rounded-lg shadow-lg" />
            </div>

            <div className="mt-6 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <TrackTitle track={track} heading className="text-2xl leading-tight lg:text-3xl" />
                <StatusLine track={track} className="mt-1 text-base" />
              </div>
              <FavouriteButton track={track} size="icon-lg" />
            </div>

            <Scrubber className="mt-4" />

            <div className="mt-2 flex items-center justify-between sm:justify-center sm:gap-5">
              <ShuffleButton />
              <PreviousButton large />
              <PlayButton className="size-16 [&_svg]:size-7" />
              <NextButton large />
              <RepeatButton />
            </div>
            <div className="mt-4 flex justify-center">
              <VolumeControl wide />
            </div>
          </div>

          <div className="flex min-h-0 flex-col lg:py-6">
            <h2 className="mb-3 text-xl font-semibold">Queue</h2>
            <ol className="nx-scrollbar -mx-2 min-h-0 flex-1 lg:overflow-y-auto">
              {queue.map((item, at) => {
                const active = at === index;
                return (
                  <li
                    key={item.id}
                    ref={active ? currentRowRef : undefined}
                    className={cn(
                      "flex items-center gap-1 rounded-lg pr-1 transition-colors",
                      active ? "bg-white/10" : "hover:bg-white/[0.06]",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => jumpTo(at)}
                      aria-current={active ? "true" : undefined}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left"
                    >
                      <Cover track={item} className="size-12 shrink-0 rounded" />
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "block truncate text-[0.9375rem] font-semibold",
                            active && "text-accent",
                          )}
                        >
                          {item.title}
                        </span>
                        <span className="block truncate text-sm text-fg-muted">{artistName(item)}</span>
                      </span>
                      {active ? (
                        <span className="text-accent">
                          <Equaliser playing={playing} />
                        </span>
                      ) : null}
                      <span className="shrink-0 text-right text-sm text-fg-muted nx-tnum">
                        {formatDuration(item.durationSeconds)}
                      </span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${item.title} from queue`}
                      title="Remove from queue"
                      onClick={() => removeFromQueue(at)}
                    >
                      <IconX />
                    </Button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

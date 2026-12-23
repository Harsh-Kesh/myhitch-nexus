"use client";

import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/motion/reveal";
import type { Video } from "@/lib/mock-api/types";
import { cn } from "@/lib/utils";
import { VideoCard } from "./video-card";
import { SponsoredCard } from "./sponsored-card";

export interface RailProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  href?: string;
  videos: Video[];
  layout?: "wide" | "poster";
  progressFor?: (videoId: string) => number | undefined;
  showStatus?: boolean;
  showSponsored?: boolean;
  onToggleWatchlist?: (videoId: string) => void;
  watchlist?: string[];
  className?: string;
  /** Sits beside the title: sorting, a switch between kinds. */
  controls?: React.ReactNode;
}

/**
 * Shared by every horizontal rail (this file's `<Rail>` and page.tsx's `LiveRail`) — a
 * scrollable row's initial scroll position isn't reliably 0 on its own. Reported live: on
 * some devices, any rail with more items than fit the viewport starts already scrolled a
 * few cards in, so the row's own left padding (scrolled past) is invisible and the visible
 * cards look flush against the edges ("hugging the corner") — clicking the back button
 * "fixes" it by returning to position 0, which is exactly the state this hook forces
 * before paint. Most likely cause: CSS scroll anchoring re-targeting the container's
 * scroll offset as thumbnails/gradients finish loading and shift layout during
 * hydration — `overflow-anchor: none` on `.nx-rail` (globals.css) addresses that
 * directly; this hook is the second, belt-and-suspenders layer that makes the row start
 * at 0 regardless of *why* a given browser drifted from it.
 */
export function useHorizontalScroller(itemCount: number) {
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = React.useState(false);
  const [canScrollRight, setCanScrollRight] = React.useState(false);

  const updateScrollState = React.useCallback(() => {
    const element = scrollerRef.current;
    if (!element) return;
    setCanScrollLeft(element.scrollLeft > 8);
    setCanScrollRight(
      element.scrollLeft + element.clientWidth < element.scrollWidth - 8,
    );
  }, []);

  // Layout effect, not a plain effect — runs synchronously before the browser paints, so
  // a drifted initial position is corrected before it's ever visible rather than flashing
  // wrong-then-right. The single synchronous reset wasn't enough on its own — still
  // reported live after the CSS-only fix, most likely because late-decoding images keep
  // shifting layout for a moment after this effect runs, and/or `overflow-anchor: none`
  // isn't consistently honoured (Safari's support has long been spotty). So this also
  // re-asserts scrollLeft = 0 every frame for a short window after mount — long enough to
  // outlast a late image swap, short enough to never fight a viewer who's actually
  // scrolled the rail themselves a moment later.
  React.useLayoutEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;
    element.scrollLeft = 0;

    // Told about each drift by the browser rather than asking every frame: asking makes it
    // work out the whole page again, for every rail, while the page is still starting.
    let mine = false;
    const deadline = performance.now() + 600;
    const hold = () => {
      if (performance.now() > deadline || mine) return;
      mine = true;
      element.scrollLeft = 0;
      mine = false;
    };
    const letGo = () => element.removeEventListener("scroll", hold);
    element.addEventListener("scroll", hold, { passive: true });
    // Someone moving the rail themselves always wins.
    const gestures = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const gesture of gestures) element.addEventListener(gesture, letGo, { passive: true, once: true });
    const frame = requestAnimationFrame(updateScrollState);
    return () => {
      cancelAnimationFrame(frame);
      letGo();
      for (const gesture of gestures) element.removeEventListener(gesture, letGo);
    };
  }, [updateScrollState, itemCount]);

  React.useEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;
    element.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);
    return () => {
      element.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
    };
  }, [updateScrollState]);

  const scrollBy = React.useCallback((direction: 1 | -1) => {
    const element = scrollerRef.current;
    if (!element) return;
    element.scrollBy({
      left: direction * Math.round(element.clientWidth * 0.85),
      behavior: "smooth",
    });
  }, []);

  return { scrollerRef, canScrollLeft, canScrollRight, scrollBy };
}

/**
 * Horizontal content rail. Scroll buttons appear on pointer devices; on touch
 * the native scroll with snap points does the work.
 */
export function Rail({
  title,
  subtitle,
  href,
  videos,
  layout = "wide",
  progressFor,
  showStatus,
  showSponsored = true,
  onToggleWatchlist,
  watchlist,
  className,
  controls,
}: RailProps) {
  const { scrollerRef, canScrollLeft, canScrollRight, scrollBy } = useHorizontalScroller(videos.length);

  if (videos.length === 0) return null;

  return (
    <Reveal as="section" className={cn("group/rail relative", className)}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 px-4 sm:px-6 lg:px-10">
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-semibold text-fg sm:text-3xl">
            {href ? (
              <Link href={href} className="transition-colors hover:text-accent">
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>
          {subtitle ? (
            <p className="mt-1 truncate text-sm text-fg-muted">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex min-w-0 max-w-full items-center gap-1">
          {controls}
          {href ? (
            <Button variant="ghost" size="sm" href={href} className="hidden sm:inline-flex">
              See all
            </Button>
          ) : null}
          <div className="hidden gap-1 md:flex">
            <Button
              variant="secondary"
              size="icon"
              aria-label={`Scroll ${typeof title === "string" ? title : "rail"} left`}
              disabled={!canScrollLeft}
              onClick={() => scrollBy(-1)}
            >
              <IconChevronLeft />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label={`Scroll ${typeof title === "string" ? title : "rail"} right`}
              disabled={!canScrollRight}
              onClick={() => scrollBy(1)}
            >
              <IconChevronRight />
            </Button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        // justify-start: .nx-rail's grid-auto-flow: column leaves its implicit columns
        // at their default `auto` sizing, and CSS Grid's default justify-content
        // ("normal") stretches auto-sized tracks to fill leftover space — so a rail with
        // few cards (fewer than fit the viewport) spreads them apart with growing gaps
        // instead of packing them together, while a fuller rail looks fine because
        // there's no leftover space left to stretch into. justify-start pins tracks to
        // their content size regardless of leftover space (2026-09-20, reported as
        // "spacing looks different between rails").
        className="nx-rail nx-stage -my-6 justify-start gap-4 px-4 py-6 sm:gap-6 sm:px-6 lg:px-10"
      >
        {videos.map((video, index) => (
          <div
            key={video.id}
            style={{ "--i": index } as React.CSSProperties}
            className={cn(
              "nx-reveal-item",
              layout === "poster"
                ? "w-40 sm:w-48 lg:w-56 3xl:w-64"
                : "w-[16.5rem] sm:w-[19rem] lg:w-[21.5rem] 3xl:w-[25rem]",
            )}
          >
            <VideoCard
              video={video}
              layout={layout}
              progress={progressFor?.(video.id)}
              showStatus={showStatus}
              onToggleWatchlist={onToggleWatchlist}
              inWatchlist={watchlist?.includes(video.id)}
            />
          </div>
        ))}
        {showSponsored ? (
          <div
            className={cn(
              layout === "poster"
                ? "w-40 sm:w-48 lg:w-56 3xl:w-64"
                : "w-[16.5rem] sm:w-[19rem] lg:w-[21.5rem] 3xl:w-[25rem]",
            )}
          >
            <SponsoredCard layout={layout} />
          </div>
        ) : null}
        {/* Trailing spacer so the last card clears the viewport edge. */}
        <div aria-hidden className="w-1 shrink-0" />
      </div>
    </Reveal>
  );
}

/** Non-scrolling grid used on browse/search pages. */
export function VideoGrid({
  videos,
  layout = "wide",
  progressFor,
  showStatus,
  onToggleWatchlist,
  watchlist,
  showSponsored,
  className,
}: {
  videos: Video[];
  layout?: "wide" | "poster";
  progressFor?: (videoId: string) => number | undefined;
  showStatus?: boolean;
  onToggleWatchlist?: (videoId: string) => void;
  watchlist?: string[];
  showSponsored?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "nx-stage grid gap-x-4 gap-y-9 sm:gap-x-6 sm:gap-y-11",
        layout === "poster"
          ? "grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 3xl:grid-cols-7"
          : "grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 3xl:grid-cols-5 tv:grid-cols-6",
        className,
      )}
    >
      {videos.map((video) => (
        <VideoCard
          key={video.id}
          video={video}
          layout={layout}
          progress={progressFor?.(video.id)}
          showStatus={showStatus}
          onToggleWatchlist={onToggleWatchlist}
          inWatchlist={watchlist?.includes(video.id)}
        />
      ))}
      {showSponsored ? <SponsoredCard layout={layout} /> : null}
    </div>
  );
}

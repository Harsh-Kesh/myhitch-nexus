"use client";

import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { Hero } from "@/components/home/hero";
import { Showcase } from "@/components/home/showcase";
import { SortedRail } from "@/components/home/sorted-rail";
import { Spotlight } from "@/components/home/spotlight";
import { Reveal } from "@/components/motion/reveal";
import { useTilt } from "@/components/motion/use-tilt";
import { Badge, LiveBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RailSkeleton } from "@/components/ui/empty-state";
import { Poster } from "@/components/video/poster";
import { Rail, useHorizontalScroller } from "@/components/video/rail";
import { channelById } from "@/lib/mock-api/data/channels";
import {
  useContinueWatching,
  useFeaturedContent,
  useLiveEvents,
} from "@/lib/mock-api/hooks";
import type { ContentType, LiveEvent } from "@/lib/mock-api/types";
import { useWatchlistAction } from "@/lib/use-watchlist-action";
import { compactNumber, formatDateTime } from "@/lib/utils";

/** Rails of upright posters that can be put in order. */
const SORTABLE: Record<string, ContentType> = {
  rail_films: "film",
  rail_entertainment: "entertainment",
};

export default function HomePage() {
  const { data: featured, isLoading } = useFeaturedContent();
  const { data: continueWatching = [] } = useContinueWatching();
  const { data: liveEvents = [] } = useLiveEvents();
  const { ids: watchlist, toggle: toggleWatchlist } = useWatchlistAction();
  const progressFor = React.useCallback(
    (videoId: string) => {
      const entry = continueWatching.find((item) => item.video.id === videoId);
      if (!entry || entry.progress.completed) return undefined;
      return (entry.progress.positionSeconds / entry.progress.durationSeconds) * 100;
    },
    [continueWatching],
  );

  const rails = featured?.rails ?? [];
  // Someone who is halfway through something gets back to it first.
  const resume = rails.find((rail) => rail.kind === "continue");
  // The spotlight is mostly picture, so only titles that have one are up for it.
  const recommended = (rails.find((rail) => rail.id === "rail_recommended")?.videos ?? []).filter(
    (video) => video.kind !== "audio" && video.heroUrl,
  );

  return (
    <div className="pb-4">
      <Hero
        videos={featured?.hero ?? []}
        loading={isLoading}
        watchlist={watchlist}
        onToggleWatchlist={toggleWatchlist}
      />

      <div className="relative mt-14 space-y-20 sm:mt-16 lg:space-y-28">
        {resume?.videos.length ? (
          <Rail
            title={resume.title}
            subtitle={resume.subtitle}
            href={resume.href}
            videos={resume.videos}
            progressFor={progressFor}
            watchlist={watchlist}
            onToggleWatchlist={toggleWatchlist}
          />
        ) : null}

        <Showcase />

        {isLoading ? (
          <div className="space-y-8 px-4 sm:px-6 lg:px-10">
            <RailSkeleton count={5} />
            <RailSkeleton count={5} />
          </div>
        ) : null}

        {rails.map((rail) => {
          if (rail === resume) return null;
          if (rail.kind === "live") return <LiveRail key={rail.id} events={liveEvents} />;
          if (rail.videos.length === 0) return null;
          const shared = {
            title: rail.title,
            subtitle: rail.subtitle,
            href: rail.href,
            videos: rail.videos,
            watchlist,
            onToggleWatchlist: toggleWatchlist,
          };
          return (
            <React.Fragment key={rail.id}>
              {rail.id in SORTABLE ? (
                <SortedRail contentType={SORTABLE[rail.id]} {...shared} />
              ) : (
                <Rail layout={rail.kind === "poster" ? "poster" : "wide"} {...shared} />
              )}
              {rail.id === "rail_films" && recommended.length > 0 ? (
                <Spotlight title="Highest rated right now" videos={recommended.slice(0, 5)} />
              ) : null}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

/* --------------------------------- Rails --------------------------------- */

function LiveRail({
  events,
}: {
  events: LiveEvent[];
}) {
  const shown = events.filter(
    (event) => event.status === "live" || event.status === "upcoming",
  );
  // Same scroll-position fix as every other rail (rail.tsx's useHorizontalScroller) — this
  // one was hand-rolled separately and had neither the reset-to-start behavior nor scroll
  // buttons, so a viewer stuck at a drifted scroll position had no way to get back to 0.
  const { scrollerRef, canScrollLeft, canScrollRight, scrollBy } = useHorizontalScroller(shown.length);
  const tilt = useTilt(6);
  if (shown.length === 0) return null;

  return (
    <Reveal as="section">
      <div className="mb-5 flex items-end justify-between gap-4 px-4 sm:px-6 lg:px-10">
        <div>
          <h2 className="font-display text-2xl font-semibold text-fg sm:text-3xl">
            <Link href="/live" className="transition-colors hover:text-accent">
              Live and upcoming
            </Link>
          </h2>
          <p className="mt-0.5 text-sm text-fg-muted">
            Streaming now, plus what is scheduled
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="sm" href="/live" className="hidden sm:inline-flex">
            See all
          </Button>
          <div className="hidden gap-1 md:flex">
            <Button
              variant="secondary"
              size="icon"
              aria-label="Scroll Live and upcoming left"
              disabled={!canScrollLeft}
              onClick={() => scrollBy(-1)}
            >
              <IconChevronLeft />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Scroll Live and upcoming right"
              disabled={!canScrollRight}
              onClick={() => scrollBy(1)}
            >
              <IconChevronRight />
            </Button>
          </div>
        </div>
      </div>

      {/* justify-start — see rail.tsx's comment on the same class for why a short rail
          needs this to avoid CSS Grid auto-stretching its cards apart. */}
      <div
        ref={scrollerRef}
        className="nx-rail nx-stage -my-6 justify-start gap-4 px-4 py-6 sm:gap-6 sm:px-6 lg:px-10"
      >
        {shown.map((event, index) => {
          const channelName = event.channelName ?? channelById(event.channelId)?.name;
          return (
            <Link
              key={event.id}
              href={`/live/${event.id}`}
              style={{ "--i": index } as React.CSSProperties}
              className="group nx-reveal-item w-[18rem] rounded-lg sm:w-[22rem] lg:w-[28rem]"
              {...tilt}
            >
              <Poster
                src={event.thumbnailUrl}
                alt={event.title}
                gradient={event.posterGradient}
                seed={event.id}
                contentType="live"
                ratio="video"
                className="nx-tilt rounded-lg"
              >
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" />
                <div className="absolute left-2 top-2">
                  {event.status === "live" ? (
                    <LiveBadge size="sm" />
                  ) : (
                    <Badge tone="outline" size="sm" className="bg-black/60 backdrop-blur-sm">
                      Scheduled
                    </Badge>
                  )}
                </div>
                {event.accessType !== "public" ? (
                  <div className="absolute right-2 top-2">
                    <Badge tone="accent" size="sm">
                      {event.accessType === "ticketed"
                        ? "Ticketed"
                        : event.accessType === "subscriber-only"
                          ? "Subscribers"
                          : "Restricted"}
                    </Badge>
                  </div>
                ) : null}
                <div className="absolute inset-x-4 bottom-4">
                  <p className="nx-clamp-2 text-lg font-semibold leading-tight text-white">
                    {event.title}
                  </p>
                  <p className="mt-1 text-sm text-white/80 nx-tnum">
                    {event.status === "live"
                      ? `${compactNumber(event.viewerCount)} watching`
                      : formatDateTime(event.scheduledStart)}
                  </p>
                </div>
              </Poster>
              <p className="mt-2 truncate text-xs text-fg-muted">{channelName}</p>
            </Link>
          );
        })}
        <div aria-hidden className="w-1 shrink-0" />
      </div>
    </Reveal>
  );
}

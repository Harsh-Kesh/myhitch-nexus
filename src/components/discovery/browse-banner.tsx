"use client";

import * as React from "react";
import { Poster, artFor } from "@/components/video/poster";
import type { Video } from "@/lib/mock-api/types";
import { cn } from "@/lib/utils";

/**
 * The top of a browse page: what is popular here, as a backdrop and a hand of
 * posters that opens out under the pointer. Sits beneath the floating header.
 */
export function BrowseBanner({
  title,
  description,
  videos,
  children,
  back,
}: {
  title: string;
  description?: string;
  videos: Video[];
  children?: React.ReactNode;
  back?: React.ReactNode;
}) {
  // Filtering changes the results many times; the banner keeps its first picture.
  const [picks, setPicks] = React.useState<Video[]>([]);
  React.useEffect(() => {
    if (picks.length === 0 && videos.length > 0) {
      setPicks(videos.filter((video) => video.kind !== "audio" && (video.heroUrl || video.thumbnailUrl)).slice(0, 3));
    }
  }, [picks.length, videos]);
  const lead = picks[0];
  const hand = picks.length === 3 ? [picks[1], picks[0], picks[2]] : [];

  return (
    <div
      data-surface="cinema"
      className="group/hand relative isolate -mt-[var(--nx-header-h)] overflow-hidden rounded-b-xl bg-surface text-fg sm:rounded-b-2xl"
    >
      {lead ? (
        <Poster
          src={artFor(lead, "wide")}
          gradient={lead.posterGradient}
          seed={lead.id}
          contentType={lead.contentType}
          ratio="none"
          hero
          priority
          imgClassName="object-[center_22%]"
          className="!absolute inset-0 -z-10 size-full animate-fade-in !duration-1000"
        />
      ) : null}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-bg via-bg/30 to-bg/20" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-bg/85 via-bg/35 to-transparent" />

      <div className="flex min-h-[21rem] items-end justify-between gap-8 px-4 pb-10 pt-28 sm:min-h-[25rem] sm:px-6 sm:pb-12 lg:px-10">
        <div className="min-w-0 max-w-2xl animate-rise-in">
          {back}
          <h1 className="font-display text-4xl font-bold leading-none text-fg sm:text-6xl lg:text-7xl">{title}</h1>
          {description ? (
            <p className="mt-4 text-base leading-relaxed text-white/90 sm:text-lg">{description}</p>
          ) : null}
          {children}
        </div>

        {hand.length ? (
          <div aria-hidden className="relative mr-6 hidden h-64 w-80 shrink-0 animate-rise-in [animation-delay:160ms] lg:block">
            {hand.map((video, index) => (
              <div
                key={video.id}
                className={cn(
                  "absolute bottom-0 left-1/2 w-40 origin-bottom transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]",
                  index === 0 && "-translate-x-[95%] -rotate-[9deg] group-hover/hand:-translate-x-[118%] group-hover/hand:-rotate-[13deg]",
                  index === 1 && "z-10 -translate-x-1/2 group-hover/hand:-translate-y-4",
                  index === 2 && "-translate-x-[5%] rotate-[9deg] group-hover/hand:translate-x-[18%] group-hover/hand:rotate-[13deg]",
                )}
              >
                <Poster
                  src={artFor(video, "upright")}
                  gradient={video.posterGradient}
                  seed={video.id}
                  contentType={video.contentType}
                  lettering={video.title}
                  ratio="poster"
                  className="rounded-lg shadow-[0_24px_50px_-12px_rgb(2_5_18/0.9)] ring-1 ring-white/15"
                />
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

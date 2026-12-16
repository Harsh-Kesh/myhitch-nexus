"use client";

import { IconPlayerPlayFilled } from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { Reveal } from "@/components/motion/reveal";
import { Chip } from "@/components/ui/choice";
import { Poster, artFor } from "@/components/video/poster";
import { RatingRing } from "@/components/video/rating-ring";
import type { Video } from "@/lib/mock-api/types";
import { cn, formatRuntime } from "@/lib/utils";

/** One title at a time, as large as the page allows. */
export function Spotlight({ title, videos }: { title: string; videos: Video[] }) {
  const [index, setIndex] = React.useState(0);
  const video = videos[index] ?? videos[0];
  if (!video) return null;

  return (
    <Reveal as="section" className="px-4 sm:px-6 lg:px-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <h2 className="font-display text-2xl font-semibold text-fg sm:text-3xl">{title}</h2>
        <div role="group" aria-label="Choose a title" className="-mx-4 flex max-w-[100vw] gap-2 overflow-x-auto px-4 py-1.5 [scrollbar-width:none] sm:mx-0 sm:max-w-full sm:px-0">
          {videos.map((item, itemIndex) => (
            <Chip key={item.id} active={itemIndex === index} onClick={() => setIndex(itemIndex)}>
              {item.title}
            </Chip>
          ))}
        </div>
      </div>

      <Link
        href={`/video/${video.id}`}
        data-surface="cinema"
        className="group relative block h-[30rem] overflow-hidden rounded-xl bg-surface text-fg shadow-lg ring-1 ring-white/10 transition-shadow duration-700 hover:shadow-[0_50px_110px_-40px_rgb(34_169_210/0.7)] sm:h-[34rem] sm:rounded-2xl lg:h-[min(44rem,80dvh)]"
      >
        {videos.map((item, itemIndex) => (
          <Poster
            key={item.id}
            src={artFor(item, "wide")}
            gradient={item.posterGradient}
            seed={item.id}
            contentType={item.contentType}
            ratio="none"
            hero
            imgClassName="object-[center_25%] duration-[1600ms]"
            className={cn(
              "!absolute inset-0 size-full transition-opacity duration-1000",
              itemIndex === index ? "opacity-100" : "opacity-0",
            )}
          />
        ))}
        <span className="absolute inset-0 bg-gradient-to-t from-[#040a20]/85 via-transparent to-transparent" />

        <span className="absolute inset-x-0 top-[38%] flex justify-center">
          <span className="relative flex size-20 items-center justify-center rounded-full border border-white/40 bg-white/15 text-white backdrop-blur-md transition-[transform,background-color,color,border-color] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-110 group-hover:border-accent group-hover:bg-accent group-hover:text-accent-fg sm:size-24">
            <span aria-hidden className="absolute inset-0 rounded-full border-2 border-accent opacity-0 group-hover:animate-ring-pulse" />
            <IconPlayerPlayFilled className="size-8 translate-x-0.5 sm:size-10" />
          </span>
        </span>

        <span className="nx-glass-art absolute inset-x-3 bottom-3 flex items-center gap-4 rounded-lg p-4 sm:inset-x-6 sm:bottom-6 sm:gap-6 sm:rounded-xl sm:p-6">
          <RatingRing rating={video.ratingAverage} size={56} className="hidden sm:inline-flex" />
          <span key={video.id} className="min-w-0 flex-1 animate-rise-in">
            <span className="block font-display text-xl font-bold leading-tight text-white sm:text-3xl">
              {video.title}
            </span>
            <span className="nx-clamp-2 mt-1.5 max-w-3xl text-sm leading-relaxed text-white/90 sm:text-base">
              {video.synopsis}
            </span>
          </span>
          <span className="hidden shrink-0 text-right text-sm font-medium text-white/90 nx-tnum lg:block">
            <span className="block">{video.releaseDate?.slice(0, 4)}</span>
            <span className="block">{formatRuntime(video.durationSeconds)}</span>
          </span>
        </span>
      </Link>
    </Reveal>
  );
}

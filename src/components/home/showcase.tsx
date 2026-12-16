"use client";

import { IconChevronLeft, IconChevronRight, IconPlayerPlayFilled } from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { Reveal } from "@/components/motion/reveal";
import { useTilt } from "@/components/motion/use-tilt";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/choice";
import { Poster, artFor } from "@/components/video/poster";
import { RatingRing } from "@/components/video/rating-ring";
import { leadGenre } from "@/components/video/video-card";
import { useCategories, useSearchVideos } from "@/lib/mock-api/hooks";
import type { ContentType, Video } from "@/lib/mock-api/types";
import { cn, formatRuntime } from "@/lib/utils";

const ORDERS = [
  { value: "popular", label: "Trending now" },
  { value: "rating", label: "Top rated" },
  { value: "newest", label: "Recently added" },
] as const;
type Order = (typeof ORDERS)[number]["value"];

const KINDS = [
  { value: "film", label: "Films" },
  { value: "entertainment", label: "Series" },
] as const satisfies ReadonlyArray<{ value: ContentType; label: string }>;
type Kind = (typeof KINDS)[number]["value"];

/** Genres offered as chips, in this order; ones the catalogue does not have are left out. */
const GENRES = [
  "action-adventure",
  "sci-fi-fantasy",
  "drama",
  "comedy-film",
  "thriller",
  "horror",
  "animation-film",
  "romance-film",
];

/** How many posters sit either side of the one in front. */
const REACH = 4;

export function Showcase() {
  const [order, setOrder] = React.useState<Order>("popular");
  const [kind, setKind] = React.useState<Kind>("film");
  const [genre, setGenre] = React.useState<string | null>(null);

  const { data: categories = [] } = useCategories();
  const genres = GENRES.map((slug) => categories.find((item) => item.slug === slug)).filter(
    (item) => item !== undefined,
  );

  const { data } = useSearchVideos(
    {
      contentTypes: [kind],
      categoryIds: genre ? [genre] : undefined,
      sort: order,
      pageSize: 15,
    },
    // Keep the last set on stage until the next one is ready.
    { placeholderData: (previous) => previous },
  );
  const videos = data?.items;

  return (
    <Reveal as="section" aria-label="Browse by what is popular" className="overflow-hidden">
      <div className="flex flex-col items-center gap-5 px-4">
        <div role="group" aria-label="Order" className="flex flex-wrap items-baseline justify-center gap-x-6 gap-y-1 sm:gap-x-10">
          {ORDERS.map((item) => {
            const active = item.value === order;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={active}
                onClick={() => setOrder(item.value)}
                className={cn(
                  "relative pb-2 font-display text-lg font-semibold tracking-tight transition-[color,font-size] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]",
                  "after:absolute after:inset-x-0 after:bottom-0 after:mx-auto after:h-1 after:rounded-full after:bg-accent after:transition-[width] after:duration-500",
                  active
                    ? "text-fg after:w-10 sm:text-4xl"
                    : "text-fg-subtle after:w-0 hover:text-fg hover:after:w-5 sm:text-xl",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <Segmented label="Films or series" items={KINDS} value={kind} onChange={setKind} />
      </div>

      <div className="mt-5 overflow-x-auto py-1.5 [scrollbar-width:none]">
        <div role="group" aria-label="Genre" className="mx-auto flex w-max gap-2 px-4">
          <Chip active={genre === null} onClick={() => setGenre(null)}>
            All genres
          </Chip>
          {genres.map((item) => (
            <Chip key={item.id} active={genre === item.id} onClick={() => setGenre(item.id)}>
              {item.name}
            </Chip>
          ))}
        </div>
      </div>

      {!videos ? (
        <StageSkeleton />
      ) : videos.length === 0 ? (
        <p className="flex h-72 items-center justify-center px-4 text-center text-fg-muted">
          Nothing in this genre yet. Try another one.
        </p>
      ) : (
        <Stage key={`${kind}-${order}-${genre}`} videos={videos} />
      )}
    </Reveal>
  );
}

function StageSkeleton() {
  return (
    <div aria-hidden className="flex justify-center gap-6 py-12">
      {[0, 1, 2, 3, 4].map((item) => (
        <div
          key={item}
          className={cn("nx-skeleton aspect-[2/3] w-[clamp(10rem,17vw,19rem)] shrink-0 rounded-lg", item === 2 && "scale-110")}
        />
      ))}
    </div>
  );
}

/** A turning row of posters: one in front, the rest falling back on both sides. */
function Stage({ videos }: { videos: Video[] }) {
  const [active, setActive] = React.useState(0);
  const touch = React.useRef<number | null>(null);
  const tilt = useTilt(9);
  const count = videos.length;
  const move = (step: number) => setActive((current) => (current + step + count) % count);
  const front = videos[active];

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label="Titles"
      className="relative select-none [--w:clamp(11rem,17.5vw,20rem)]"
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") move(-1);
        if (event.key === "ArrowRight") move(1);
      }}
      onTouchStart={(event) => {
        touch.current = event.touches[0].clientX;
      }}
      onTouchEnd={(event) => {
        if (touch.current === null) return;
        const travel = event.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(travel) > 36) move(travel > 0 ? -1 : 1);
      }}
    >
      <div className="relative h-[calc(var(--w)*1.5*1.2+9.5rem)]">
        {videos.map((video, index) => {
          // Distance from the front, the short way round.
          let offset = (index - active + count) % count;
          if (offset > count / 2) offset -= count;
          const far = Math.abs(offset);
          if (far > REACH + 1) return null;
          const shown = far <= REACH;
          const side = Math.sign(offset);
          const style: React.CSSProperties = {
            transform: `translate3d(calc(-50% + var(--w) * ${(offset * 1.02 + side * 0.16).toFixed(2)}), 0, 0) scale(${
              far === 0 ? 1.2 : 0.94 - (far - 1) * 0.05
            })`,
            opacity: shown ? [1, 0.82, 0.6, 0.42, 0.28][far] : 0,
            zIndex: 10 - far,
          };
          const base =
            "absolute left-1/2 top-[calc(var(--w)*0.15+1.5rem)] w-[var(--w)] transition-[transform,opacity] duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)]";
          const art = (
            <Poster
              src={artFor(video, "upright")}
              alt={offset === 0 ? "" : video.title}
              gradient={video.posterGradient}
              seed={video.id}
              contentType={video.contentType}
              lettering={video.title}
              ratio="poster"
              priority={far < 3}
              className={cn("rounded-lg", offset === 0 && "nx-tilt shadow-[0_40px_80px_-24px_rgb(34_169_210/0.55)]")}
            >
              {offset === 0 ? (
                <span className="absolute inset-0 flex items-center justify-center bg-[#07133d]/0 transition-colors duration-500 group-hover:bg-[#07133d]/45">
                  <span className="flex size-14 scale-50 items-center justify-center rounded-full bg-accent text-accent-fg opacity-0 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-100 group-hover:opacity-100">
                    <IconPlayerPlayFilled className="size-6 translate-x-px" />
                  </span>
                </span>
              ) : null}
            </Poster>
          );

          return offset === 0 ? (
            <div key={video.id} className={cn(base, "group")} style={style} {...tilt}>
              <Link href={`/video/${video.id}`} aria-label={video.title} className="block rounded-lg">
                {art}
              </Link>
            </div>
          ) : (
            // Clicking a neighbour brings it forward. Keyboards use the arrows.
            <div
              key={video.id}
              aria-hidden
              onClick={() => setActive(index)}
              className={cn(base, "cursor-pointer hover:!opacity-100 [&:hover_img]:scale-[1.06]", !shown && "pointer-events-none")}
              style={style}
            >
              {art}
            </div>
          );
        })}

        {/* Caption for the title in front. */}
        <div
          key={front.id}
          className="absolute inset-x-4 bottom-0 z-20 mx-auto flex w-[min(25rem,calc(100%-2rem))] animate-rise-in items-center gap-3 rounded-lg bg-white p-3 pr-4 text-[#07133D] shadow-[0_24px_50px_-18px_rgb(2_5_18/0.8)]"
        >
          <RatingRing rating={front.ratingAverage} size={48} />
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="truncate font-display text-base font-bold leading-tight">{front.title}</p>
            <p className="mt-0.5 truncate text-sm text-[#07133D]/75 nx-tnum">
              {[front.releaseDate?.slice(0, 4), formatRuntime(front.durationSeconds), leadGenre(front)]
                .filter(Boolean)
                .join(", ")}
            </p>
          </div>
          <Link
            href={`/video/${front.id}`}
            aria-label={`Watch ${front.title}`}
            className="nx-sheen flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#07133D] px-4 text-sm font-bold text-white transition-colors duration-300 hover:bg-[#22A9D2] hover:text-[#050608]"
          >
            <IconPlayerPlayFilled className="size-4" />
            Watch
          </Link>
        </div>
      </div>

      <Button
        variant="overlay"
        size="icon-lg"
        aria-label="Previous title"
        className="nx-glass-art absolute left-3 top-[42%] z-20 hover:bg-accent hover:text-accent-fg sm:left-8"
        onClick={() => move(-1)}
      >
        <IconChevronLeft />
      </Button>
      <Button
        variant="overlay"
        size="icon-lg"
        aria-label="Next title"
        className="nx-glass-art absolute right-3 top-[42%] z-20 hover:bg-accent hover:text-accent-fg sm:right-8"
        onClick={() => move(1)}
      >
        <IconChevronRight />
      </Button>
    </div>
  );
}

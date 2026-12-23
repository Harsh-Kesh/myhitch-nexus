"use client";

import { ageRatingLabel } from "@/lib/age-rating";
import {
  IconBookmark,
  IconBookmarkFilled,
  IconChevronLeft,
  IconChevronRight,
  IconInfoCircle,
  IconPlayerPlayFilled,
  IconSearch,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Poster, artFor } from "@/components/video/poster";
import { RatingRing } from "@/components/video/rating-ring";
import { leadGenre } from "@/components/video/video-card";
import { CONTENT_TYPE_LABELS } from "@/lib/mock-api/data/categories";
import { channelById } from "@/lib/mock-api/data/channels";
import type { Video } from "@/lib/mock-api/types";
import { cn, compactNumber, formatCurrency, formatRuntime } from "@/lib/utils";

const HERO_MS = 8_000;
// Pulled up under the header, which floats over it until the page scrolls.
const HERO_FRAME =
  "relative -mt-[var(--nx-header-h)] overflow-hidden rounded-b-xl bg-[#050608] sm:rounded-b-2xl";

/** Delays one line of the title block so the lines arrive in reading order. */
const line = (index: number) => ({ animationDelay: `${80 + index * 80}ms` });

/** Where each screen stands, counted back from the one in front. */
const DECK = [
  "z-30 opacity-100",
  "z-20 opacity-60 [transform:translate3d(7%,-5%,0)_scale(0.92)]",
  "z-10 opacity-30 [transform:translate3d(13.5%,-9.5%,0)_scale(0.845)]",
];
const DECK_WAITING = "z-0 opacity-0 [transform:translate3d(18%,-13%,0)_scale(0.78)]";
const DECK_LEAVING = "z-40 opacity-0 [transform:translate3d(-14%,0,0)_scale(1.03)_rotateY(14deg)]";

/**
 * The landing screen. Artwork is always shown whole, in its own 16:9, on a
 * floating screen; its colours spill over the page behind it.
 */
export function Hero({
  videos,
  loading,
  watchlist,
  onToggleWatchlist,
}: {
  videos: Video[];
  loading: boolean;
  watchlist: string[];
  onToggleWatchlist: (id: string) => void;
}) {
  const router = useRouter();
  const [index, setIndex] = React.useState(0);
  const [paused, setPaused] = React.useState(false);
  /** The first slide's picture has arrived, so there is room to fetch the next one. */
  const [landed, setLanded] = React.useState(false);
  const stageRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (videos.length < 2 || paused) return;
    const timer = window.setTimeout(() => setIndex((index + 1) % videos.length), HERO_MS);
    return () => window.clearTimeout(timer);
  }, [videos.length, paused, index]);

  if (loading) return <HeroSkeleton />;
  if (videos.length === 0) return <HeroWelcome />;

  // The screen turns a few degrees towards the pointer.
  const lean = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse" || !stageRef.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    stageRef.current.style.setProperty("--ry", `${((event.clientX - box.left) / box.width - 0.5) * 9}deg`);
    stageRef.current.style.setProperty("--rx", `${(0.5 - (event.clientY - box.top) / box.height) * 6}deg`);
  };
  const settle = () => {
    stageRef.current?.style.removeProperty("--ry");
    stageRef.current?.style.removeProperty("--rx");
  };

  const count = videos.length;
  const video = videos[index] ?? videos[0];
  // Real (Postgres) videos carry their channel's display name directly
  // (VideoSummary.channelName) rather than a mock-shaped channelId that channelById()
  // can resolve — same fix as VideoCard's, and for the same reason.
  const realChannelName = (video as { channelName?: string }).channelName;
  const channelName = channelById(video.channelId)?.name ?? realChannelName;
  const price = video.pricing.rentPrice ?? video.pricing.buyPrice ?? video.pricing.ppvPrice;
  const inWatchlist = watchlist.includes(video.id);
  const open = () => router.push(`/video/${video.id}`);

  return (
    <div className="relative">
      <section
        data-surface="cinema"
        className={cn(HERO_FRAME, "text-fg")}
        aria-roledescription="carousel"
        aria-label="Featured titles"
        onPointerMove={lean}
        onPointerLeave={settle}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        {/* The room is lit by whatever is on screen. The same picture, blurred past
            recognition, sits behind each half, so its colours reach both sides and
            change with it. Only neutral black darkens it, never a colour of our own. */}
        <div aria-hidden className="absolute inset-0">
          {videos.map((item, itemIndex) => (
            <div
              key={item.id}
              className={cn(
                "absolute inset-0 transition-opacity duration-[1600ms] ease-in-out",
                itemIndex === index ? "opacity-100" : "opacity-0",
              )}
            >
              {["-left-[25%] w-[95%] -scale-x-100", "-right-[15%] w-[85%]"].map((side) => (
                <div key={side} className={cn("absolute -inset-y-[20%]", side)}>
                  <Poster
                    src={artFor(item, "wide")}
                    gradient={item.posterGradient}
                    seed={item.id}
                    contentType={item.contentType}
                    ratio="none"
                    ambient
                    className={cn(
                      "size-full bg-transparent blur-[80px] brightness-[0.85] saturate-[2.1]",
                      itemIndex === index && "motion-safe:animate-ambient",
                    )}
                  />
                </div>
              ))}
            </div>
          ))}
          <div className="absolute inset-0 bg-black/10" />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(0_0_0/0.5)_0%,rgb(0_0_0/0.35)_40%,transparent_70%)]" />
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/30 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/60 to-transparent" />
        </div>

        <div className="relative mx-auto max-w-[120rem] px-4 pb-16 pt-[calc(var(--nx-header-h)+1rem)] sm:px-6 sm:pb-20 lg:px-10 lg:pt-[calc(var(--nx-header-h)+3rem)]">
          <div className="grid items-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] 3xl:gap-x-20">
            {/* The screens */}
            <div className="order-first pt-[4%] lg:order-last lg:pr-[7%]">
              <div
                ref={stageRef}
                className="relative aspect-video transition-transform duration-500 ease-out [transform-style:preserve-3d] [transform:perspective(1600px)_rotateX(var(--rx,0deg))_rotateY(var(--ry,-5deg))]"
              >
                {videos.map((item, itemIndex) => {
                  const depth = (itemIndex - index + count) % count;
                  const front = depth === 0;
                  return (
                    <div
                      key={item.id}
                      aria-hidden={!front}
                      onClick={front ? open : () => setIndex(itemIndex)}
                      className={cn(
                        "absolute inset-0 cursor-pointer overflow-hidden rounded-lg transition-[transform,opacity] duration-[1000ms] ease-[cubic-bezier(0.16,1,0.3,1)] sm:rounded-xl",
                        DECK[depth] ?? (depth === count - 1 ? DECK_LEAVING : DECK_WAITING),
                        depth >= DECK.length && "pointer-events-none",
                        front && "group shadow-[0_50px_100px_-30px_rgb(0_0_0/0.9)] ring-1 ring-white/20",
                      )}
                    >
                      <Poster
                        src={artFor(item, "wide")}
                        alt={front ? item.title : ""}
                        gradient={item.posterGradient}
                        seed={item.id}
                        contentType={item.contentType}
                        ratio="none"
                        // The one in front first and in full. The next one follows once that has
                        // landed; the edges of the rest need no more than a small copy.
                        priority={front}
                        light={!front && !(landed && depth === 1)}
                        onLoad={front ? () => setLanded(true) : undefined}
                        sizes="(min-width: 1024px) 56vw, 100vw"
                        hero
                        imgClassName="group-hover:scale-100"
                        className="size-full"
                      />
                      {front ? (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors duration-500 group-hover:bg-black/35">
                          <span className="flex size-20 scale-50 items-center justify-center rounded-full bg-accent text-accent-fg opacity-0 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-100 group-hover:opacity-100">
                            <IconPlayerPlayFilled className="size-8 translate-x-0.5" />
                          </span>
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* The title */}
            <div key={video.id} className="min-w-0 lg:min-h-[25rem] lg:content-center">
              <h1
                style={line(0)}
                className={cn(
                  "animate-rise-in font-display font-bold leading-[1.02] text-fg",
                  video.title.length > 24
                    ? "text-3xl sm:text-5xl 2xl:text-6xl"
                    : "text-4xl sm:text-6xl 2xl:text-7xl",
                )}
              >
                {video.title}
              </h1>

              <div
                style={line(1)}
                className="mt-5 flex animate-rise-in flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium text-fg nx-tnum sm:text-base"
              >
                <RatingRing rating={video.ratingAverage} size={46} labelled />
                <span>{video.releaseDate.slice(0, 4)}</span>
                <span>{formatRuntime(video.durationSeconds)}</span>
                <span className="rounded-sm border border-white/45 px-2 text-sm leading-6">
                  {ageRatingLabel(video.rights.ageRating)}
                </span>
                <span>{leadGenre(video) ?? CONTENT_TYPE_LABELS[video.contentType]}</span>
                {video.pricing.sponsored ? (
                  <Badge tone="outline" size="sm">
                    Sponsored
                  </Badge>
                ) : null}
              </div>

              <p
                style={line(2)}
                className="nx-clamp-3 mt-5 max-w-xl animate-rise-in text-base leading-relaxed text-white/90 sm:text-lg"
              >
                {video.synopsis}
              </p>

              <p style={line(3)} className="mt-3 flex animate-rise-in flex-wrap gap-x-4 text-sm text-white/80">
                {channelName ? (
                  <Link
                    href={`/channel/${video.channelId}`}
                    className="font-semibold text-white transition-colors hover:text-accent"
                  >
                    {channelName}
                  </Link>
                ) : null}
                <span className="nx-tnum">{compactNumber(video.views)} views</span>
              </p>

              <div style={line(4)} className="mt-7 flex animate-rise-in flex-wrap items-center gap-2.5 sm:gap-3">
                <Button variant="primary" size="lg" className="nx-sheen h-14 px-6 sm:px-8" onClick={open}>
                  <IconPlayerPlayFilled />
                  {price ? "Watch preview" : "Play"}
                </Button>
                <Button variant="overlay" size="lg" className="h-14 px-5 sm:px-7" onClick={open}>
                  {price ? (
                    `From ${formatCurrency(price.amount, price.currency)}`
                  ) : (
                    <>
                      <IconInfoCircle />
                      More info
                    </>
                  )}
                </Button>
                <Button
                  variant="overlay"
                  size="icon-lg"
                  className="size-14"
                  aria-label={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}
                  title={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}
                  onClick={() => onToggleWatchlist(video.id)}
                >
                  {inWatchlist ? <IconBookmarkFilled className="text-accent" /> : <IconBookmark />}
                </Button>
              </div>
            </div>
          </div>

          {/* What is showing: whole frames again, the current one filling as it runs. */}
          <div className="mt-9 flex items-center gap-3 lg:mt-12">
            <Button
              variant="overlay"
              size="icon"
              className="hidden shrink-0 lg:inline-flex"
              aria-label="Previous featured title"
              onClick={() => setIndex((index - 1 + count) % count)}
            >
              <IconChevronLeft />
            </Button>
            <div className="-mx-4 flex flex-1 gap-3 overflow-x-auto px-4 pb-8 pt-3 -mb-6 [scrollbar-width:none] sm:mx-0 sm:px-2 lg:gap-4 lg:overflow-visible">
              {videos.map((item, itemIndex) => {
                const active = itemIndex === index;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`Show ${item.title}`}
                    aria-current={active}
                    onClick={() => setIndex(itemIndex)}
                    className={cn(
                      "group relative aspect-video w-32 shrink-0 overflow-hidden rounded-md transition-[transform,box-shadow,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-1.5 hover:opacity-100 sm:w-40 lg:w-auto lg:flex-1",
                      active
                        ? "opacity-100 shadow-[0_0_0_2px_#22A9D2,0_18px_40px_-14px_rgb(34_169_210/0.8)]"
                        : "opacity-65",
                    )}
                  >
                    <Poster
                      src={artFor(item, "wide")}
                      gradient={item.posterGradient}
                      seed={item.id}
                      contentType={item.contentType}
                      ratio="none"
                      priority
                      sizes="(min-width: 1024px) 14vw, 160px"
                      className="size-full"
                    />
                    <span className="absolute inset-x-0 bottom-0 hidden truncate bg-gradient-to-t from-black/85 to-transparent px-3 pb-2.5 pt-8 text-left text-xs font-semibold text-white lg:block">
                      {item.title}
                    </span>
                    {active ? (
                      <span
                        className="nx-fill-x absolute inset-x-0 bottom-0 h-1 origin-left bg-accent"
                        style={{
                          animationDuration: `${HERO_MS}ms`,
                          animationPlayState: paused ? "paused" : "running",
                        }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
            <Button
              variant="overlay"
              size="icon"
              className="hidden shrink-0 lg:inline-flex"
              aria-label="Next featured title"
              onClick={() => setIndex((index + 1) % count)}
            >
              <IconChevronRight />
            </Button>
          </div>
        </div>
      </section>

      <HeroSearch />
    </div>
  );
}

/** Same bones as the hero, so nothing jumps when the titles arrive. */
/** Shown when nothing is featured yet: what Nexus is, and where to start. */
function HeroWelcome() {
  return (
    <section className={HERO_FRAME}>
      <div className="mx-auto max-w-[120rem] px-4 pb-24 pt-[calc(var(--nx-header-h)+3rem)] sm:px-6 sm:pb-28 lg:px-10 lg:pt-[calc(var(--nx-header-h)+6rem)]">
        <h1 className="max-w-3xl animate-rise-in font-display text-4xl font-bold leading-[1.02] text-fg sm:text-6xl">
          Welcome to MYHitch Nexus
        </h1>
        <p className="mt-5 max-w-xl animate-rise-in text-base leading-relaxed text-white/90 sm:text-lg">
          Films, brand videos, courses and live events from independent publishers. Start watching, or publish your own.
        </p>
        <div className="mt-8 flex animate-rise-in flex-wrap gap-3">
          <Button variant="primary" size="lg" href="/explore">
            <IconPlayerPlayFilled />
            Start watching
          </Button>
          <Button variant="secondary" size="lg" href="/studio/upload">
            Publish your own
          </Button>
        </div>
      </div>
    </section>
  );
}

function HeroSkeleton() {
  return (
    <div aria-hidden className={HERO_FRAME}>
      <div className="mx-auto max-w-[120rem] px-4 pb-16 pt-[calc(var(--nx-header-h)+1rem)] sm:px-6 sm:pb-20 lg:px-10 lg:pt-[calc(var(--nx-header-h)+3rem)]">
        <div className="grid items-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] 3xl:gap-x-20">
          <div className="order-first pt-[4%] lg:order-last lg:pr-[7%]">
            <div className="nx-skeleton aspect-video rounded-lg sm:rounded-xl" />
          </div>
          <div className="space-y-5 lg:min-h-[25rem] lg:content-center">
            <div className="nx-skeleton h-14 w-4/5 rounded" />
            <div className="nx-skeleton h-6 w-3/5 rounded" />
            <div className="nx-skeleton h-20 w-full rounded" />
            <div className="nx-skeleton h-14 w-40 rounded-full" />
          </div>
        </div>
        <div className="mt-9 flex gap-4 lg:mt-12">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <div key={item} className="nx-skeleton aspect-video w-32 shrink-0 rounded-md lg:w-auto lg:flex-1" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The site search, set half over the hero's lower edge. */
function HeroSearch() {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  return (
    <form
      role="search"
      aria-label="Find something to watch"
      onSubmit={(event) => {
        event.preventDefault();
        if (query.trim()) router.push(`/search?q=${encodeURIComponent(query.trim())}`);
      }}
      className="relative z-10 mx-4 -mt-7 sm:mx-auto sm:-mt-8 sm:w-[min(46rem,88%)]"
    >
      <div className="flex h-14 items-center rounded-full bg-white pl-5 pr-1.5 text-[#07133D] shadow-[0_24px_60px_-16px_rgb(2_5_18/0.75)] ring-1 ring-[#07133D]/10 transition-shadow duration-500 focus-within:shadow-[0_0_0_4px_rgb(34_169_210/0.45),0_24px_60px_-16px_rgb(34_169_210/0.6)] sm:h-16 sm:pl-7 sm:pr-2">
        <IconSearch aria-hidden className="size-5 shrink-0 text-[#07133D]/70" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Film, series, creator, cast…"
          aria-label="Film, series, creator or cast member"
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-base font-medium placeholder:font-normal placeholder:text-[#07133D]/65 focus:outline-none"
        />
        <button
          type="submit"
          className="nx-sheen h-11 rounded-full bg-[#22A9D2] px-5 text-sm font-bold text-[#050608] transition-[background-color,transform] duration-300 hover:bg-[#54c3e5] active:scale-95 sm:h-12 sm:px-8 sm:text-base"
        >
          Find it
        </button>
      </div>
    </form>
  );
}

"use client";

import * as React from "react";
import { artworkUri, letterTitle } from "@/lib/artwork";
import { assetPath, cn } from "@/lib/utils";

// The repo's stand-in SVGs are flat gradients; a drawn scene replaces them.
const PLACEHOLDER = /^\/images\/(banners|categories|heroes|live|thumbnails)\/[^/]+\.svg$/;

// The shipped key art has a .webp beside each .jpg at about a tenth of the weight.
const lighter = (src: string) =>
  src.replace(/^(\/images\/(?:heroes|thumbnails)\/[^/]+)\.jpg$/, "$1.webp");

/** Nothing to show: no address, or one of the flat stand-ins. */
const isBlank = (src?: string | null) => !src || PLACEHOLDER.test(src);

/** A title's best picture for the shape it is going into. */
export function artFor(
  video: { thumbnailUrl?: string | null; heroUrl?: string | null },
  shape: "upright" | "wide",
): string | undefined {
  const order =
    shape === "upright" ? [video.thumbnailUrl, video.heroUrl] : [video.heroUrl, video.thumbnailUrl];
  return order.find((src) => !isBlank(src)) ?? order.find(Boolean) ?? undefined;
}

// TMDB serves every picture at several widths: ask for the one that fits.
const TMDB = /^(https:\/\/image\.tmdb\.org\/t\/p\/)[^/]+\//;
const fitted = (src: string, width: string) => src.replace(TMDB, `$1${width}/`);

/** Every width worth choosing between, for the browser to pick from by how large it is drawn. */
const widthsOf = (src: string, hero?: boolean) =>
  TMDB.test(src)
    ? [
        ...(hero ? [] : ["w300", "w500"]),
        "w780",
        ...(hero ? ["w1280", "w1920_and_h1080_bestv2"] : []),
      ]
        .map((width) => `${fitted(src, width)} ${/\d+/.exec(width)![0]}w`)
        .join(", ")
    : undefined;

interface Focus {
  scale: number;
  origin: string;
}

/**
 * The launch catalogue's key art has titles and credits printed into it, which
 * fight with the title set over a hero and lose their edges in an upright crop.
 * These frame the picture instead of the lettering. Anything not listed is shown
 * as supplied.
 */
const KEY_ART: Array<{ match: RegExp; hero: Focus; upright: Focus }> = [
  { match: /vid_helio_aurora/, hero: { scale: 1.66, origin: "62% 60%" }, upright: { scale: 1.5, origin: "40% 62%" } },
  { match: /vid_ledger_water/, hero: { scale: 1.86, origin: "100% 52%" }, upright: { scale: 1.45, origin: "72% 46%" } },
  { match: /vid_orbit_session/, hero: { scale: 1.42, origin: "60% 100%" }, upright: { scale: 1.45, origin: "50% 94%" } },
  { match: /vid_saltmarsh/, hero: { scale: 2.06, origin: "90% 26%" }, upright: { scale: 1.75, origin: "86% 34%" } },
];

export interface PosterProps {
  gradient: [string, string];
  seed: string;
  className?: string;
  ratio?: "video" | "poster" | "square" | "banner" | "none";
  children?: React.ReactNode;
  overlayClassName?: string;
  src?: string;
  alt?: string;
  imgClassName?: string;
  contentType?: string;
  lettering?: string;
  /** Above-the-fold artwork loads straight away instead of lazily. */
  priority?: boolean;
  /** Full-bleed behind its own heading: frame the picture, not its printed title. */
  hero?: boolean;
  /** Only its colours will be seen, so a very small copy is enough. */
  ambient?: boolean;
  /** Behind the one being looked at: a small copy, once everything else has been asked for. */
  light?: boolean;
  /** How wide it is drawn, as in the `sizes` of an <img>. */
  sizes?: string;
  onLoad?: () => void;
}

/**
 * A title's artwork: its own image when it has one, otherwise a scene drawn
 * from its id (lib/artwork.ts). Pass `lettering` to set the title on an upright
 * poster the way a printed one would carry it.
 */
export function Poster({
  gradient,
  seed,
  className,
  ratio = "video",
  children,
  overlayClassName,
  src,
  alt = "",
  imgClassName,
  contentType,
  lettering,
  priority,
  hero,
  ambient,
  light,
  sizes = hero ? "100vw" : undefined,
  onLoad,
}: PosterProps) {
  const [imageError, setImageError] = React.useState(false);
  React.useEffect(() => setImageError(false), [src]);

  const ratioClass = {
    video: "aspect-video",
    poster: "aspect-[2/3]",
    square: "aspect-square",
    banner: "aspect-[4/1]",
    none: "",
  }[ratio];

  const hasValidImage = !isBlank(src) && !imageError;
  const shape = ratio === "poster" ? "tall" : ratio === "square" ? "square" : "wide";
  const art = React.useMemo(
    () => (hasValidImage ? "" : artworkUri({ seed, gradient, contentType, shape })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- gradient is a fresh array each render
    [hasValidImage, seed, gradient?.[0], contentType, shape],
  );

  const upright = ratio === "poster" || ratio === "square";
  const keyArt = hasValidImage && (hero || upright) ? KEY_ART.find((entry) => entry.match.test(src!)) : undefined;
  const focus = keyArt ? (hero ? keyArt.hero : keyArt.upright) : undefined;

  const imageClass =
    "absolute inset-0 size-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.07]";

  return (
    // Whatever sits on artwork sits on something dark, in either theme.
    <div
      data-surface="cinema"
      className={cn("relative overflow-hidden bg-surface-2", ratioClass, className)}
    >
      {hasValidImage ? (
        <>
          <img
            src={assetPath(fitted(lighter(src!), ambient || light ? "w300" : hero ? "w1280" : upright ? "w500" : "w780"))}
            srcSet={sizes && !ambient && !light ? widthsOf(lighter(src!), hero) : undefined}
            sizes={sizes}
            alt={alt}
            loading={priority || ambient ? "eager" : "lazy"}
            fetchPriority={ambient || light ? "low" : hero && priority ? "high" : undefined}
            decoding="async"
            onLoad={onLoad}
            onError={() => setImageError(true)}
            className={cn(imageClass, imgClassName, focus && "!transform-none")}
            style={
              focus
                ? {
                    scale: String(focus.scale),
                    transformOrigin: focus.origin,
                    objectPosition: focus.origin,
                  }
                : undefined
            }
          />
          {focus && !hero && lettering ? <Lettering title={lettering} /> : null}
        </>
      ) : (
        <>
          <img
            src={art}
            alt=""
            aria-hidden
            decoding="async"
            className={cn(imageClass, overlayClassName, imgClassName)}
          />
          {lettering ? <Lettering title={lettering} /> : null}
        </>
      )}
      {children}
    </div>
  );
}

function Lettering({ title }: { title: string }) {
  const lines = letterTitle(title);
  let y = 0;
  const rows = lines.map((line) => {
    const cap = line.size * 100 * 0.72;
    y += cap + (y === 0 ? 0 : 3.4);
    return { ...line, y };
  });
  return (
    <div
      aria-hidden
      className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-[8%] pb-[16%] pt-[30%]"
    >
      <svg viewBox={`0 0 100 ${y.toFixed(1)}`} className="block w-full overflow-visible">
        {rows.map((row, index) => (
          <text
            key={index}
            x="0"
            y={row.y.toFixed(1)}
            fill="#fff"
            fontSize={(row.size * 100).toFixed(1)}
            fontWeight="800"
            textLength={row.text.length > 2 ? "100" : undefined}
            lengthAdjust="spacingAndGlyphs"
            style={{ fontStretch: `${row.stretch.toFixed(0)}%`, textTransform: "uppercase" }}
          >
            {row.text}
          </text>
        ))}
      </svg>
    </div>
  );
}

import { hashString } from "./utils";

/**
 * Generated cover art for titles that have no image of their own.
 *
 * Every scene is drawn from the title's id, so a title keeps the same art
 * everywhere it appears. The title's own stored colour lights the scene; navy
 * and cyan hold the set together. It returns a data URI rather than markup: a
 * page can show sixty of these, and an image costs one DOM node where inline
 * SVG would cost forty.
 */

export type ArtScene =
  | "ridge"
  | "sea"
  | "city"
  | "stage"
  | "orbit"
  | "ripple"
  | "doorway"
  | "dunes";

/** Which scenes suit which kind of content. The seed picks one of them. */
const SCENES_BY_TYPE: Record<string, ArtScene[]> = {
  film: ["ridge", "doorway", "sea", "orbit", "dunes"],
  documentary: ["sea", "ridge", "doorway", "dunes"],
  music: ["ripple", "stage"],
  podcast: ["ripple", "doorway"],
  live: ["stage"],
  entertainment: ["stage", "city"],
  news: ["city", "doorway"],
  commercial: ["city", "doorway", "dunes"],
  education: ["orbit", "doorway", "ripple"],
  tourism: ["ridge", "sea", "dunes"],
  government: ["city", "sea"],
  nonprofit: ["ridge", "dunes", "sea"],
  "user-generated": ["dunes", "city", "ripple", "orbit"],
};
const ALL_SCENES: ArtScene[] = ["ridge", "sea", "city", "stage", "orbit", "ripple", "doorway", "dunes"];

type Rgb = [number, number, number];
const BLACK: Rgb = [5, 6, 8];
const NAVY: Rgb = [7, 19, 61];
const CYAN: Rgb = [34, 169, 210];
const WHITE: Rgb = [255, 255, 255];

function parseHex(value: string): Rgb {
  const match = /^#?([0-9a-f]{6})$/i.exec(value?.trim() ?? "");
  if (!match) return NAVY;
  const n = parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const css = (c: Rgb) => `rgb(${c.map((v) => Math.round(v)).join(",")})`;

/** Stored poster colours are very dark. This lifts one to a usable light while
 * keeping its hue. */
function toLight([r, g, b]: Rgb): Rgb {
  // Purples and pinks lean back towards the brand's blue.
  const c: Rgb = r > g && b > g ? [g + (r - g) * 0.2, g, Math.max(r, b)] : [r, g, b];
  const peak = Math.max(...c, 1);
  const floor = Math.min(...c);
  return c.map((v) => {
    const spread = (v - floor) / (peak - floor || 1);
    return 70 + spread * 160;
  }) as Rgb;
}

function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Midpoint displacement: the jagged line of a mountain range. */
function ridgeLine(rand: () => number, base: number, height: number, rough: number): number[] {
  let points = [base - rand() * height * 0.4, base - rand() * height * 0.4];
  let amp = height;
  while (points.length < 65) {
    const next: number[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      next.push(points[i], (points[i] + points[i + 1]) / 2 + (rand() - 0.58) * amp);
    }
    next.push(points[points.length - 1]);
    points = next;
    amp *= rough;
  }
  return points;
}
const area = (points: number[], w: number, h: number) =>
  `M0 ${h}L${points
    .map((y, i) => `${((i / (points.length - 1)) * w).toFixed(1)} ${y.toFixed(1)}`)
    .join("L")}L${w} ${h}Z`;

const cache = new Map<string, string>();

export function artworkUri({
  seed,
  gradient,
  contentType,
  shape = "wide",
}: {
  seed: string;
  gradient: [string, string];
  contentType?: string;
  shape?: "wide" | "tall" | "square";
}): string {
  const key = `${seed}|${gradient?.[0]}|${contentType ?? ""}|${shape}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const hash = hashString(seed);
  const rand = random(hash);
  for (let i = 0; i < 4; i++) rand();
  const pool = (contentType && SCENES_BY_TYPE[contentType]) || ALL_SCENES;
  const scene = pool[hash % pool.length];

  const w = shape === "tall" ? 400 : shape === "square" ? 480 : 800;
  const h = shape === "tall" ? 600 : shape === "square" ? 480 : 450;

  const own = toLight(parseHex(gradient?.[0] ?? ""));
  const light = mix(own, CYAN, 0.28 + rand() * 0.3);
  const glow = mix(light, WHITE, 0.35);
  const sky = mix(mix(BLACK, NAVY, 0.8), light, 0.08);
  const sun = { x: w * (0.3 + rand() * 0.5), y: h * (0.3 + rand() * 0.2) };

  const defs = [
    `<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${css(sky)}"/><stop offset=".55" stop-color="${css(mix(sky, light, 0.34))}"/><stop offset="1" stop-color="${css(BLACK)}"/></linearGradient>`,
    `<radialGradient id="g"><stop offset="0" stop-color="${css(glow)}" stop-opacity=".85"/><stop offset=".35" stop-color="${css(light)}" stop-opacity=".34"/><stop offset="1" stop-color="${css(light)}" stop-opacity="0"/></radialGradient>`,
    `<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${w / 60}"/></filter>`,
    `<filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="${hash % 97}"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .55 -.14"/></filter>`,
  ];
  const out: string[] = [`<rect width="${w}" height="${h}" fill="url(#s)"/>`];
  const halo = (x: number, y: number, r: number, o = 1) =>
    `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(0)}" fill="url(#g)" opacity="${o}"/>`;

  if (scene === "ridge") {
    out.push(halo(sun.x, sun.y, w * 0.5));
    out.push(`<circle cx="${sun.x}" cy="${sun.y}" r="${w * 0.035}" fill="${css(mix(glow, WHITE, 0.6))}"/>`);
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const line = ridgeLine(rand, h * (0.56 + t * 0.34), h * (0.4 - t * 0.2), 0.54);
      out.push(`<path d="${area(line, w, h)}" fill="${css(mix(mix(light, sky, 0.5), BLACK, 0.22 + t * 0.76))}"/>`);
      if (i < 3)
        out.push(`<ellipse cx="${w / 2}" cy="${h * (0.76 + t * 0.14)}" rx="${w * 0.7}" ry="${h * 0.05}" fill="${css(light)}" opacity="${0.2 - t * 0.12}" filter="url(#b)"/>`);
    }
  } else if (scene === "sea") {
    const horizon = h * 0.56;
    out.push(halo(sun.x, horizon, w * 0.55));
    out.push(`<circle cx="${sun.x}" cy="${horizon - w * 0.02}" r="${w * 0.055}" fill="${css(mix(glow, WHITE, 0.5))}"/>`);
    out.push(`<rect y="${horizon}" width="${w}" height="${h - horizon}" fill="url(#w)"/>`);
    defs.push(`<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${css(mix(sky, light, 0.42))}"/><stop offset=".3" stop-color="${css(mix(sky, light, 0.14))}"/><stop offset="1" stop-color="${css(BLACK)}"/></linearGradient>`);
    for (let i = 0; i < 46; i++) {
      const t = Math.pow(i / 46, 1.5);
      const y = horizon + 2 + t * (h - horizon);
      const spread = w * (0.04 + t * 0.3);
      const len = w * (0.02 + rand() * 0.1) * (1 + t * 2);
      out.push(`<rect x="${(sun.x + (rand() - 0.5) * spread * 2 - len / 2).toFixed(0)}" y="${y.toFixed(1)}" width="${len.toFixed(0)}" height="${(0.8 + t * 3).toFixed(1)}" rx="2" fill="${css(glow)}" opacity="${((1 - t) * 0.6 + 0.08).toFixed(2)}"/>`);
    }
  } else if (scene === "city") {
    out.push(halo(sun.x, h * 0.62, w * 0.6));
    for (let layer = 0; layer < 3; layer++) {
      const tone = css(mix(mix(light, sky, 0.55), BLACK, 0.3 + layer * 0.32));
      let x = -10;
      while (x < w) {
        const bw = w * (0.03 + rand() * 0.06) * (1 + layer * 0.4);
        const bh = h * (0.2 + rand() * 0.42) * (1 - layer * 0.12);
        const top = h * (0.88 + layer * 0.06) - bh;
        out.push(`<rect x="${x.toFixed(0)}" y="${top.toFixed(0)}" width="${bw.toFixed(0)}" height="${h}" fill="${tone}"/>`);
        if (layer > 0) {
          for (let k = 0; k < 7; k++) {
            if (rand() < 0.5) continue;
            out.push(`<rect x="${(x + bw * (0.15 + rand() * 0.6)).toFixed(0)}" y="${(top + 8 + rand() * bh * 0.7).toFixed(0)}" width="${layer + 1.5}" height="${layer + 2.5}" fill="${css(rand() < 0.3 ? [255, 214, 160] : glow)}" opacity="${(0.35 + rand() * 0.5).toFixed(2)}"/>`);
          }
        }
        x += bw + rand() * 4;
      }
    }
  } else if (scene === "stage") {
    const count = 5 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const x = (w * (i + 0.5)) / count;
      const lean = (rand() - 0.5) * w * 0.5;
      const half = w * (0.04 + rand() * 0.05);
      out.push(`<path d="M${x - 3} ${-10}L${x + 3} ${-10}L${(x + lean + half).toFixed(0)} ${h * 0.92}L${(x + lean - half).toFixed(0)} ${h * 0.92}Z" fill="${css(i % 2 ? light : CYAN)}" opacity="${(0.2 + rand() * 0.24).toFixed(2)}" filter="url(#b)"/>`);
      out.push(halo(x, 0, w * 0.06));
    }
    out.push(halo(w / 2, h * 0.86, w * 0.5, 0.8));
    for (let i = 0; i < 30; i++) {
      const r = w * (0.014 + rand() * 0.012);
      const x = (i / 29) * w;
      const y = h * (0.9 + rand() * 0.04);
      out.push(`<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(1)}" fill="${css(BLACK)}"/><rect x="${(x - r * 2).toFixed(0)}" y="${(y + r * 0.8).toFixed(0)}" width="${(r * 4).toFixed(0)}" height="${h}" rx="${r}" fill="${css(BLACK)}"/>`);
      if (rand() < 0.22)
        out.push(`<rect x="${(x + r).toFixed(0)}" y="${(y - r * 2.1).toFixed(0)}" width="${(r * 0.42).toFixed(1)}" height="${(r * 3.4).toFixed(0)}" rx="${(r * 0.2).toFixed(1)}" transform="rotate(${(rand() * 24 - 12).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})" fill="${css(BLACK)}"/>`);
    }
  } else if (scene === "orbit") {
    for (let i = 0; i < 90; i++)
      out.push(`<circle cx="${(rand() * w).toFixed(0)}" cy="${(rand() * h).toFixed(0)}" r="${(0.4 + rand() * 1).toFixed(1)}" fill="#fff" opacity="${(0.2 + rand() * 0.7).toFixed(2)}"/>`);
    const r = Math.max(w, h) * (0.42 + rand() * 0.16);
    const px = w * (rand() < 0.5 ? 0.2 : 0.8);
    const py = h + r * 0.35;
    defs.push(`<radialGradient id="p" cx=".5" cy=".5" r=".5"><stop offset=".86" stop-color="${css(BLACK)}"/><stop offset=".965" stop-color="${css(mix(BLACK, light, 0.45))}"/><stop offset="1" stop-color="${css(glow)}"/></radialGradient>`);
    out.push(`<circle cx="${px}" cy="${py}" r="${r * 1.05}" fill="${css(light)}" opacity=".6" filter="url(#b)"/>`);
    out.push(`<circle cx="${px}" cy="${py}" r="${r}" fill="url(#p)"/>`);
    out.push(halo(px + (w / 2 - px) * 0.7, py - r * 0.96, w * 0.26));
  } else if (scene === "ripple") {
    const cx = w * (0.35 + rand() * 0.3);
    const cy = h * (0.42 + rand() * 0.16);
    out.push(halo(cx, cy, w * 0.62, 0.8));
    const rings = 26;
    const squash = shape === "wide" ? 0.62 : 0.94;
    const wobble = 2 + Math.floor(rand() * 4);
    for (let i = rings; i > 0; i--) {
      const t = i / rings;
      const r = w * 0.04 + t * w * 0.56;
      const pts: string[] = [];
      for (let a = 0; a <= 72; a++) {
        const angle = (a / 72) * Math.PI * 2;
        const rr = r * (1 + 0.07 * t * Math.sin(angle * wobble + i * 0.42));
        pts.push(`${(cx + Math.cos(angle) * rr).toFixed(1)} ${(cy + Math.sin(angle) * rr * squash).toFixed(1)}`);
      }
      out.push(`<path d="M${pts.join("L")}Z" fill="${css(mix(mix(light, NAVY, 0.4), BLACK, 0.35 + t * 0.6))}" fill-opacity=".34" stroke="${css(glow)}" stroke-width="${(1.7 - t).toFixed(2)}" stroke-opacity="${(0.75 - t * 0.6).toFixed(2)}"/>`);
    }
    out.push(`<circle cx="${cx}" cy="${cy}" r="${w * 0.018}" fill="${css(mix(glow, WHITE, 0.6))}"/>`);
  } else if (scene === "doorway") {
    const dw = w * (shape === "wide" ? 0.1 : 0.2);
    const dh = h * 0.46;
    const x = w * (shape === "wide" ? 0.6 + rand() * 0.14 : 0.5) - dw / 2;
    const floor = h * 0.72;
    out.push(`<rect width="${w}" height="${h}" fill="${css(BLACK)}" opacity=".62"/>`);
    out.push(halo(x + dw / 2, floor - dh / 2, w * 0.46));
    out.push(`<path d="M${x} ${floor}L${x + dw} ${floor}L${x + dw * 3.4} ${h}L${x - dw * 2.4} ${h}Z" fill="${css(light)}" opacity=".5" filter="url(#b)"/>`);
    out.push(`<rect x="${x}" y="${floor - dh}" width="${dw}" height="${dh}" fill="${css(mix(glow, WHITE, 0.45))}"/>`);
    const fx = x + dw * (0.35 + rand() * 0.3);
    const fh = dh * 0.42;
    out.push(`<circle cx="${fx}" cy="${floor - fh}" r="${fh * 0.085}" fill="${css(BLACK)}"/><path d="M${fx - fh * 0.12} ${floor - fh * 0.88}h${fh * 0.24}l${fh * 0.03} ${fh * 0.92}h${-fh * 0.3}Z" fill="${css(BLACK)}"/>`);
    out.push(`<path d="M${fx - fh * 0.14} ${floor + 2}h${fh * 0.28}l${fh * 0.2} ${h * 0.24}h${-fh * 0.6}Z" fill="${css(BLACK)}" opacity=".6" filter="url(#b)"/>`);
  } else {
    out.push(halo(sun.x, sun.y, w * 0.6));
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const y = h * (0.48 + t * 0.4);
      const a = h * (0.16 - t * 0.05);
      const c1 = w * (0.2 + rand() * 0.2);
      const c2 = w * (0.6 + rand() * 0.2);
      const crest = w * (0.35 + rand() * 0.3);
      const d = `M0 ${y}C${c1} ${y - a * rand() * 1.6} ${crest - w * 0.12} ${y - a} ${crest} ${y - a}C${crest + w * 0.1} ${y - a} ${c2} ${y + a * 0.5} ${w} ${y - a * 0.3 * rand()}`;
      defs.push(`<linearGradient id="d${i}" x1="0" y1="0" x2="1" y2=".35"><stop offset="0" stop-color="${css(mix(light, BLACK, 0.25 + t * 0.6))}"/><stop offset="1" stop-color="${css(mix(sky, BLACK, 0.5 + t * 0.45))}"/></linearGradient>`);
      out.push(`<path d="${d}L${w} ${h}L0 ${h}Z" fill="url(#d${i})"/><path d="${d}" fill="none" stroke="${css(glow)}" stroke-width="1.2" opacity="${(0.7 - t * 0.6).toFixed(2)}"/>`);
    }
  }

  out.push(`<rect width="${w}" height="${h}" filter="url(#n)" opacity=".13"/>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"><defs>${defs.join("")}</defs>${out.join("")}</svg>`;
  const uri = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  cache.set(key, uri);
  return uri;
}

/* ---------------------------- Poster lettering --------------------------- */

export interface LetteringLine {
  text: string;
  /** Font size, as a share of the poster's width. */
  size: number;
  /** Archivo width axis, 62–125. */
  stretch: number;
}

/**
 * Sets a title the way a poster does: each line runs the full width, and the
 * typeface's width axis absorbs the difference between a short word and a long
 * one.
 */
export function letterTitle(title: string): LetteringLine[] {
  const words = title
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .slice(0, 9);
  const longest = Math.max(...words.map((word) => word.length), 1);
  const limit = Math.max(longest, words.length > 5 ? 12 : 8);
  const lines: string[] = [];
  for (const word of words) {
    const last = lines[lines.length - 1];
    if (last && (last.length + 1 + word.length <= limit || last.length <= 2)) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else lines.push(word);
  }
  return lines.slice(0, 5).map((text) => {
    // At weight 800, a capital averages about 0.0068em of width per unit of stretch.
    const perEm = text.length * 0.0068;
    const ideal = 0.2;
    const stretch = Math.min(125, Math.max(62, 1 / (perEm * ideal)));
    return { text, stretch, size: Math.min(0.3, 1 / (perEm * stretch)) };
  });
}

/** A title's scene as a CSS background, for the small thumbnails in studio and admin lists. */
export function artworkStyle(video: {
  id: string;
  posterGradient: [string, string];
  contentType?: string;
  thumbnailUrl?: string | null;
  heroUrl?: string | null;
}) {
  const supplied = video.heroUrl || video.thumbnailUrl;
  const uri = supplied || artworkUri({
    seed: video.id,
    gradient: video.posterGradient,
    contentType: video.contentType,
    shape: "wide",
  });
  return {
    backgroundImage: `url("${uri}")`,
    backgroundSize: "cover",
    backgroundPosition: "center",
  };
}

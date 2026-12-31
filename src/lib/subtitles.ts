// Subtitle files: reads .srt and .vtt into timed lines, and writes WebVTT back out.
// Pure (no imports), so the server, the player and the tests share it.

export interface Cue {
  /** Seconds from the start. */
  start: number;
  end: number;
  text: string;
}

export const MAX_SUBTITLE_BYTES = 1_000_000;
export const MAX_CUES = 6_000;

const TIME = /(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

function seconds(stamp: string): number | null {
  const m = TIME.exec(stamp.trim());
  if (!m) return null;
  const [, h, min, s, ms] = m;
  return Number(h ?? 0) * 3600 + Number(min) * 60 + Number(s) + Number(ms.padEnd(3, "0")) / 1000;
}

/** Reads an .srt or .vtt file. Lines without valid times are skipped; tags are removed. */
export function parseSubtitles(input: string): Cue[] {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const cues: Cue[] = [];
  for (const block of text.split(/\n{2,}/)) {
    const lines = block.split("\n").filter((line) => line.trim() !== "");
    const at = lines.findIndex((line) => line.includes("-->"));
    if (at === -1) continue;
    const [from, rest] = lines[at].split("-->");
    const start = seconds(from);
    const end = seconds((rest ?? "").trim().split(/\s+/)[0] ?? "");
    if (start === null || end === null || end <= start) continue;
    const body = lines
      .slice(at + 1)
      .map((line) => line.replace(/<[^>]*>/g, "").replace(/\{\\[^}]*\}/g, "").trim())
      .filter(Boolean)
      .join("\n");
    if (body) cues.push({ start, end, text: body });
  }
  return cues.sort((a, b) => a.start - b.start);
}

/** Why a file can't be used, or null when it can. */
export function subtitleProblem(input: string): string | null {
  if (new TextEncoder().encode(input).length > MAX_SUBTITLE_BYTES) return "That subtitle file is over 1 MB.";
  const cues = parseSubtitles(input);
  if (cues.length === 0) return "That file has no subtitle lines. Use an .srt or .vtt file.";
  if (cues.length > MAX_CUES) return `That file has more than ${MAX_CUES} subtitle lines.`;
  return null;
}

function stamp(total: number): string {
  const ms = Math.round(total * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
}

/** WebVTT for a list of cues. Text that could end a cue early is made safe. */
export function toVtt(cues: readonly Cue[]): string {
  const body = cues
    .map((cue) => `${stamp(cue.start)} --> ${stamp(cue.end)}\n${cue.text.replace(/-->/g, "->").replace(/\n{2,}/g, "\n")}`)
    .join("\n\n");
  return `WEBVTT\n\n${body}\n`;
}

/** The line showing at a moment, or null. */
export function cueAt(cues: readonly Cue[], time: number): Cue | null {
  let lo = 0;
  let hi = cues.length - 1;
  let found: Cue | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= time) {
      found = cues[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found && time < found.end ? found : null;
}

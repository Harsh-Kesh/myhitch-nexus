// Server-only. Google Cloud Translation (Basic, v2): POST /language/translate/v2 with the
// API key as ?key=. Up to 128 strings a request, and Google recommends at most 5,000
// characters a request, so lines are sent in batches under both. Priced per character
// (the first 500,000 a month are free), which is why subtitleFiles.ts keeps every result.
import "server-only";

// GOOGLE_TRANSLATE_ENDPOINT is only for local tests against a stand-in server.
const URL_V2 = process.env.GOOGLE_TRANSLATE_ENDPOINT?.trim() || "https://translation.googleapis.com/language/translate/v2";
const MAX_STRINGS = 100;
const MAX_CHARS = 4_500;
const AT_ONCE = 4;

export class TranslateNotConfiguredError extends Error {}

export const translateConfigured = (): boolean => Boolean(process.env.GOOGLE_TRANSLATE_API_KEY?.trim());

/** Splits lines into requests under Google's limits, keeping their order. */
export function batches(lines: readonly string[]): string[][] {
  const out: string[][] = [];
  let current: string[] = [];
  let chars = 0;
  for (const line of lines) {
    if (current.length && (current.length >= MAX_STRINGS || chars + line.length > MAX_CHARS)) {
      out.push(current);
      current = [];
      chars = 0;
    }
    current.push(line);
    chars += line.length;
  }
  if (current.length) out.push(current);
  return out;
}

function decode(text: string): string {
  return text
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, "\"")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

async function translateBatch(key: string, lines: string[], source: string | null, target: string): Promise<string[]> {
  const res = await fetch(`${URL_V2}?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: lines, target, ...(source ? { source } : {}), format: "text" }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => null)) as { data?: { translations?: Array<{ translatedText?: string }> }; error?: { message?: string } } | null;
  const out = data?.data?.translations;
  if (!res.ok || !out || out.length !== lines.length) {
    // Never log the key or the text: the status and Google's own message are enough.
    throw new Error(`Google Translate answered ${res.status}: ${data?.error?.message ?? "no translations"}`);
  }
  return out.map((item) => decode(item.translatedText ?? ""));
}

/** Translates lines, in order. source null lets Google detect it. */
export async function translateLines(lines: readonly string[], source: string | null, target: string): Promise<string[]> {
  const key = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
  if (!key) throw new TranslateNotConfiguredError("GOOGLE_TRANSLATE_API_KEY is not set.");
  const groups = batches(lines);
  const results: string[][] = new Array(groups.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, groups.length) }, async () => {
      while (next < groups.length) {
        const index = next++;
        results[index] = await translateBatch(key, groups[index], source, target);
      }
    }),
  );
  return results.flat();
}

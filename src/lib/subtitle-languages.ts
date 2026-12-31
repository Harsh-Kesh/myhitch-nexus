// The languages creators can upload subtitles in, and viewers can translate them into.
// Codes are the ones Google Translate uses (ISO 639-1).
export const SUBTITLE_LANGUAGES = [
  { name: "English", code: "en" },
  { name: "Sinhala", code: "si" },
  { name: "Tamil", code: "ta" },
  { name: "Urdu", code: "ur" },
  { name: "Arabic", code: "ar" },
  { name: "French", code: "fr" },
  { name: "German", code: "de" },
  { name: "Spanish", code: "es" },
  { name: "Portuguese", code: "pt" },
  { name: "Polish", code: "pl" },
  { name: "Welsh", code: "cy" },
] as const;

export type SubtitleLanguageCode = (typeof SUBTITLE_LANGUAGES)[number]["code"];

export function subtitleLanguage(code: string): { name: string; code: string } | null {
  return SUBTITLE_LANGUAGES.find((language) => language.code === code) ?? null;
}

/** The code for a language name, for tracks that only had a name. */
export function codeForLanguage(name: string): string {
  return SUBTITLE_LANGUAGES.find((language) => language.name.toLowerCase() === name.trim().toLowerCase())?.code
    ?? name.trim().slice(0, 2).toLowerCase();
}

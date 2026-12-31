"use client";

// Whether this site can translate subtitles, and into which languages (/api/subtitles/config/).
// Asked once per page load and shared by every player.
import * as React from "react";

export interface SubtitleConfig {
  translate: boolean;
  languages: Array<{ name: string; code: string }>;
}

let cached: SubtitleConfig | null = null;
let pending: Promise<SubtitleConfig> | null = null;

function load(): Promise<SubtitleConfig> {
  pending ??= fetch("/api/subtitles/config/")
    .then((res) => (res.ok ? (res.json() as Promise<SubtitleConfig>) : { translate: false, languages: [] }))
    .catch(() => ({ translate: false, languages: [] }))
    .then((config) => (cached = config));
  return pending;
}

export function useSubtitleConfig(): SubtitleConfig | null {
  const [config, setConfig] = React.useState<SubtitleConfig | null>(cached);
  React.useEffect(() => {
    if (cached) return;
    let live = true;
    void load().then((value) => live && setConfig(value));
    return () => {
      live = false;
    };
  }, []);
  return config;
}

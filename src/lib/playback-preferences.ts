"use client";

import * as React from "react";

/** How this browser should play things. Kept on the device, because "use less data" is about the
 * phone in your hand and not about your account. */
const KEYS = { autoplayNext: "nx-autoplay-next", dataSaver: "nx-data-saver" } as const;
const DEFAULTS = { autoplayNext: true, dataSaver: false };

export type PlaybackPreference = keyof typeof KEYS;

const listeners = new Set<() => void>();

export function readPlaybackPreference(name: PlaybackPreference): boolean {
  try {
    const saved = window.localStorage.getItem(KEYS[name]);
    return saved === null ? DEFAULTS[name] : saved === "1";
  } catch {
    return DEFAULTS[name];
  }
}

function save(name: PlaybackPreference, value: boolean) {
  try {
    window.localStorage.setItem(KEYS[name], value ? "1" : "0");
  } catch {
    // Storage is off (a private window): the choice just isn't remembered.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function usePlaybackPreference(name: PlaybackPreference): [boolean, (value: boolean) => void] {
  const value = React.useSyncExternalStore(
    subscribe,
    () => readPlaybackPreference(name),
    () => DEFAULTS[name],
  );
  return [value, React.useCallback((next: boolean) => save(name, next), [name])];
}

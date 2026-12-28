"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import * as React from "react";
import { AdPreroll } from "@/components/player/ad-preroll";
import * as api from "@/lib/mock-api";
import { channelById } from "@/lib/mock-api/data/channels";
import { qk, useCurrentUser, useSaveWatchProgress } from "@/lib/mock-api/hooks";
import type { PlaybackBlockReason, Video } from "@/lib/mock-api/types";
import { assetPath, clamp } from "@/lib/utils";

/**
 * The site-wide music player.
 *
 * It lives in <Providers>, above every route, with one <audio> element that never
 * unmounts: moving between pages can't interrupt it. Pages hand it tracks through
 * useMusic(); MusicDock (music-dock.tsx) is the only UI it has.
 *
 * It follows the same rules as the player on a title's own page: the same entitlement
 * check, the same preview limit, the same pre-roll ad, the same progress pings. It never
 * runs a pretend timeline — a track with no audio file says so.
 */

export type RepeatMode = "off" | "all" | "one";

export type MusicStatus =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "ad" }
  /** The free preview ran out. */
  | { kind: "limit"; seconds: number }
  /** Can't play; `retry` when trying again could help. */
  | { kind: "blocked"; message: string; unlock?: boolean; retry?: boolean };

interface MusicContextValue {
  queue: Video[];
  index: number;
  current: Video | null;
  playing: boolean;
  status: MusicStatus;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  muted: boolean;
  previewSeconds: number | null;
  /** The bar is on screen (embeds on other sites never show it). */
  docked: boolean;
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  /** Replace the queue and start. Starts at `startId`, or the first track. */
  play: (tracks: Video[], startId?: string, options?: { shuffle?: boolean }) => void;
  addToQueue: (track: Video) => void;
  removeFromQueue: (index: number) => void;
  jumpTo: (index: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  retry: () => void;
  /** Stop, empty the queue and put the player away. */
  close: () => void;
}

interface MusicTime {
  currentTime: number;
  duration: number;
  buffered: number;
}

const MusicContext = React.createContext<MusicContextValue | null>(null);
// Split out because it changes four times a second, and only the scrubber cares.
const MusicTimeContext = React.createContext<MusicTime>({ currentTime: 0, duration: 0, buffered: 0 });

export function useMusic() {
  const context = React.useContext(MusicContext);
  if (!context) throw new Error("useMusic must be used inside <MusicProvider>");
  return context;
}
export const useMusicTime = () => React.useContext(MusicTimeContext);

/** Titles the music player takes: anything uploaded as audio, plus recorded music. */
export const isAudioTitle = (video: Pick<Video, "kind" | "contentType">) =>
  video.kind === "audio" || video.contentType === "music" || video.contentType === "podcast";

const STORAGE_KEY = "nexus-music-v1";

// Safari only lets an element play by itself later if it was first played inside the tap.
// The access check and any ad come between the tap and the music, so the tap plays this.
const SILENCE =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

const shuffled = <T,>(items: T[]): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const BLOCK_MESSAGES = {
  "geo-restricted": "Not licensed in your region.",
  "age-gate": "Above this profile's age limit.",
  "adults-only": "R18+. Open the title to confirm you're 18 or over.",
  unavailable: "Not available right now.",
  "entitlement-required": "Included with a Nexus plan.",
  "preview-limit": "The free preview has ended.",
} satisfies Record<PlaybackBlockReason, string>;

export function MusicProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const pathname = usePathname();
  const { data: user } = useCurrentUser();
  const { mutate: saveProgress } = useSaveWatchProgress();
  const audioRef = React.useRef<HTMLAudioElement>(null);

  const [queue, setQueue] = React.useState<Video[]>([]);
  const [index, setIndex] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [status, setStatus] = React.useState<MusicStatus>({ kind: "idle" });
  const [shuffle, setShuffle] = React.useState(false);
  const [repeat, setRepeat] = React.useState<RepeatMode>("off");
  const [volume, setVolumeState] = React.useState(1);
  const [muted, setMuted] = React.useState(false);
  const [previewSeconds, setPreviewSeconds] = React.useState<number | null>(null);
  const [expanded, setExpanded] = React.useState(false);
  const [time, setTime] = React.useState<MusicTime>({ currentTime: 0, duration: 0, buffered: 0 });

  const current = queue[index] ?? null;

  // The order before shuffling, so turning shuffle off puts it back.
  const unshuffledRef = React.useRef<Video[]>([]);
  // Bumped on every load: an answer for a track that has since been skipped is dropped.
  const loadRef = React.useRef(0);
  const grantedRef = React.useRef(false);
  // False until a real track is in the element: its events mean nothing before that.
  const cuedRef = React.useRef(false);
  const lastSavedRef = React.useRef(-1);
  const stateRef = React.useRef({ queue, index, repeat, status, previewSeconds, current });
  stateRef.current = { queue, index, repeat, status, previewSeconds, current };

  const start = React.useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !cuedRef.current) return;
    // One thing plays at a time: a film on this page gives way to the music.
    document.querySelectorAll<HTMLMediaElement>("video, audio").forEach((element) => {
      if (element !== audio && !element.paused) element.pause();
    });
    try {
      await audio.play();
    } catch (error) {
      // The browser refused to start without a tap. The track stays ready to play.
      if (error instanceof DOMException && error.name === "NotAllowedError") setPlaying(false);
    }
  }, []);

  /** Fetch, check and cue one track. */
  const load = React.useCallback(
    async (track: Video, { autoplay, at = 0 }: { autoplay: boolean; at?: number }) => {
      const audio = audioRef.current;
      if (!audio) return;
      const token = ++loadRef.current;
      const stale = () => token !== loadRef.current;

      cuedRef.current = false;
      audio.pause();
      if (autoplay) {
        audio.src = SILENCE;
        audio.play().catch(() => {});
      } else {
        audio.removeAttribute("src");
        audio.load();
      }
      grantedRef.current = false;
      lastSavedRef.current = -1;
      setPlaying(false);
      setPreviewSeconds(null);
      setStatus({ kind: "loading" });
      setTime({ currentTime: at, duration: track.durationSeconds || 0, buffered: 0 });

      try {
        const [video, entitlement] = await Promise.all([
          client.fetchQuery({ queryKey: qk.video(track.id), queryFn: () => api.getVideo(track.id) }),
          client.fetchQuery({
            queryKey: qk.entitlement(track.id),
            queryFn: () => api.getEntitlement(user?.id ?? "usr_viewer", track.id),
          }),
        ]);
        if (stale()) return;
        if (!video) {
          setStatus({ kind: "blocked", message: BLOCK_MESSAGES.unavailable });
          return;
        }

        const preview =
          !entitlement.granted && entitlement.reason === "preview"
            ? (entitlement.previewSeconds ?? 120)
            : null;
        if (!entitlement.granted && preview === null) {
          const reason = entitlement.blockReason;
          setStatus({
            kind: "blocked",
            message: (reason && BLOCK_MESSAGES[reason]) ?? BLOCK_MESSAGES["entitlement-required"],
            unlock: !reason || reason === "entitlement-required",
          });
          return;
        }

        const source = await api.getMediaSource(video);
        if (stale()) return;
        if (!source) {
          setStatus({ kind: "blocked", message: "No audio file has been uploaded yet." });
          return;
        }

        // Long-form listening picks up where it stopped, as it does on the title's page.
        let from = at;
        if (!from && video.contentType === "podcast") {
          const progress = await api.getWatchProgress(video.id).catch(() => null);
          if (stale()) return;
          if (progress && !progress.completed && progress.positionSeconds > 30) from = progress.positionSeconds;
        }

        grantedRef.current = entitlement.granted;
        setPreviewSeconds(preview);
        cuedRef.current = true;
        audio.src = /^https?:/.test(source) ? source : assetPath(source);
        audio.currentTime = preview !== null && from >= preview ? 0 : from;
        setStatus(autoplay ? { kind: "ad" } : { kind: "ready" });
      } catch (error) {
        if (stale()) return;
        setStatus({
          kind: "blocked",
          message: error instanceof Error ? error.message : "Couldn't load this track.",
          retry: true,
        });
      }
    },
    [client, user?.id],
  );

  const goTo = React.useCallback(
    (nextIndex: number, tracks = stateRef.current.queue) => {
      const track = tracks[nextIndex];
      if (!track) return;
      setIndex(nextIndex);
      void load(track, { autoplay: true });
    },
    [load],
  );

  const play = React.useCallback<MusicContextValue["play"]>(
    (tracks, startId, options) => {
      if (tracks.length === 0) return;
      unshuffledRef.current = tracks;
      let order = tracks;
      let at = Math.max(0, startId ? tracks.findIndex((track) => track.id === startId) : 0);
      const shuffling = options?.shuffle ?? shuffle;
      if (shuffling) {
        const first = startId ? tracks[at] : tracks[Math.floor(Math.random() * tracks.length)];
        order = [first, ...shuffled(tracks.filter((track) => track.id !== first.id))];
        at = 0;
      }
      setShuffle(shuffling);
      setQueue(order);
      goTo(at, order);
    },
    [goTo, shuffle],
  );

  const addToQueue = React.useCallback(
    (track: Video) => {
      const { queue: tracks } = stateRef.current;
      if (tracks.some((item) => item.id === track.id)) return;
      unshuffledRef.current = [...unshuffledRef.current, track];
      setQueue([...tracks, track]);
      if (tracks.length === 0) {
        setIndex(0);
        void load(track, { autoplay: false });
      }
    },
    [load],
  );

  const close = React.useCallback(() => {
    loadRef.current++;
    cuedRef.current = false;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    unshuffledRef.current = [];
    setQueue([]);
    setIndex(0);
    setPlaying(false);
    setExpanded(false);
    setStatus({ kind: "idle" });
    window.sessionStorage.removeItem(STORAGE_KEY);
  }, []);

  const removeFromQueue = React.useCallback(
    (at: number) => {
      const { queue: tracks, index: here } = stateRef.current;
      const removed = tracks[at];
      if (!removed) return;
      const rest = tracks.filter((_, i) => i !== at);
      if (rest.length === 0) return close();
      unshuffledRef.current = unshuffledRef.current.filter((track) => track.id !== removed.id);
      setQueue(rest);
      if (at < here) setIndex(here - 1);
      else if (at === here) goTo(Math.min(here, rest.length - 1), rest);
    },
    [close, goTo],
  );

  const next = React.useCallback(() => {
    const { queue: tracks, index: here, repeat: mode } = stateRef.current;
    if (here + 1 < tracks.length) goTo(here + 1);
    else if (mode !== "off" && tracks.length > 0) goTo(0);
  }, [goTo]);

  const seek = React.useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !cuedRef.current) return;
    const { previewSeconds: limit, status: now } = stateRef.current;
    const end = limit ?? (Number.isFinite(audio.duration) ? audio.duration : seconds);
    const target = clamp(seconds, 0, end);
    audio.currentTime = target;
    if (now.kind === "limit" && target < end) setStatus({ kind: "ready" });
    setTime((value) => ({ ...value, currentTime: target }));
  }, []);

  const previous = React.useCallback(() => {
    const { queue: tracks, index: here, repeat: mode } = stateRef.current;
    const audio = audioRef.current;
    // The usual convention: the first press restarts, a second one goes back.
    if (audio && audio.currentTime > 3) return seek(0);
    if (here > 0) goTo(here - 1);
    else if (mode === "all" && tracks.length > 1) goTo(tracks.length - 1);
    else seek(0);
  }, [goTo, seek]);

  const toggle = React.useCallback(() => {
    const audio = audioRef.current;
    const { status: now, current: track } = stateRef.current;
    if (!audio || !track) return;
    if (now.kind === "ad" || now.kind === "loading") return;
    if (now.kind === "limit") {
      seek(0);
      void start();
      return;
    }
    if (now.kind === "blocked") {
      void load(track, { autoplay: true });
      return;
    }
    if (audio.paused) void start();
    else audio.pause();
  }, [load, seek, start]);

  const toggleShuffle = React.useCallback(() => {
    const { queue: tracks, index: here, current: track } = stateRef.current;
    setShuffle((on) => !on);
    if (!track) return;
    if (!shuffle) {
      // Only what's still to come moves; what has played stays behind the current track.
      setQueue([...tracks.slice(0, here + 1), ...shuffled(tracks.slice(here + 1))]);
    } else {
      const order = unshuffledRef.current;
      setQueue(order);
      setIndex(Math.max(0, order.findIndex((item) => item.id === track.id)));
    }
  }, [shuffle]);

  const setVolume = React.useCallback((value: number) => {
    const level = clamp(value, 0, 1);
    setVolumeState(level);
    setMuted(level === 0);
  }, []);

  React.useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
  }, [volume, muted]);

  /* ---------------------------- Audio element ---------------------------- */

  const onTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio || !cuedRef.current) return;
    const at = audio.currentTime;
    const { previewSeconds: limit, current: track } = stateRef.current;
    setTime({
      currentTime: at,
      duration: Number.isFinite(audio.duration) ? audio.duration : (track?.durationSeconds ?? 0),
      buffered: audio.buffered.length ? audio.buffered.end(audio.buffered.length - 1) : 0,
    });
    if (limit !== null && at >= limit) {
      audio.pause();
      setStatus({ kind: "limit", seconds: limit });
      return;
    }
    const whole = Math.floor(at);
    if (grantedRef.current && track && !audio.paused && whole % 5 === 0 && whole !== lastSavedRef.current) {
      lastSavedRef.current = whole;
      saveProgress({ videoId: track.id, position: at, duration: audio.duration || track.durationSeconds });
    }
  };

  // Stable: AdPreroll asks for an ad again whenever this changes.
  const onAdDone = React.useCallback(() => {
    setStatus({ kind: "ready" });
    void start();
  }, [start]);

  const onEnded = () => {
    if (!cuedRef.current || !audioRef.current?.ended) return;
    const { queue: tracks, index: here, repeat: mode } = stateRef.current;
    if (mode === "one" || (mode === "all" && tracks.length === 1)) {
      seek(0);
      void start();
      return;
    }
    if (here + 1 < tracks.length || mode === "all") next();
  };

  const onError = () => {
    if (!cuedRef.current) return;
    setPlaying(false);
    setStatus({
      kind: "blocked",
      message: "This track's audio file couldn't be played.",
      retry: true,
    });
  };

  // ...and the other way round: starting a film or a trailer pauses the music. `play`
  // doesn't bubble, hence the capture listener.
  React.useEffect(() => {
    const onOtherPlay = (event: Event) => {
      const audio = audioRef.current;
      const target = event.target;
      if (!audio || !(target instanceof HTMLMediaElement) || target === audio || target.muted) return;
      if (!audio.paused) audio.pause();
    };
    document.addEventListener("play", onOtherPlay, true);
    return () => document.removeEventListener("play", onOtherPlay, true);
  }, []);

  /* ------------------------- Surviving a page reload ---------------------- */

  const restoredRef = React.useRef(false);
  React.useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null") as {
        queue: Video[];
        order: Video[];
        index: number;
        at: number;
        volume: number;
        shuffle: boolean;
        repeat: RepeatMode;
      } | null;
      if (!saved?.queue?.length) return;
      unshuffledRef.current = saved.order;
      setQueue(saved.queue);
      setIndex(saved.index);
      setVolume(saved.volume);
      setShuffle(saved.shuffle);
      setRepeat(saved.repeat);
      // Cued, not playing: a page that starts making noise by itself is worse than a tap.
      void load(saved.queue[saved.index], { autoplay: false, at: saved.at });
    } catch {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  }, [load, setVolume]);

  const savedSecond = Math.floor(time.currentTime / 5);
  React.useEffect(() => {
    if (queue.length === 0) return;
    try {
      window.sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          queue,
          order: unshuffledRef.current,
          index,
          at: audioRef.current?.currentTime ?? 0,
          volume,
          shuffle,
          repeat,
        }),
      );
    } catch {
      /* Storage full or blocked: the player still works, it just won't survive a reload. */
    }
  }, [queue, index, volume, shuffle, repeat, savedSecond]);

  // Signing out, or switching account, ends the session's listening with it.
  const accountRef = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (accountRef.current && accountRef.current !== user?.id) close();
    accountRef.current = user?.id;
  }, [user?.id, close]);

  /* ------------------ Lock screen, headset and media keys ----------------- */

  React.useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    if (!current) {
      navigator.mediaSession.metadata = null;
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: current.title,
      artist: artistName(current),
      artwork: current.thumbnailUrl
        ? [{ src: new URL(assetPath(current.thumbnailUrl), window.location.href).href }]
        : [],
    });
    const handlers: Array<[MediaSessionAction, () => void]> = [
      ["play", toggle],
      ["pause", toggle],
      ["nexttrack", next],
      ["previoustrack", previous],
    ];
    for (const [action, handler] of handlers) navigator.mediaSession.setActionHandler(action, handler);
    return () => {
      for (const [action] of handlers) navigator.mediaSession.setActionHandler(action, null);
    };
  }, [current, toggle, next, previous]);

  // Nothing sits under the dock: globals.css pads the page by this.
  const docked = queue.length > 0 && !pathname.startsWith("/embed");
  React.useEffect(() => {
    document.documentElement.toggleAttribute("data-music", docked);
  }, [docked]);
  React.useEffect(() => setExpanded(false), [pathname]);

  const value = React.useMemo<MusicContextValue>(
    () => ({
      queue,
      index,
      current,
      playing,
      status,
      shuffle,
      repeat,
      volume,
      muted,
      previewSeconds,
      docked,
      expanded,
      setExpanded,
      play,
      addToQueue,
      removeFromQueue,
      jumpTo: (at) => goTo(at),
      toggle,
      next,
      previous,
      seek,
      setVolume,
      toggleMute: () => setMuted((on) => !on),
      toggleShuffle,
      cycleRepeat: () => setRepeat((mode) => (mode === "off" ? "all" : mode === "all" ? "one" : "off")),
      retry: () => current && void load(current, { autoplay: true }),
      close,
    }),
    [
      queue, index, current, playing, status, shuffle, repeat, volume, muted, previewSeconds, docked, expanded,
      play, addToQueue, removeFromQueue, goTo, toggle, next, previous, seek, setVolume, toggleShuffle, load, close,
    ],
  );

  return (
    <MusicContext.Provider value={value}>
      <MusicTimeContext.Provider value={time}>
        {children}
        <audio
          ref={audioRef}
          preload="metadata"
          onPlay={() => cuedRef.current && setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={onTimeUpdate}
          onLoadedMetadata={onTimeUpdate}
          onEnded={onEnded}
          onError={onError}
        />
        {status.kind === "ad" && current ? (
          <div
            data-surface="cinema"
            className="fixed bottom-[calc(var(--nx-dock-h)+1rem)] right-4 z-[75] w-[min(24rem,calc(100vw-2rem))] empty:hidden"
          >
            <div className="relative aspect-video overflow-hidden rounded-lg shadow-lg [&:empty]:hidden">
              <AdPreroll
                key={loadRef.current}
                videoId={current.id}
                onDone={onAdDone}
              />
            </div>
          </div>
        ) : null}
      </MusicTimeContext.Provider>
    </MusicContext.Provider>
  );
}

export function artistName(video: Video): string {
  return (
    channelById(video.channelId)?.name ??
    (video as { channelName?: string }).channelName ??
    "MYHitch Nexus"
  );
}

"use client";

import { ageRatingLabel } from "@/lib/age-rating";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  IconAlertTriangle,
  IconClock,
  IconLoader2,
  IconLock,
  IconPlayerPlayFilled,
  IconRotateClockwise,
  IconShoppingBag,
  IconWorldOff,
} from "@tabler/icons-react";
import * as React from "react";
import { Poster, artFor } from "@/components/video/poster";
import { Badge, LiveBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { qk, useSaveWatchProgress, useCurrentUser } from "@/lib/mock-api/hooks";
import type { Entitlement, SubtitleTrack, Video } from "@/lib/mock-api/types";
import { useSubtitleConfig } from "@/lib/subtitle-config-client";
import { cueAt, parseSubtitles } from "@/lib/subtitles";
import { usePlaybackPreference } from "@/lib/playback-preferences";
import { cn, formatCurrency, formatDuration } from "@/lib/utils";
import { markWarningSeen, viewerWarning, warningSeen, type ViewerWarning } from "@/lib/viewer-warnings";
import { AdOverlay } from "./ad-overlay";
import { AdPreroll } from "./ad-preroll";
import { PlayerControls } from "./player-controls";
import { usePlayback } from "./use-playback";

export interface VideoPlayerProps {
  video: Video;
  entitlement: Entitlement;
  resumeAt?: number;
  onRequestPurchase?: () => void;
  onCommerceClick?: (linkId: string) => void;
  /** Live pages hide the scrubber affordances that imply seeking a VOD. */
  live?: boolean;
  offlineMediaUrl?: string | null;
  /** The link an uploaded title plays from, once it has been asked for. */
  media?: { url: string | null; pending: boolean; failed: boolean; renew: () => void };
  /** Start straight away, for someone the previous episode brought here. */
  autoStart?: boolean;
  onNextEpisode?: (id: string) => void;
  className?: string;
}

/** How long the next episode waits before it starts by itself. */
const NEXT_EPISODE_SECONDS = 8;

export function VideoPlayer({
  video,
  entitlement,
  resumeAt = 0,
  onRequestPurchase,
  onCommerceClick,
  live,
  offlineMediaUrl,
  media,
  autoStart,
  onNextEpisode,
  className,
}: VideoPlayerProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const { data: user } = useCurrentUser();
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const saveProgress = useSaveWatchProgress();

  const [started, setStarted] = React.useState(false);
  // MA15+, R18+ and sensitive labels: a warning before the first play, once per title per tab.
  const warning = viewerWarning(video.rights.ageRating, video.rights.contentLabels);
  const [warningCleared, setWarningCleared] = React.useState(false);
  React.useEffect(() => setWarningCleared(warningSeen(video.id)), [video.id]);
  const warningPending = Boolean(warning) && !warningCleared && entitlement.reason !== "owner";
  // A free preview of a paid title asked for while its warning is still pending.
  const [previewWanted, setPreviewWanted] = React.useState(false);
  const [showResume, setShowResume] = React.useState(resumeAt > 30);
  // Real pre-roll gate (P6) — fires at most once per mount, on the very first play
  // action, regardless of which of the three "start playback" affordances triggered it.
  const [adGate, setAdGate] = React.useState(false);
  const adShownRef = React.useRef(false);
  const [midRollGate, setMidRollGate] = React.useState(false);
  const midRollShownRef = React.useRef(false);
  const [postRollGate, setPostRollGate] = React.useState(false);
  const postRollShownRef = React.useRef(false);
  const [limitReached, setLimitReached] = React.useState(false);
  const [autoplayNext] = usePlaybackPreference("autoplayNext");
  const [dataSaver] = usePlaybackPreference("dataSaver");
  const [nextIn, setNextIn] = React.useState<number | null>(null);
  const nextOfferedRef = React.useRef(false);
  const autoStartedRef = React.useRef(false);
  const [fullscreen, setFullscreen] = React.useState(false);
  const [pip, setPip] = React.useState(false);
  const [castNotice, setCastNotice] = React.useState(false);
  const [controlsVisible, setControlsVisible] = React.useState(true);

  const [quality, setQuality] = React.useState("auto");
  const [subtitle, setSubtitle] = React.useState(
    video.subtitles[0]?.id ?? "off",
  );
  // Real subtitle files, plus languages Google translated during this visit.
  const { toast } = useToast();
  const subtitleConfig = useSubtitleConfig();
  const [addedTracks, setAddedTracks] = React.useState<SubtitleTrack[]>([]);
  const [translating, setTranslating] = React.useState<string | null>(null);
  const tracks = React.useMemo(() => [...video.subtitles, ...addedTracks], [video.subtitles, addedTracks]);
  const fileTrackId = tracks.find((track) => track.id === subtitle && track.hasFile)?.id ?? null;
  const { data: cues } = useQuery({
    queryKey: ["subtitle-cues", video.id, fileTrackId],
    enabled: Boolean(fileTrackId),
    staleTime: Infinity,
    queryFn: async () => {
      const res = await fetch(`/api/videos/${video.id}/subtitles/${fileTrackId}/`);
      return res.ok ? parseSubtitles(await res.text()) : [];
    },
  });
  const translateOptions =
    subtitleConfig?.translate && tracks.some((track) => track.hasFile)
      ? subtitleConfig.languages.filter((language) => !tracks.some((track) => track.hasFile && track.languageCode === language.code))
      : [];
  const translateTo = async (code: string) => {
    if (!user) {
      toast({ title: "Sign in to translate subtitles", tone: "info" });
      return;
    }
    setTranslating(code);
    try {
      const res = await fetch(`/api/videos/${video.id}/subtitles/translate/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: code }),
      });
      const data = (await res.json().catch(() => ({}))) as { track?: SubtitleTrack; error?: string };
      if (!res.ok || !data.track) throw new Error(data.error ?? "The translation didn't work. Try again in a minute.");
      const track = data.track;
      setAddedTracks((current) => (current.some((item) => item.id === track.id) ? current : [...current, track]));
      setSubtitle(track.id);
    } catch (err) {
      toast({ title: "Couldn't translate the subtitles", description: err instanceof Error ? err.message : undefined, tone: "info" });
    } finally {
      setTranslating(null);
    }
  };
  const [audioTrack, setAudioTrack] = React.useState(
    video.audioTracks[0]?.id ?? "",
  );

  const previewLimit =
    !entitlement.granted && entitlement.reason === "preview" && !video.uploaded
      ? (entitlement.previewSeconds ?? 120)
      : undefined;

  const source = offlineMediaUrl || media?.url || video.sampleSrc || undefined;

  const [state, controls] = usePlayback({
    videoRef,
    hasFile: Boolean(source),
    filePending: media?.pending,
    uploaded: Boolean(media?.url) && !offlineMediaUrl,
    duration: video.durationSeconds,
    startAt: showResume ? 0 : resumeAt,
    limitSeconds: previewLimit,
    onLimitReached: () => setLimitReached(true),
    onTimeUpdate: (seconds) => {
      if (entitlement.granted) {
        saveProgress.mutate({
          videoId: video.id,
          position: seconds,
          duration: video.durationSeconds,
        });
      }
    },
  });

  /** Gates the very first play with a real pre-roll ad check. AdPreroll itself decides
   * (server-side, via GET /api/ads/serve) whether this content/viewer/placement actually
   * has an eligible ad — most of the time it resolves immediately with nothing to show. */
  const beginPlayback = () => {
    if (!adShownRef.current && !offlineMediaUrl) {
      adShownRef.current = true;
      setAdGate(true);
      return;
    }
    controls.play();
  };

  // Mid-roll ad delivery (FR-6.8.2): triggers at half-way mark for videos >= 60s
  React.useEffect(() => {
    if (
      !midRollShownRef.current &&
      !offlineMediaUrl &&
      started &&
      state.playing &&
      video.durationSeconds >= 60 &&
      state.currentTime >= state.duration / 2
    ) {
      midRollShownRef.current = true;
      controls.pause();
      setMidRollGate(true);
    }
  }, [started, state.playing, state.currentTime, state.duration, video.durationSeconds, controls, offlineMediaUrl]);

  // Post-roll ad delivery (FR-6.8.2): triggers when video reaches completion for videos >= 30s
  React.useEffect(() => {
    if (
      !postRollShownRef.current &&
      !offlineMediaUrl &&
      started &&
      video.durationSeconds >= 30 &&
      state.duration > 0 &&
      state.currentTime >= state.duration - 0.25
    ) {
      postRollShownRef.current = true;
      setPostRollGate(true);
    }
  }, [started, state.currentTime, state.duration, video.durationSeconds, offlineMediaUrl]);

  const cannotPlay = state.failed || Boolean(media?.failed && !source);
  const next = onNextEpisode ? video.nextEpisode : null;
  const finished =
    started &&
    !state.playing &&
    !limitReached &&
    !postRollGate &&
    state.duration > 0 &&
    state.currentTime >= state.duration - 0.5;

  // Waits a moment before offering, so an advert after the video gets to open first.
  React.useEffect(() => {
    if (!finished || !next || !autoplayNext || nextOfferedRef.current) return;
    const timer = window.setTimeout(() => {
      nextOfferedRef.current = true;
      setNextIn(NEXT_EPISODE_SECONDS);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [finished, next, autoplayNext]);

  React.useEffect(() => {
    if (nextIn === null || !next) return;
    if (nextIn <= 0) {
      onNextEpisode?.(next.id);
      return;
    }
    const timer = window.setTimeout(() => setNextIn((seconds) => (seconds === null ? null : seconds - 1)), 1_000);
    return () => window.clearTimeout(timer);
  }, [nextIn, next, onNextEpisode]);

  React.useEffect(() => {
    if (!autoStart || autoStartedRef.current || warningPending || (!entitlement.granted && previewLimit === undefined)) return;
    autoStartedRef.current = true;
    setShowResume(false);
    setStarted(true);
    beginPlayback();
    // Once, when the page arrives from the previous episode (after any warning).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, entitlement.granted, warningPending]);

  /* --------------------------- Fullscreen / PiP -------------------------- */

  React.useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      containerRef.current?.requestFullscreen().catch(() => {
        // Some browsers refuse without a real media element; reflect it anyway
        // so the control still reads as toggled in the demo.
        setFullscreen((current) => !current);
      });
    }
  };

  const togglePip = () => {
    const element = videoRef.current;
    if (!element || state.simulated || !document.pictureInPictureEnabled) {
      setPip((current) => !current);
      return;
    }
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else element.requestPictureInPicture().catch(() => {});
  };

  const handleCast = () => {
    setCastNotice(true);
    window.setTimeout(() => setCastNotice(false), 2_600);
  };

  /* ------------------------------ Keyboard ------------------------------- */

  React.useEffect(() => {
    if (!started) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      // Also skips BUTTON/A/[contenteditable] — this listener is global (`window`), so
      // without this, focusing any button elsewhere on the page (e.g. "Add to
      // watchlist") and pressing Space to activate it — completely standard keyboard
      // behaviour for any button — got hijacked into toggling play/pause instead, and
      // the button never activated. Found via a manual keyboard walkthrough, not a
      // report.
      if (
        ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target.tagName) ||
        target.isContentEditable
      )
        return;
      switch (event.key) {
        case " ":
        case "k":
          event.preventDefault();
          controls.toggle();
          break;
        case "ArrowRight":
          controls.skip(5);
          break;
        case "ArrowLeft":
          controls.skip(-5);
          break;
        case "j":
          controls.skip(-10);
          break;
        case "l":
          controls.skip(10);
          break;
        case "m":
          controls.toggleMute();
          break;
        case "f":
          toggleFullscreen();
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [started, controls]);

  /* ------------------------- Auto-hide the chrome ------------------------ */

  const hideTimer = React.useRef<number | null>(null);
  const bumpControls = React.useCallback(() => {
    setControlsVisible(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (state.playing) setControlsVisible(false);
    }, 2_800);
  }, [state.playing]);

  React.useEffect(() => {
    bumpControls();
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [bumpControls]);

  /* ------------------------------- Blocked ------------------------------- */

  // Waiting for a conversion and with no file to play in the meantime. Checked before
  // entitlement/paywall states since there is genuinely nothing to play regardless of
  // what the viewer is entitled to.
  if (video.processingStatus === "awaiting_transcode" && !video.uploaded) {
    return (
      <BlockedSurface
        video={video}
        className={className}
        icon={<IconClock />}
        title="Still processing"
        description="This video was uploaded successfully, but playback isn't available yet. Check back once it's finished processing."
      />
    );
  }

  if (entitlement.blockReason === "geo-restricted") {
    return (
      <BlockedSurface
        video={video}
        className={className}
        icon={<IconWorldOff />}
        title="Not available in your region"
        description={
          <>
            The rights holder has not licensed this title for{" "}
            <strong className="text-fg">{entitlement.requestCountry}</strong>.
            {video.rights.permittedCountries.length > 0 ? (
              <>
                {" "}
                It is currently available in{" "}
                {video.rights.permittedCountries.slice(0, 6).join(", ")}
                {video.rights.permittedCountries.length > 6 ? " and others" : ""}.
              </>
            ) : null}
          </>
        }
        action={
          <Button variant="secondary" href="/explore">
            Browse what is available here
          </Button>
        }
      />
    );
  }

  if (entitlement.blockReason === "unavailable") {
    return (
      <BlockedSurface
        video={video}
        className={className}
        icon={<IconAlertTriangle />}
        title="This video is unavailable"
        description="It has been restricted or removed while under review. Anyone who purchased it keeps access to their receipt in Purchases."
        action={
          <Button variant="secondary" href="/explore">
            Back to browsing
          </Button>
        }
      />
    );
  }

  if (entitlement.blockReason === "age-gate") {
    return (
      <BlockedSurface
        video={video}
        className={className}
        icon={<IconLock />}
        title="Age-restricted content"
        description={
          <>
            This title is rated <strong className="text-fg">{ageRatingLabel(video.rights.ageRating)}</strong>,
            which exceeds the maximum age rating permitted for this viewer profile.
          </>
        }
        action={
          <Button variant="secondary" href="/account/profile">
            Switch or manage profiles
          </Button>
        }
      />
    );
  }

  if (entitlement.blockReason === "adults-only") {
    return (
      <AdultsOnlySurface
        video={video}
        warning={warning}
        signedIn={Boolean(user)}
        className={className}
        onConfirmed={() => setWarningCleared(true)}
      />
    );
  }

  // The warning comes when they are about to watch: before the player, or before a
  // paid title's free preview (the paywall itself comes first).
  if (warning && warningPending && !started && (entitlement.granted || previewWanted || offlineMediaUrl)) {
    return (
      <WarningSurface
        video={video}
        warning={warning}
        className={className}
        onContinue={() => {
          markWarningSeen(video.id);
          setWarningCleared(true);
          if (previewWanted) {
            setStarted(true);
            setShowResume(false);
            beginPlayback();
          }
        }}
      />
    );
  }

  // Paid content, never started: show the paywall in place of the player.
  if (!entitlement.granted && !started && !offlineMediaUrl) {
    return (
      <PaywallSurface
        video={video}
        entitlement={entitlement}
        className={className}
        onPreview={() => {
          if (warningPending) {
            setPreviewWanted(true);
            return;
          }
          setStarted(true);
          setShowResume(false);
          beginPlayback();
        }}
        onPurchase={onRequestPurchase}
      />
    );
  }

  const activeQuality =
    quality === "auto"
      ? (video.qualities.find((level) => level.height === 1080) ?? video.qualities[0])
      : video.qualities.find((level) => level.id === quality);

  const activeSubtitle = tracks.find((track) => track.id === subtitle);
  // A real file shows its own line at this moment; a track without one (the earlier demo
  // tracks) keeps the sample lines while a simulated title plays.
  const captionText =
    subtitle === "off" || !activeSubtitle
      ? null
      : activeSubtitle.hasFile
        ? (cueAt(cues ?? [], state.currentTime)?.text ?? null)
        : state.simulated && state.playing
          ? sampleCaption(state.currentTime, activeSubtitle.language)
          : null;
  const activeCommerce = video.pricing.affiliateLinks?.find(
    (link) =>
      link.timestampSeconds != null &&
      state.currentTime >= link.timestampSeconds &&
      state.currentTime < link.timestampSeconds + 25,
  );

  return (
    <div
      ref={containerRef}
      data-surface="cinema"
      onMouseMove={bumpControls}
      onTouchStart={bumpControls}
      className={cn(
        "group/player relative aspect-video w-full overflow-hidden bg-black",
        fullscreen ? "rounded-none" : "rounded-lg",
        !controlsVisible && state.playing && "cursor-none",
        className,
      )}
    >
      {/* Poster stands in whenever no real media is decoded. */}
      <Poster
        src={artFor(video, "wide")}
        alt={video.title}
        gradient={video.posterGradient}
        seed={video.id}
        ratio="none"
        className="absolute inset-0 size-full"
      />

      {adGate ? (
        <AdPreroll
          videoId={video.id}
          placement="pre-roll"
          onDone={() => {
            setAdGate(false);
            controls.play();
          }}
        />
      ) : null}

      {midRollGate ? (
        <AdPreroll
          videoId={video.id}
          placement="mid-roll"
          onDone={() => {
            setMidRollGate(false);
            controls.play();
          }}
        />
      ) : null}

      {postRollGate ? (
        <AdPreroll
          videoId={video.id}
          placement="post-roll"
          onDone={() => {
            setPostRollGate(false);
          }}
        />
      ) : null}

      <AdOverlay
        videoId={video.id}
        currentTime={state.currentTime}
        playing={state.playing}
      />

      <video
        ref={videoRef}
        className={cn(
          "absolute inset-0 size-full object-contain",
          // The artwork stays up until there is something to watch: the first frame of most
          // videos is black.
          state.simulated || (!started && !state.playing && state.currentTime === 0) ? "opacity-0" : "bg-black",
        )}
        playsInline
        preload={dataSaver ? "none" : "metadata"}
        src={source}
        onClick={controls.toggle}
      />

      {/* Click-to-toggle layer above the poster, below the chrome. */}
      <button
        type="button"
        aria-label={state.playing ? "Pause" : "Play"}
        onClick={controls.toggle}
        onDoubleClick={toggleFullscreen}
        className="absolute inset-0 size-full cursor-pointer"
      />

      {/* Forensic-watermark demonstration. Visual only — see §12. */}
      {video.watermarkEnabled ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-start justify-end p-4"
        >
          <span className="rounded bg-black/25 px-2 py-1 font-mono text-2xs tracking-widest text-white/35">{user ? user.handle : `GUEST-${video.id.slice(-6).toUpperCase()}`}</span>
        </div>
      ) : null}

      {offlineMediaUrl ? (
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
          <Badge tone="accent" size="sm" className="bg-black/60 backdrop-blur-sm">
            Offline playback
          </Badge>
        </div>
      ) : live ? (
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
          <LiveBadge />
        </div>
      ) : null}

      {state.simulated ? (
        <div className="pointer-events-none absolute right-3 top-3">
          <Badge tone="outline" size="sm" className="bg-black/55 backdrop-blur-sm">
            Demo title, no video file
          </Badge>
        </div>
      ) : null}

      {state.playing && !state.simulated && (state.buffering || media?.pending) ? (
        <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <IconLoader2 className="size-12 animate-spin text-white/90" />
          <span className="sr-only">Loading</span>
        </div>
      ) : null}

      {/* Subtitle rendering */}
      {captionText ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center px-8">
          <p
            lang={activeSubtitle?.languageCode}
            className="max-w-2xl whitespace-pre-line rounded bg-black/70 px-3 py-1.5 text-center text-sm leading-snug text-white sm:text-base"
          >
            {captionText}
          </p>
        </div>
      ) : null}

      {/* Resume prompt */}
      {showResume ? (
        <div className="absolute inset-x-0 bottom-20 flex justify-center px-4">
          <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-lg border border-white/15 bg-black/80 px-4 py-3 backdrop-blur-sm">
            <IconRotateClockwise className="size-4 text-accent" />
            <p className="text-sm text-white">
              Resume from{" "}
              <span className="font-semibold nx-tnum">{formatDuration(resumeAt)}</span>?
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  controls.seek(resumeAt);
                  setShowResume(false);
                  setStarted(true);
                  beginPlayback();
                }}
              >
                Resume
              </Button>
              <Button
                size="sm"
                variant="overlay"
                onClick={() => {
                  controls.seek(0);
                  setShowResume(false);
                }}
              >
                Start over
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Commerce card — "Shop this video" */}
      {activeCommerce ? (
        <div className="absolute bottom-24 left-3 max-w-[17rem] animate-slide-up">
          <button
            type="button"
            onClick={() => onCommerceClick?.(activeCommerce.id)}
            className="flex w-full items-center gap-3 rounded-lg border border-white/15 bg-black/80 p-2.5 text-left backdrop-blur-sm transition-colors hover:bg-black/90"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded bg-accent text-accent-fg">
              <IconShoppingBag className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-2xs text-white/55">
                {activeCommerce.label}
              </span>
              <span className="block truncate text-sm font-medium text-white">
                {activeCommerce.productName}
              </span>
              <span className="block text-xs text-white/70 nx-tnum">
                {formatCurrency(
                  activeCommerce.price.amount,
                  activeCommerce.price.currency,
                )}
              </span>
            </span>
          </button>
        </div>
      ) : null}

      {castNotice ? (
        <div className="absolute inset-x-0 top-3 flex justify-center">
          <Badge tone="outline" className="bg-black/80 backdrop-blur-sm">
            Casting to a TV isn&rsquo;t available yet
          </Badge>
        </div>
      ) : null}

      {/* Preview limit reached */}
      {limitReached ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black/85 px-6 text-center backdrop-blur-sm">
          <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
            <IconLock className="size-6" />
          </span>
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              That is the end of the preview
            </h2>
            <p className="mt-1 max-w-md text-sm text-white/70">
              You watched {formatDuration(previewLimit ?? 120)} of{" "}
              {formatDuration(video.durationSeconds)}. Unlock the full title to keep
              watching.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={onRequestPurchase}>
              Unlock full video
            </Button>
            <Button
              variant="overlay"
              onClick={() => {
                setLimitReached(false);
                controls.seek(0);
              }}
            >
              Replay preview
            </Button>
          </div>
        </div>
      ) : null}

      {/* Big centre play button before first interaction */}
      {!state.playing && !limitReached && !showResume && !adGate && !midRollGate && !postRollGate && nextIn === null && !cannotPlay ? (
        <button
          type="button"
          onClick={() => {
            setStarted(true);
            beginPlayback();
          }}
          aria-label="Play"
          className="absolute inset-0 flex items-center justify-center"
        >
          <span className="flex size-16 items-center justify-center rounded-full bg-accent text-accent-fg shadow-lg transition-transform hover:scale-105 sm:size-20">
            <IconPlayerPlayFilled className="size-7 translate-x-0.5 sm:size-9" />
          </span>
        </button>
      ) : null}

      {cannotPlay ? (
        <div role="alert" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center backdrop-blur-sm">
          <IconAlertTriangle className="size-8 text-warning" />
          <p className="font-display text-lg font-semibold text-white">This video won&rsquo;t play</p>
          <p className="max-w-sm text-sm text-white/70">
            Check your connection and try again. If it still won&rsquo;t start, this browser
            can&rsquo;t play the kind of file it was uploaded as.
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              media?.renew();
              videoRef.current?.load();
            }}
          >
            <IconRotateClockwise />
            Try again
          </Button>
        </div>
      ) : null}

      {nextIn !== null && next ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center backdrop-blur-sm">
          <p className="text-sm text-white/70" aria-live="polite">
            Next episode in {nextIn} {nextIn === 1 ? "second" : "seconds"}
          </p>
          <p className="max-w-md font-display text-lg font-semibold text-white sm:text-xl">{next.title}</p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <Button variant="primary" size="sm" onClick={() => onNextEpisode?.(next.id)}>
              <IconPlayerPlayFilled />
              Play now
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setNextIn(null)}>
              Not now
            </Button>
          </div>
        </div>
      ) : null}

      {/* Chrome */}
      <div
        className={cn(
          // Only the controls themselves take taps: the fade behind them reaches over
          // the big play button on a phone and would swallow presses meant for it.
          "pointer-events-none absolute inset-x-0 bottom-0 transition-opacity duration-200",
          controlsVisible || !state.playing
            ? "opacity-100 [&>*>*]:pointer-events-auto"
            : "opacity-0",
        )}
      >
        {previewLimit != null ? (
          <div className="mx-3 mb-1 flex w-fit items-center gap-2 rounded bg-black/70 px-2.5 py-1 backdrop-blur-sm">
            <IconLock className="size-3 text-warning" />
            <span className="text-2xs text-white/85">
              Preview — {formatDuration(previewLimit)} of{" "}
              {formatDuration(video.durationSeconds)}
            </span>
          </div>
        ) : null}
        <PlayerControls
          state={state}
          controls={controls}
          qualities={video.qualities}
          // Tracks with a real file always; tracks listed without one only on simulated titles.
          subtitles={tracks.filter((track) => track.hasFile || state.simulated)}
          translateOptions={translateOptions}
          translating={translating}
          onTranslate={translateTo}
          audioTracks={video.audioTracks}
          quality={quality === "auto" ? "auto" : (activeQuality?.id ?? "auto")}
          onQualityChange={setQuality}
          subtitle={subtitle}
          onSubtitleChange={setSubtitle}
          audioTrack={audioTrack}
          onAudioTrackChange={setAudioTrack}
          fullscreen={fullscreen}
          onToggleFullscreen={toggleFullscreen}
          pip={pip}
          onTogglePip={togglePip}
          onCast={handleCast}
          limitSeconds={previewLimit}
        />
      </div>

      {pip ? (
        <div className="pointer-events-none absolute bottom-24 right-3 w-40 overflow-hidden rounded border border-white/20 shadow-lg">
          <Poster src={artFor(video, "wide")} alt={video.title} gradient={video.posterGradient} seed={`${video.id}-pip`} ratio="video" />
          <span className="absolute inset-x-0 bottom-0 bg-black/70 px-2 py-1 text-2xs text-white/80">
            Picture in picture (UI only)
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* --------------------------- Blocked surfaces ---------------------------- */

// Exported for audio-player.tsx — the processing/geo-restriction/unavailable states and
// the paywall are entitlement/rights-shaped, not video-shaped, so AudioPlayer reuses
// these directly rather than duplicating them.
export function BlockedSurface({
  video,
  icon,
  title,
  description,
  action,
  className,
}: {
  video: Video;
  icon: React.ReactNode;
  title: string;
  description: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-surface="cinema"
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-lg bg-black",
        className,
      )}
    >
      <Poster
        src={artFor(video, "wide")}
        alt={video.title}
        gradient={video.posterGradient}
        seed={video.id}
        contentType={video.contentType}
        hero
        ratio="none"
        className="absolute inset-0 size-full opacity-60"
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/60 px-6 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-white/10 text-white [&_svg]:size-6">
          {icon}
        </span>
        <div>
          {/* A heading, not a styled paragraph: this surface replaces the
              player entirely, so it needs to be reachable by screen-reader
              heading navigation. */}
          <h2 className="font-display text-xl font-bold text-fg sm:text-3xl">{title}</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-fg-muted">
            {description}
          </p>
        </div>
        {action}
      </div>
    </div>
  );
}

function WarningText({ warning }: { warning: ViewerWarning }) {
  return (
    <>
      {warning.restriction ? <span className="block">{warning.restriction}</span> : null}
      {warning.advice.length ? (
        <span className="mt-1.5 block">
          Contains: <strong className="text-fg">{warning.advice.join(", ")}</strong>.
        </span>
      ) : null}
    </>
  );
}

/** Shown before a title with a warning starts: continue, or go back. */
export function WarningSurface({
  video,
  warning,
  onContinue,
  className,
}: {
  video: Video;
  warning: ViewerWarning;
  onContinue: () => void;
  className?: string;
}) {
  return (
    <BlockedSurface
      video={video}
      className={className}
      icon={<span className="text-xs font-bold">{warning.label}</span>}
      title={warning.title}
      description={
        <>
          This title is rated <strong className="text-fg">{warning.label}</strong>. <WarningText warning={warning} />
        </>
      }
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={onContinue}>Continue to watch</Button>
          <Button variant="secondary" href="/explore">
            Go back
          </Button>
        </div>
      }
    />
  );
}

/** R18+ before the viewer has confirmed they are 18 or over: sign in, then confirm once. */
export function AdultsOnlySurface({
  video,
  warning,
  signedIn,
  className,
  onConfirmed,
}: {
  video: Video;
  warning: ViewerWarning | null;
  signedIn: boolean;
  className?: string;
  /** They have just read the warning, so the player doesn't show it again. */
  onConfirmed?: () => void;
}) {
  const queryClient = useQueryClient();
  const [checked, setChecked] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account/adult-confirmation/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Something went wrong. Try again in a minute.");
      }
      // They have just read the warning, so it isn't shown again in this tab.
      markWarningSeen(video.id);
      onConfirmed?.();
      await queryClient.invalidateQueries({ queryKey: qk.entitlement(video.id) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again in a minute.");
      setBusy(false);
    }
  };

  return (
    <BlockedSurface
      video={video}
      className={className}
      icon={<span className="text-xs font-bold">R18+</span>}
      title="Adults only"
      description={
        <>
          This title is rated <strong className="text-fg">R18+</strong>.{" "}
          {warning ? <WarningText warning={warning} /> : "Restricted to people 18 and over."}
          <span className="mt-1.5 block">
            {signedIn
              ? "Confirm your age to watch. You only need to do this once."
              : "Sign in to confirm your age before watching."}
          </span>
        </>
      }
      action={
        signedIn ? (
          <div className="flex flex-col items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-fg">
              <input
                type="checkbox"
                checked={checked}
                onChange={(event) => setChecked(event.target.checked)}
                className="size-4 accent-[var(--accent)]"
              />
              I confirm I am 18 or over
            </label>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={confirm} disabled={!checked || busy}>
                {busy ? "Confirming" : "Confirm and watch"}
              </Button>
              <Button variant="secondary" href="/explore">
                Go back
              </Button>
            </div>
            {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          </div>
        ) : (
          <div className="flex flex-wrap justify-center gap-2">
            <Button href={`/auth/login/?next=/video/${video.id}/`}>Sign in</Button>
            <Button variant="secondary" href="/explore">
              Go back
            </Button>
          </div>
        )
      }
    />
  );
}

export function PaywallSurface({
  video,
  entitlement,
  onPreview,
  onPurchase,
  className,
}: {
  video: Video;
  entitlement: Entitlement;
  onPreview: () => void;
  onPurchase?: () => void;
  className?: string;
}) {
  // An upload is one whole file, so there is no shorter piece of it to hand out first.
  const previewSeconds = video.uploaded ? undefined : entitlement.previewSeconds;
  return (
    <div
      data-surface="cinema"
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-lg bg-black",
        className,
      )}
    >
      <Poster
        src={artFor(video, "wide")}
        alt={video.title}
        gradient={video.posterGradient}
        seed={video.id}
        contentType={video.contentType}
        hero
        ratio="none"
        className="absolute inset-0 size-full"
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgb(0_0_0/0.8),rgb(0_0_0/0.4))]" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-5 text-center sm:px-8">
        <span className="flex size-11 items-center justify-center rounded-full bg-accent text-accent-fg">
          <IconLock className="size-5" />
        </span>
        <div>
          <h2 className="font-display text-xl font-bold text-fg sm:text-3xl">
            Unlock to watch in full
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-white/80">
            {previewSeconds
              ? `A ${formatDuration(previewSeconds)} preview is available before you decide.`
              : "It plays as soon as you have a Premium or Family plan."}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button variant="primary" onClick={onPurchase}>
            Unlock with Premium or Family
          </Button>
        </div>

        {previewSeconds ? (
          <Button variant="ghost" size="sm" onClick={onPreview}>
            <IconPlayerPlayFilled />
            Watch the {formatDuration(previewSeconds)} preview
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Stand-in caption text so the caption selector visibly does something. Real
 * playback would render WebVTT cues from the selected track.
 */
function sampleCaption(time: number, language: string): string {
  const lines = [
    "[The tide comes in over the marsh]",
    "You said you'd never come back here.",
    "I said a lot of things.",
    "[gulls calling]",
    "The council sold the whole eastern shore. Nobody voted on it.",
    "They didn't have to.",
  ];
  const index = Math.floor(time / 6) % lines.length;
  return language.startsWith("English")
    ? lines[index]
    : `[${language}] ${lines[index]}`;
}

"use client";

import { ageRatingLabel } from "@/lib/age-rating";
import {
  IconAlertTriangle,
  IconCheck,
  IconCloudUpload,
  IconPlayerPause,
  IconPlayerPlay,
  IconRefresh,
  IconLock,
  IconSparkles,
  IconTable,
  IconX,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { PageBody, PageHeader } from "@/components/layout/workspace-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Checkbox,
  Field,
  Input,
  RadioCard,
  Select,
  Switch,
  Textarea,
} from "@/components/ui/field";
import { MultiSelect } from "@/components/ui/multi-select";
import { ProgressBar } from "@/components/ui/progress";
import { Stepper } from "@/components/ui/stepper";
import { useToast } from "@/components/ui/toast";
import { useUploadContext } from "@/components/upload/upload-provider";
import { SubtitleFileButton } from "@/components/studio/subtitle-files";
import { codeForLanguage } from "@/lib/subtitle-languages";
import { useSubscriptions } from "@/lib/mock-api/hooks";
import * as api from "@/lib/mock-api";
import { CONTENT_TYPE_LABELS } from "@/lib/mock-api/data/categories";
import {
  useBulkImport,
  useCategories,
  useCommitBulkImport,
  useCreateStudioUpload,
  useCurrentUser,
  useOwnedChannelId,
  useParseBulkImport,
  usePlaylists,
  usePublishDraft,
  useSeries,
  useSuggestedThumbnails,
  useThumbnailSuggestions,
  useUploadThumbnailFile,
} from "@/lib/mock-api/hooks";
import type {
  AgeRating,
  BulkImportRow,
  ContentStatus,
  ContentType,
  MediaKind,
  SubtitleTrack,
  UploadSession,
  VideoDraft,
} from "@/lib/mock-api/types";
import { cn, formatBytes } from "@/lib/utils";
import { isPersonalAccount, PERSONAL_MAX_SECONDS } from "@/lib/accountKind";

// Display-only mirror of storage.ts's MAX_MASTER_UPLOAD_BYTES (a server-only module,
// can't be imported into a client component) — the server is what actually enforces
// this; keep these two numbers in sync by hand if the server-side default ever changes.
const MAX_MASTER_UPLOAD_BYTES = 250 * 1024 * 1024;

const STEPS = [
  { id: "upload", title: "Upload", description: "Transfer the master file" },
  { id: "metadata", title: "Metadata", description: "Title, category, credits" },
  { id: "thumbnails", title: "Thumbnails", description: "Pick or upload artwork" },
  { id: "captions", title: "Captions", description: "Subtitles and audio description" },
  { id: "rights", title: "Rights", description: "Ownership and availability" },
  { id: "publishing", title: "Publishing", description: "Status and monetisation" },
];

const COUNTRIES = [
  "GB", "IE", "DE", "FR", "ES", "PT", "NL", "IT", "PL", "US", "CA", "AU", "NZ", "LK", "IN", "SG", "ZA",
].map((code) => ({ value: code, label: code }));

const LANGUAGES = [
  "English", "Welsh", "German", "French", "Spanish", "Portuguese", "Polish", "Urdu", "Sinhala", "Tamil", "Arabic",
];

const CONTENT_LABELS = [
  "strong-language", "graphic-content", "medical-procedure", "flashing-imagery",
  "political-content", "gambling", "synthetic-media",
].map((value) => ({ value, label: value.replace(/-/g, " ") }));

// Rent/buy/PPV and per-channel memberships are retired (docs/DEVELOPMENT-PLAN.md,
// 2026-09-20 pricing-model entry) — a video is either free (with or without ads) or
// requires a paid platform plan, matching the plans page exactly.


// The two audio-shaped content types (DEC-16, docs/DEVELOPMENT-PLAN.md §11) — every other
// ContentType is video-shaped. Drives the content-type dropdown's options and the default
// selection when the Video/Audio toggle below changes.
const AUDIO_CONTENT_TYPES: ContentType[] = ["music", "podcast"];

export default function UploadPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { data: user } = useCurrentUser();
  const isEnterprise = Boolean(user?.roles.includes("producer"));
  // A personal account (accountKind.ts): posts up to 10 minutes, never earns.
  const isEndUser = Boolean(user) && isPersonalAccount(user?.roles);
  const { data: subscriptions = [] } = useSubscriptions();
  const hasPaidBusinessPlan = subscriptions.some(s => s.status === 'active' && (s.plan === 'business' || s.plan === 'enterprise'));
  const maxDuration = isEndUser ? PERSONAL_MAX_SECONDS : hasPaidBusinessPlan ? Infinity : 1200;
  // Set when a personal account picks a file over its limit: shows how to post longer.
  const [tooLongMinutes, setTooLongMinutes] = React.useState<number | null>(null);
  const { channelId: ownedChannelId } = useOwnedChannelId();
  const channelId = ownedChannelId ?? "";
  // Real channels get a real upload/publish path (this section); no channel yet (still
  // loading) keeps the fully-simulated wizard exactly as it always was — see
  // docs/DEVELOPMENT-PLAN.md's P2 entry for why this is a first *slice* of P2, not all
  // of it (transcoding/suggested-frame thumbnails/captions all still need Mux).
  const isRealChannel = api.looksLikeRealId(channelId);

  const { data: playlists = [] } = usePlaylists(channelId);
  const { data: series = [] } = useSeries(channelId);
  const publishDraft = usePublishDraft();
  const createStudioUpload = useCreateStudioUpload();
  const uploadThumbnailFile = useUploadThumbnailFile();

  const {
    activeUpload: anyUpload,
    startUpload: startBgUpload,
    setStep: setBgStep,
    setFurthestStep: setBgFurthestStep,
    clearUpload,
  } = useUploadContext();
  // A file is stored under the channel it was sent to, so it can't be published to another.
  const activeUpload = anyUpload?.channelId && anyUpload.channelId !== channelId ? null : anyUpload;

  const [mode, setMode] = React.useState<"single" | "bulk">("single");
  const [step, setStep] = React.useState(0);
  const [furthest, setFurthest] = React.useState(0);

  /* ----------------------------- Step 1: upload ---------------------------- */
  const [kind, setKind] = React.useState<MediaKind>("video");
  const [session, setSession] = React.useState<UploadSession | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const [masterAssetPath, setMasterAssetPath] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Restore background upload session & step draft data
  const filledFromUploadRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!activeUpload) return;

    if (activeUpload.step !== undefined) setStep(activeUpload.step);
    if (activeUpload.furthestStep !== undefined) setFurthest(activeUpload.furthestStep);

    // Fill the form once per upload. This runs again on every progress tick, and used to
    // put the file name back over whatever title had been typed.
    if (filledFromUploadRef.current !== activeUpload.id) {
      filledFromUploadRef.current = activeUpload.id;
      const d = activeUpload.draftData;
      if (d.title) setTitle(d.title);
      if (d.description) setDescription(d.description);
      // Drafts saved before this fix hold "creator", which isn't a content type.
      if (d.contentType in CONTENT_TYPE_LABELS) setContentType(d.contentType as ContentType);
      if (d.accessModel) setIsRentBuyActive(d.accessModel === "rent" || d.accessModel === "buy");
      if (d.tags && d.tags.length > 0) setTags(d.tags);
      if (d.kind) setKind(d.kind);
    }

    const bytes = Math.round((activeUpload.progress / 100) * activeUpload.fileSize);
    if (activeUpload.channelId) setMasterAssetPath(activeUpload.path ?? null);
    setSession((current) => {
      if (current && current.id === activeUpload.id && current.phase === "complete") return current;
      return {
        id: activeUpload.id,
        fileName: activeUpload.fileName,
        fileSizeBytes: activeUpload.fileSize,
        uploadedBytes: bytes,
        phase:
          activeUpload.phase === "ready"
            ? "complete"
            : activeUpload.phase === "error"
              ? "failed"
              : activeUpload.phase === "processing"
                ? "processing"
                : "uploading",
        error: activeUpload.error,
        chunkIndex: activeUpload.phase === "ready" ? 1 : 0,
        totalChunks: 1,
        createdAt: activeUpload.startedAt,
      };
    });
  }, [activeUpload]);

  // Drives the mock chunked transfer — real channels never reach this (see startUpload).
  React.useEffect(() => {
    if (isRealChannel || !session || session.phase !== "uploading") return;
    let cancelled = false;
    const tick = async () => {
      const next = await api.advanceUpload(session.id);
      if (!cancelled && next) setSession(next);
    };
    const timer = window.setTimeout(tick, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isRealChannel, session]);

  // Poll while the mock "processing" stage finishes.
  React.useEffect(() => {
    if (isRealChannel || session?.phase !== "processing") return;
    const timer = window.setInterval(async () => {
      const next = await api.getUploadSession(session.id);
      if (next) setSession(next);
    }, 400);
    return () => window.clearInterval(timer);
  }, [isRealChannel, session?.phase, session?.id]);

  /** Real accounts: a genuine PUT to a signed Supabase Storage URL. The upload provider runs
   * it, so it carries on when this page is left, and its progress comes back through
   * `activeUpload` — see uploadMasterFile()'s header for why XHR, not fetch. */
  const startUpload = (picked: { name: string; size: number; file?: File }) => {
    const file = picked.file;
    if (isRealChannel) {
      if (!file) return;
      startBgUpload({
        name: picked.name,
        size: picked.size,
        kind,
        channelId,
        send: async (onProgress, signal) => {
          const { path, signedUrl } = await createStudioUpload.mutateAsync({
            channelId,
            fileName: file.name,
            fileSizeBytes: file.size,
            kind,
          });
          await api.uploadMasterFile(signedUrl, file, onProgress, signal);
          return path;
        },
      });
      return;
    }
    startBgUpload({ name: picked.name, size: picked.size, kind });
    // The session carries the file name and size, so nothing else needs to
    // hold the File object — and it never leaves the page.
    void api.createUploadSession(picked.name, picked.size).then(setSession);
  };

  /* --------------------------- Step 2: metadata ---------------------------- */
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [contentType, setContentType] = React.useState<ContentType>("user-generated");

  const setKindAndContentType = (nextKind: MediaKind) => {
    setKind(nextKind);
    // Keep the two in sync rather than letting a video-shaped content type survive a
    // switch to Audio (or vice versa) — each kind only offers its own content types below.
    setContentType(nextKind === "audio" ? "music" : "user-generated");
  };
  const [categoryIds, setCategoryIds] = React.useState<string[]>([]);
  const { data: categories = [] } = useCategories();
  const [tags, setTags] = React.useState<string[]>([]);
  const [tagDraft, setTagDraft] = React.useState("");
  const [participants, setParticipants] = React.useState("");
  const [productionCompany, setProductionCompany] = React.useState("");
  const [releaseDate, setReleaseDate] = React.useState(() => new Date().toLocaleDateString("en-CA"));
  const [language, setLanguage] = React.useState("English");
  const [country, setCountry] = React.useState("AU");

  /* -------------------------- Step 3: thumbnails --------------------------- */
  const { data: suggestions = [] } = useThumbnailSuggestions(
    step >= 2 && session ? session.id : "",
  );
  const [thumbnailId, setThumbnailId] = React.useState<string | null>(null);
  const [customThumb, setCustomThumb] = React.useState<string | null>(null);
  const [customThumbUrl, setCustomThumbUrl] = React.useState<string | null>(null);
  // Real, publicly-servable URL once a real channel's thumbnail has actually finished
  // uploading — customThumbUrl above stays a local blob preview regardless of channel
  // type; this is what's sent to publishVideo. Always null for a mock channel.
  const [customThumbnailUrl, setCustomThumbnailUrl] = React.useState<string | null>(null);
  const [thumbnailUploading, setThumbnailUploading] = React.useState(false);

  // Real suggested frames (2026-09-17) — ffmpeg-extracted from the uploaded master,
  // fetched once when a real channel reaches this step. Selecting one sets
  // customThumbnailUrl directly, same as a completed upload — it's already a real,
  // publicly-servable thumbnails-bucket image.
  const suggestedThumbnails = useSuggestedThumbnails();
  const [realSuggestions, setRealSuggestions] = React.useState<api.SuggestedThumbnail[]>([]);
  const [selectedSuggestionUrl, setSelectedSuggestionUrl] = React.useState<string | null>(null);
  const suggestionsRequestedRef = React.useRef(false);

  React.useEffect(() => {
    if (!isRealChannel || kind === "audio" || !masterAssetPath || STEPS[step].id !== "thumbnails") return;
    if (suggestionsRequestedRef.current) return;
    suggestionsRequestedRef.current = true;
    suggestedThumbnails.mutate(
      { channelId, masterAssetPath },
      {
        onSuccess: (items) => setRealSuggestions(items),
        onError: (error) =>
          toast({
            tone: "error",
            title: "Couldn't generate suggested thumbnails",
            description: error instanceof Error ? error.message : "Upload your own instead.",
          }),
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRealChannel, masterAssetPath, step, channelId]);

  /* --------------------------- Step 4: captions ---------------------------- */
  const [subtitles, setSubtitles] = React.useState<SubtitleTrack[]>([]);
  const [autoTranscribe, setAutoTranscribe] = React.useState(true);
  const [audioDescription, setAudioDescription] = React.useState(false);
  const [newTrackLang, setNewTrackLang] = React.useState("English");
  const [newTrackKind, setNewTrackKind] = React.useState<SubtitleTrack["kind"]>("subtitles");

  /* ---------------------------- Step 5: rights ----------------------------- */
  const [declaredOwner, setDeclaredOwner] = React.useState("");
  const [ownershipConfirmed, setOwnershipConfirmed] = React.useState(false);
  // Was hardcoded to "2026-08-12" — every single upload defaulted its licence start date
  // to that one fixed day regardless of when the video was actually uploaded. Defaults
  // to today instead, computed once at mount.
  const [licenceStart, setLicenceStart] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [licenceEnd, setLicenceEnd] = React.useState("");
  const [territoryMode, setTerritoryMode] = React.useState<"worldwide" | "allow" | "block">("worldwide");
  const [permittedCountries, setPermittedCountries] = React.useState<string[]>([]);
  const [blockedCountries, setBlockedCountries] = React.useState<string[]>([]);
  const [ageRating, setAgeRating] = React.useState<AgeRating>("PG");
  const [contentLabels, setContentLabels] = React.useState<string[]>([]);

  /* -------------------------- Step 6: publishing --------------------------- */
  const [status, setStatus] = React.useState<ContentStatus>("published");
  const [scheduledFor, setScheduledFor] = React.useState("");
  const [isRentBuyActive, setIsRentBuyActive] = React.useState(false);
  const [rentPriceStr, setRentPriceStr] = React.useState("");
  const [buyPriceStr, setBuyPriceStr] = React.useState("");
  const [sponsored, setSponsored] = React.useState(false);
  const [sponsorName, setSponsorName] = React.useState("");
  const [commerceProduct, setCommerceProduct] = React.useState("");
  const [commercePrice, setCommercePrice] = React.useState("");
  const [playlistIds, setPlaylistIds] = React.useState<string[]>([]);
  const [seriesId, setSeriesId] = React.useState("");
  const [seasonNumber, setSeasonNumber] = React.useState("1");
  const [episodeNumber, setEpisodeNumber] = React.useState("1");

  const uploadComplete = session?.phase === "complete";

  const canContinue = (() => {
    switch (STEPS[step].id) {
      case "upload":
        return uploadComplete;
      case "metadata":
        return title.trim().length > 2 && categoryIds.length > 0;
      case "thumbnails":
        return isRealChannel
          ? Boolean(customThumbnailUrl) && !thumbnailUploading
          : Boolean(thumbnailId || customThumb);
      case "captions":
        return true;
      case "rights":
        return declaredOwner.trim().length > 1 && ownershipConfirmed;
      default:
        return true;
    }
  })();

  const goNext = () => {
    const next = Math.min(step + 1, STEPS.length - 1);
    setStep(next);
    const nextFurthest = Math.max(furthest, next);
    setFurthest(nextFurthest);
    setBgStep(next);
    setBgFurthestStep(nextFurthest);
  };

  const submit = async () => {
    const draft: VideoDraft = {
      // Real channels: the real master asset's storage path, set once the real upload
      // finishes (see startUpload) — not session?.id, which only names it on this device.
      uploadSessionId: isRealChannel ? (masterAssetPath ?? "") : (session?.id ?? ""),
      kind,
      title: title.trim(),
      description,
      contentType,
      categoryIds,
      tags,
      participants: participants.split(",").map((p) => p.trim()).filter(Boolean),
      productionCompany,
      releaseDate,
      language,
      country,
      thumbnailId,
      customThumbnailName: customThumb,
      customThumbnailUrl,
      subtitles,
      autoTranscribe,
      audioDescription,
      rights: {
        declaredOwner,
        ownershipConfirmed,
        licenceStart,
        licenceEnd: licenceEnd || null,
        permittedCountries: territoryMode === "allow" ? permittedCountries : [],
        blockedCountries: territoryMode === "block" ? blockedCountries : [],
        ageRating,
        contentLabels,
      },
      pricing: {
        accessModels: isRentBuyActive ? ["rent", "buy"] : ["free", "ad-supported", "subscription"],
        rentPrice: isRentBuyActive && rentPriceStr ? { amount: Math.round(parseFloat(rentPriceStr) * 100), currency: "AUD" } : undefined,
        buyPrice: isRentBuyActive && buyPriceStr ? { amount: Math.round(parseFloat(buyPriceStr) * 100), currency: "AUD" } : undefined,
        sponsored,
        sponsorName: sponsored ? sponsorName : undefined,
        affiliateLinks: commerceProduct && !isEndUser
          ? [
              {
                id: "cl_new",
                label: "Shop this video",
                productName: commerceProduct,
                price: { amount: Math.round(Number(commercePrice || 0) * 100), currency: "AUD" },
                martProductId: "mart_new_product",
                timestampSeconds: 120,
              },
            ]
          : undefined,
      },
      status,
      scheduledFor: status === "scheduled" ? scheduledFor || null : null,
      playlistIds,
      seriesId: seriesId || null,
      seasonNumber: seriesId ? Number(seasonNumber) : null,
      episodeNumber: seriesId ? Number(episodeNumber) : null,
    };

    let created: { id: string; slug: string; status: string };
    try {
      created = await publishDraft.mutateAsync(draft);
    } catch (error) {
      toast({
        tone: "error",
        title: "Couldn't publish",
        description: error instanceof Error ? error.message : "Something went wrong. Try again.",
      });
      return;
    }

    toast({
      title:
        created.status === "pending"
          ? "Held for review"
          : created.status === "published"
            ? "Published"
            : `Saved as ${created.status}`,
      description:
        created.status === "pending"
          ? "Sponsored or age-rated content is held back from public view before it goes live."
          : "Your video is in Content.",
    });
    clearUpload();
    router.push("/studio/content");
  };

  return (
    <>
      <PageHeader
        title="Upload"
        description={
          isRealChannel
            ? "Six steps from your file to a published title."
            : "Six steps from master file to published title. Everything is mocked — no file leaves your browser and nothing is transcoded."
        }
        actions={
          <div className="flex gap-2">
            <Button
              variant={mode === "single" ? "primary" : "secondary"}
              size="sm"
              onClick={() => setMode("single")}
            >
              <IconCloudUpload />
              Single upload
            </Button>
            {isEnterprise ? (
              <Button
                variant={mode === "bulk" ? "primary" : "secondary"}
                size="sm"
                onClick={() => setMode("bulk")}
              >
                <IconTable />
                Bulk import
              </Button>
            ) : null}
          </div>
        }
      />

      <PageBody>
        {mode === "bulk" ? (
          <BulkImportPanel channelId={channelId} isRealChannel={isRealChannel} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
            <aside className="lg:sticky lg:top-[6.25rem] lg:self-start">
              <Stepper
                steps={STEPS}
                current={step}
                furthestReached={furthest}
                onStepClick={setStep}
                orientation="vertical"
              />
            </aside>

            <div className="min-w-0">
              <Card>
                <CardHeader
                  title={STEPS[step].title}
                  description={STEPS[step].description}
                  action={
                    <span className="text-xs text-fg-subtle nx-tnum">
                      Step {step + 1} of {STEPS.length}
                    </span>
                  }
                />
                <CardBody className="space-y-5">
                  {/* ------------------------- Upload ------------------------ */}
                  {STEPS[step].id === "upload" ? (
                    session ? (
                      <UploadProgress
                        session={session}
                        resumable={!isRealChannel}
                        onPause={async () => setSession(await api.pauseUpload(session.id))}
                        onResume={async () => setSession(await api.resumeUpload(session.id))}
                        onCancel={() => {
                          clearUpload();
                          setSession(null);
                          setMasterAssetPath(null);
                        }}
                      />
                    ) : (
                      <>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <RadioCard
                          name="upload-kind"
                          value="video"
                          checked={kind === "video"}
                          onChange={() => setKindAndContentType("video")}
                          title="Video"
                          description="Films, shows, commercials and every other video vertical."
                        />
                        <RadioCard
                          name="upload-kind"
                          value="audio"
                          checked={kind === "audio"}
                          onChange={() => setKindAndContentType("audio")}
                          title="Music or podcast"
                          description="Audio-only — a track, an episode, a performance recording."
                        />
                      </div>
                      {isEndUser ? (
                        <div
                          role={tooLongMinutes ? "alert" : undefined}
                          className={cn(
                            "rounded-lg border px-4 py-3 text-sm",
                            tooLongMinutes ? "border-danger/50 bg-danger/10 text-fg" : "border-border bg-surface-2 text-fg-muted",
                          )}
                        >
                          <p className="font-medium text-fg">
                            {tooLongMinutes
                              ? `This video is about ${tooLongMinutes} minutes. Posts from a personal account can be up to 10 minutes.`
                              : "Posts from a personal account can be up to 10 minutes, and don't earn money."}
                          </p>
                          <p className="mt-1">
                            For longer videos and earnings, open a MYHitch Business account, get it verified, and choose the Business plan.
                          </p>
                          <Button size="xs" variant={tooLongMinutes ? "primary" : "secondary"} className="mt-2" href="/plans/">
                            See the Business plan
                          </Button>
                        </div>
                      ) : null}
                      <div
                        onDragOver={(event) => {
                          event.preventDefault();
                          setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(event) => {
                          event.preventDefault();
                          setDragging(false);
                          const dropped = event.dataTransfer.files?.[0];
                          if (!dropped) return;
                          if (!Number.isFinite(maxDuration)) {
                            startUpload({ name: dropped.name, size: dropped.size, file: dropped });
                            return;
                          }
                          const url = URL.createObjectURL(dropped);
                          const el = document.createElement(kind === "audio" ? "audio" : "video");
                          el.onloadedmetadata = () => {
                            URL.revokeObjectURL(url);
                            if (el.duration > maxDuration) {
                              setTooLongMinutes(Math.ceil(el.duration / 60));
                              return;
                            }
                            setTooLongMinutes(null);
                            startUpload({ name: dropped.name, size: dropped.size, file: dropped });
                          };
                          // Its length is checked again when it's published.
                          el.onerror = () => {
                            URL.revokeObjectURL(url);
                            startUpload({ name: dropped.name, size: dropped.size, file: dropped });
                          };
                          el.src = url;
                        }}
                        className={cn(
                          "rounded-lg border-2 border-dashed px-6 py-14 text-center transition-colors",
                          dragging ? "border-accent bg-accent/5" : "border-border bg-surface-2",
                        )}
                      >
                        <IconCloudUpload className="mx-auto size-10 text-fg-subtle" />
                        <p className="mt-3 font-display text-base font-semibold text-fg">
                          Drop your master file here
                        </p>
                        <p className="mt-1 text-sm text-fg-muted">
                          {isRealChannel
                            ? `${kind === "audio" ? "MP3, WAV or M4A" : "MP4 or MOV"}, up to ${Math.round(MAX_MASTER_UPLOAD_BYTES / (1024 * 1024))} MB. ${kind === "audio" ? "MP3" : "MP4"} plays on every device.`
                            : kind === "audio"
                              ? "MP3, WAV or M4A. Resumable — if the connection drops it picks up from the last completed chunk."
                              : "ProRes, DNxHD, MP4 or MOV. Resumable — if the connection drops it picks up from the last completed chunk."}
                        </p>
                        <div className="mt-5 flex flex-wrap justify-center gap-2">
                          <Button variant="primary" onClick={() => fileInputRef.current?.click()}>
                            Select a file
                          </Button>
                          {!isRealChannel ? (
                            <Button
                              variant="secondary"
                              onClick={() =>
                                startUpload({
                                  name: "NX_MASTER_0042_PRORES.mov",
                                  size: 8_640_000_000,
                                })
                              }
                            >
                              Use a sample file
                            </Button>
                          ) : null}
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept={kind === "audio" ? "audio/*" : "video/*"}
                          aria-label={kind === "audio" ? "Upload audio file" : "Upload video file"}
                          className="sr-only"
                          onChange={(event) => {
                              const picked = event.target.files?.[0];
                              if (!picked) return;
                              
                              const url = URL.createObjectURL(picked);
                              const el = document.createElement(kind === "audio" ? "audio" : "video");
                              el.onloadedmetadata = () => {
                                URL.revokeObjectURL(url);
                                if (el.duration > maxDuration) {
                                  if (isEndUser) {
                                    setTooLongMinutes(Math.ceil(el.duration / 60));
                                  } else {
                                    toast({
                                      title: "Video is too long",
                                      description: `Your plan allows a maximum duration of ${Math.round(maxDuration / 60)} minutes.`,
                                      tone: "error",
                                    });
                                  }
                                  event.target.value = "";
                                  return;
                                }
                                setTooLongMinutes(null);
                                startUpload({ name: picked.name, size: picked.size, file: picked });
                              };
                              el.onerror = () => {
                                // Its length is checked again when it's published. Visitors watch the file as
                                // it was sent, so what this browser can't open, some of theirs can't either.
                                if (isRealChannel) {
                                  toast({
                                    title: "Some people won't be able to play this file",
                                    description: kind === "audio" ? "An MP3 plays everywhere." : "An MP4 (H.264) plays everywhere.",
                                    tone: "warning",
                                  });
                                }
                                startUpload({ name: picked.name, size: picked.size, file: picked });
                              };
                              el.src = url;
                            }}
                        />
                      </div>
                      </>
                    )
                  ) : null}

                  {/* ------------------------ Metadata ----------------------- */}
                  {STEPS[step].id === "metadata" ? (
                    <>
                      <Field
                        label="Title"
                        htmlFor="up-title"
                        required
                        aside={`${title.length}/100`}
                      >
                        <Input
                          id="up-title"
                          value={title}
                          maxLength={100}
                          onChange={(event) => setTitle(event.target.value)}
                          placeholder="Anamorphic on a budget: what actually matters"
                        />
                      </Field>

                      <Field
                        label="Description"
                        htmlFor="up-desc"
                        aside={`${description.length}/5000`}
                        hint="The first two lines show in search results and share previews."
                      >
                        <Textarea
                          id="up-desc"
                          value={description}
                          maxLength={5000}
                          rows={5}
                          onChange={(event) => setDescription(event.target.value)}
                        />
                      </Field>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Content type" htmlFor="up-type" required>
                          <Select
                            id="up-type"
                            value={contentType}
                            onChange={(event) =>
                              setContentType(event.target.value as ContentType)
                            }
                          >
                            {(Object.keys(CONTENT_TYPE_LABELS) as ContentType[])
                              .filter((type) =>
                                kind === "audio"
                                  ? AUDIO_CONTENT_TYPES.includes(type)
                                  : !AUDIO_CONTENT_TYPES.includes(type),
                              )
                              .map((type) => (
                                <option key={type} value={type}>
                                  {CONTENT_TYPE_LABELS[type]}
                                </option>
                              ))}
                          </Select>
                        </Field>
                        <Field
                          label="Categories"
                          htmlFor="up-categories"
                          required
                          hint={`Showing ${CONTENT_TYPE_LABELS[contentType]} categories first.`}
                        >
                          <MultiSelect
                            id="up-categories"
                            options={[...categories]
                              .sort((a, b) =>
                                a.contentType === contentType && b.contentType !== contentType
                                  ? -1
                                  : b.contentType === contentType && a.contentType !== contentType
                                    ? 1
                                    : 0,
                              )
                              .map((category) => ({
                                value: category.id,
                                label: category.name,
                                group:
                                  category.contentType === contentType
                                    ? `${CONTENT_TYPE_LABELS[category.contentType]} (this content type)`
                                    : CONTENT_TYPE_LABELS[category.contentType],
                              }))}
                            value={categoryIds}
                            onChange={setCategoryIds}
                            placeholder="Choose at least one"
                          />
                        </Field>
                      </div>

                      <Field label="Tags" htmlFor="up-tags" hint="Press Enter to add. Helps search and related content.">
                        <Input
                          id="up-tags"
                          value={tagDraft}
                          onChange={(event) => setTagDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && tagDraft.trim()) {
                              event.preventDefault();
                              setTags((current) =>
                                Array.from(new Set([...current, tagDraft.trim()])),
                              );
                              setTagDraft("");
                            }
                          }}
                          placeholder="cinematography, lenses, tutorial"
                        />
                        {tags.length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {tags.map((tag) => (
                              <Badge key={tag} tone="neutral" size="sm">
                                #{tag}
                                <button
                                  type="button"
                                  aria-label={`Remove ${tag}`}
                                  onClick={() =>
                                    setTags((current) => current.filter((t) => t !== tag))
                                  }
                                  className="-mr-1 rounded-full p-0.5 hover:text-fg"
                                >
                                  <IconX className="size-3" />
                                </button>
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </Field>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field
                          label="Participants & cast"
                          htmlFor="up-participants"
                          hint="Comma separated."
                        >
                          <Input
                            id="up-participants"
                            value={participants}
                            onChange={(event) => setParticipants(event.target.value)}
                            placeholder="Mara Solace, Devon Pryce"
                          />
                        </Field>
                        <Field label="Production company" htmlFor="up-company">
                          <Input
                            id="up-company"
                            value={productionCompany}
                            onChange={(event) => setProductionCompany(event.target.value)}
                          />
                        </Field>
                        <Field label="Release date" htmlFor="up-release">
                          <DatePicker
                            id="up-release"
                            value={releaseDate}
                            onChange={setReleaseDate}
                          />
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                          <Field label="Language" htmlFor="up-lang">
                            <Select
                              id="up-lang"
                              value={language}
                              onChange={(event) => setLanguage(event.target.value)}
                            >
                              {LANGUAGES.map((item) => (
                                <option key={item} value={item}>
                                  {item}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          <Field label="Country" htmlFor="up-country">
                            <Select
                              id="up-country"
                              value={country}
                              onChange={(event) => setCountry(event.target.value)}
                            >
                              {COUNTRIES.map((item) => (
                                <option key={item.value} value={item.value}>
                                  {item.label}
                                </option>
                              ))}
                            </Select>
                          </Field>
                        </div>
                      </div>
                    </>
                  ) : null}

                  {/* ----------------------- Thumbnails ---------------------- */}
                  {STEPS[step].id === "thumbnails" ? (
                    <>
                      {kind === "audio" ? null : !isRealChannel ? (
                        <div>
                          <p className="flex items-center gap-2 text-sm font-medium text-fg">
                            <IconSparkles className="size-4 text-accent" />
                            Suggested frames
                          </p>
                          <p className="mt-1 text-xs text-fg-muted">
                            Generated from the upload. Scores reflect sharpness,
                            faces and motion — mocked here.
                          </p>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {suggestions.map((suggestion) => (
                              <button
                                key={suggestion.id}
                                type="button"
                                onClick={() => {
                                  setThumbnailId(suggestion.id);
                                  setCustomThumb(null);
                                }}
                                className={cn(
                                  "overflow-hidden rounded-lg border-2 text-left transition-colors",
                                  thumbnailId === suggestion.id
                                    ? "border-accent"
                                    : "border-transparent hover:border-border-strong",
                                )}
                              >
                                <span
                                  aria-hidden
                                  className="block aspect-video w-full"
                                  style={{
                                    backgroundImage: `linear-gradient(140deg, ${suggestion.gradient[0]}, ${suggestion.gradient[1]})`,
                                  }}
                                />
                                <span className="flex items-center justify-between px-2 py-1.5">
                                  <span className="text-2xs text-fg-muted">
                                    {suggestion.label}
                                  </span>
                                  <span className="text-2xs text-fg-subtle nx-tnum">
                                    {(suggestion.score * 100).toFixed(0)}%
                                  </span>
                                </span>
                              </button>
                            ))}
                            {suggestions.length === 0 ? (
                              <p className="col-span-full text-sm text-fg-subtle">
                                Generating suggestions…
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <p className="flex items-center gap-2 text-sm font-medium text-fg">
                            <IconSparkles className="size-4 text-accent" />
                            Suggested frames
                          </p>
                          <p className="mt-1 text-xs text-fg-muted">
                            Frames from your upload. Pick one, or upload your own below.
                          </p>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {realSuggestions.map((suggestion) => (
                              <button
                                key={suggestion.url}
                                type="button"
                                onClick={() => {
                                  setSelectedSuggestionUrl(suggestion.url);
                                  setCustomThumbnailUrl(suggestion.url);
                                  setCustomThumb(null);
                                  setCustomThumbUrl(null);
                                }}
                                className={cn(
                                  "overflow-hidden rounded-lg border-2 text-left transition-colors",
                                  selectedSuggestionUrl === suggestion.url
                                    ? "border-accent"
                                    : "border-transparent hover:border-border-strong",
                                )}
                              >
                                <img
                                  src={suggestion.url}
                                  alt={`Frame at ${Math.round(suggestion.timestampSeconds)}s`}
                                  className="block aspect-video w-full object-cover"
                                />
                                <span className="flex items-center px-2 py-1.5">
                                  <span className="text-2xs text-fg-muted nx-tnum">
                                    {Math.round(suggestion.timestampSeconds)}s
                                  </span>
                                </span>
                              </button>
                            ))}
                            {suggestedThumbnails.isPending ? (
                              <p className="col-span-full text-sm text-fg-subtle">Generating suggestions…</p>
                            ) : realSuggestions.length === 0 ? (
                              <p className="col-span-full text-sm text-fg-subtle">
                                No suggestions available — upload your own below.
                              </p>
                            ) : null}
                          </div>
                        </div>
                      )}

                      <div className={cn("border-t border-border pt-5")}>
                        <Field
                          label={kind === "audio" ? "Upload cover art" : "Upload a thumbnail"}
                          htmlFor="up-thumbnail-file"
                          hint={
                            kind === "audio"
                              ? "Square, 1400×1400 recommended, under 5 MB."
                              : "1920×1080 recommended, under 5 MB."
                          }
                          required={isRealChannel}
                        >
                          <input
                            id="up-thumbnail-file"
                            type="file"
                            accept="image/*"
                            disabled={thumbnailUploading}
                            onChange={async (event) => {
                              const picked = event.target.files?.[0];
                              if (!picked) return;
                              setCustomThumb(picked.name);
                              setCustomThumbUrl(URL.createObjectURL(picked));
                              setCustomThumbnailUrl(null);
                              setThumbnailId(null);
                              setSelectedSuggestionUrl(null);
                              if (!isRealChannel) return;
                              setThumbnailUploading(true);
                              try {
                                const url = await uploadThumbnailFile.mutateAsync({ channelId, file: picked });
                                setCustomThumbnailUrl(url);
                              } catch (error) {
                                toast({
                                  title: "Couldn't upload thumbnail",
                                  description: error instanceof Error ? error.message : undefined,
                                  tone: "error",
                                });
                                setCustomThumb(null);
                                setCustomThumbUrl(null);
                              } finally {
                                setThumbnailUploading(false);
                              }
                            }}
                            className="block w-full text-sm text-fg-muted file:mr-3 file:rounded file:border-0 file:bg-surface-3 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-fg hover:file:bg-surface-3/70"
                          />
                        </Field>
                        {customThumb ? (
                          <div className="mt-3 flex items-center gap-3">
                            {customThumbUrl ? (
                              <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded border border-border">
                                <img
                                  src={customThumbUrl}
                                  alt="Custom thumbnail preview"
                                  className="size-full object-cover"
                                />
                              </div>
                            ) : null}
                            <div>
                              <Badge tone={thumbnailUploading ? "pending" : "published"} size="sm">
                                {thumbnailUploading ? null : <IconCheck />}
                                {thumbnailUploading ? "Uploading…" : customThumb}
                              </Badge>
                              <p className="mt-1 text-xs text-fg-subtle">
                                Selected as active video thumbnail
                              </p>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </>
                  ) : null}

                  {/* ------------------------ Captions ----------------------- */}
                  {STEPS[step].id === "captions" ? (
                    <>
                      <Switch
                        checked={autoTranscribe}
                        onCheckedChange={setAutoTranscribe}
                        label={kind === "audio" ? "Auto-transcribe this episode" : "Auto-transcribe this video"}
                        description={
                          isRealChannel
                            ? "Automatic captions aren't available yet. Leave this on and we'll make them when they are."
                            : "Generates a caption track in the source language. Mocked — no speech recognition runs."
                        }
                      />
                      {kind === "audio" ? null : (
                        <Switch
                          checked={audioDescription}
                          onCheckedChange={setAudioDescription}
                          label="Audio description track available"
                          description="Adds an AD option to the player's audio-track menu."
                        />
                      )}

                      <div className="border-t border-border pt-5">
                        <p className="text-sm font-medium text-fg">
                          {kind === "audio" ? "Transcript tracks" : "Subtitle tracks"}
                        </p>
                        {kind !== "audio" ? (
                          <p className="mt-0.5 text-xs text-fg-subtle">
                            Add an .srt or .vtt file to each track. Viewers can translate it into other languages from the player.
                          </p>
                        ) : null}
                        <div className="mt-3 flex flex-wrap items-end gap-2">
                          <Field label="Language" className="min-w-[10rem] flex-1">
                            <Select
                              value={newTrackLang}
                              onChange={(event) => setNewTrackLang(event.target.value)}
                              sizeVariant="sm"
                            >
                              {LANGUAGES.map((item) => (
                                <option key={item} value={item}>
                                  {item}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          <Field label="Kind" className="min-w-[9rem]">
                            <Select
                              value={newTrackKind}
                              onChange={(event) =>
                                setNewTrackKind(event.target.value as SubtitleTrack["kind"])
                              }
                              sizeVariant="sm"
                            >
                              <option value="subtitles">Subtitles</option>
                              <option value="captions">Captions</option>
                              <option value="sdh">SDH</option>
                            </Select>
                          </Field>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setSubtitles((current) => [
                                ...current,
                                {
                                  id: `sub_${current.length + 1}`,
                                  language: newTrackLang,
                                  languageCode: codeForLanguage(newTrackLang),
                                  kind: newTrackKind,
                                  autoGenerated: false,
                                  status: "ready",
                                },
                              ])
                            }
                          >
                            Add track
                          </Button>
                        </div>

                        {subtitles.length > 0 ? (
                          <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
                            {subtitles.map((track, index) => (
                              <li
                                key={track.id}
                                className="flex items-center gap-3 px-3 py-2.5"
                              >
                                <Badge tone="neutral" size="sm">
                                  {track.languageCode.toUpperCase()}
                                </Badge>
                                <span className="min-w-0 flex-1 truncate text-sm text-fg">
                                  {track.language}
                                  {track.fileName ? (
                                    <span className="text-fg-subtle"> · {track.fileName}</span>
                                  ) : null}
                                </span>
                                <Badge tone="outline" size="sm">
                                  {track.kind}
                                </Badge>
                                {kind !== "audio" ? (
                                  <SubtitleFileButton
                                    label={track.fileName ? "Replace file" : "Add file"}
                                    onFile={(file) =>
                                      setSubtitles((current) =>
                                        current.map((item, i) =>
                                          i === index ? { ...item, ...file, hasFile: true } : item,
                                        ),
                                      )
                                    }
                                  />
                                ) : null}
                                <button
                                  type="button"
                                  aria-label={`Remove ${track.language}`}
                                  onClick={() =>
                                    setSubtitles((current) =>
                                      current.filter((_, i) => i !== index),
                                    )
                                  }
                                  className="rounded p-1 text-fg-subtle hover:text-danger"
                                >
                                  <IconX className="size-4" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-3 rounded border border-dashed border-border px-3 py-4 text-center text-sm text-fg-subtle">
                            No subtitle tracks yet.
                            {autoTranscribe && !isRealChannel
                              ? " Auto-transcription will add one after processing."
                              : ""}
                          </p>
                        )}
                      </div>
                    </>
                  ) : null}

                  {/* ------------------------- Rights ------------------------ */}
                  {STEPS[step].id === "rights" ? (
                    <>
                      <Field
                        label="Declared rights holder"
                        htmlFor="up-owner"
                        required
                        hint="The person or organisation that owns or controls the rights."
                      >
                        <Input
                          id="up-owner"
                          value={declaredOwner}
                          onChange={(event) => setDeclaredOwner(event.target.value)}
                          placeholder="Mara Solace / Northlight Pictures Ltd"
                        />
                      </Field>

                      <Checkbox
                        checked={ownershipConfirmed}
                        onChange={(event) => setOwnershipConfirmed(event.target.checked)}
                        label="I confirm I own or am licensed to distribute all content in this video"
                        description="Including music, archive footage and third-party clips. Required before publishing."
                      />

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Licence starts" htmlFor="up-lic-start">
                          <DatePicker
                            id="up-lic-start"
                            value={licenceStart}
                            onChange={setLicenceStart}
                          />
                        </Field>
                        <Field
                          label="Licence ends"
                          htmlFor="up-lic-end"
                          hint="Leave empty for no end date."
                        >
                          <DatePicker
                            id="up-lic-end"
                            value={licenceEnd}
                            onChange={setLicenceEnd}
                            placeholder="No end date"
                          />
                        </Field>
                      </div>

                      <div>
                        <p className="mb-2 text-sm font-medium text-fg">
                          Territory availability
                        </p>
                        <div className="grid gap-2 sm:grid-cols-3">
                          {[
                            { value: "worldwide", title: "Worldwide", description: "Available everywhere." },
                            { value: "allow", title: "Selected only", description: "Available only where listed." },
                            { value: "block", title: "Worldwide except", description: "Blocked where listed." },
                          ].map((option) => (
                            <RadioCard
                              key={option.value}
                              name="territory"
                              value={option.value}
                              checked={territoryMode === option.value}
                              onChange={(value) =>
                                setTerritoryMode(value as typeof territoryMode)
                              }
                              title={option.title}
                              description={option.description}
                            />
                          ))}
                        </div>

                        {territoryMode === "allow" ? (
                          <div className="mt-3">
                            <MultiSelect
                              options={COUNTRIES}
                              value={permittedCountries}
                              onChange={setPermittedCountries}
                              placeholder="Select permitted countries"
                            />
                          </div>
                        ) : null}
                        {territoryMode === "block" ? (
                          <div className="mt-3">
                            <MultiSelect
                              options={COUNTRIES}
                              value={blockedCountries}
                              onChange={setBlockedCountries}
                              placeholder="Select blocked countries"
                            />
                          </div>
                        ) : null}
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field
                          label="Age classification"
                          htmlFor="up-rating"
                          required
                          hint="18 holds the video back from public view before publishing."
                        >
                          <Select
                            id="up-rating"
                            value={ageRating}
                            onChange={(event) => setAgeRating(event.target.value as AgeRating)}
                          >
                            {(["U", "PG", "12", "15", "18"] as AgeRating[]).map((rating) => (
                              <option key={rating} value={rating}>
                                {ageRatingLabel(rating)}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field
                          label="Content labels"
                          hint="Any label routes the video to review."
                        >
                          <MultiSelect
                            options={CONTENT_LABELS}
                            value={contentLabels}
                            onChange={setContentLabels}
                            placeholder="None"
                            allLabel="No labels"
                          />
                        </Field>
                      </div>
                    </>
                  ) : null}

                  {/* ----------------------- Publishing ---------------------- */}
                  {STEPS[step].id === "publishing" ? (
                    <>
                      <div>
                        <p className="mb-2 text-sm font-medium text-fg">
                          Publishing status
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {[
                            { value: "draft", title: "Draft", description: "Only you can see it." },
                            { value: "private", title: "Private", description: "Visible to you and invited viewers." },
                            { value: "unlisted", title: "Unlisted", description: "Anyone with the link can watch." },
                            { value: "scheduled", title: "Scheduled", description: "Publishes automatically at a set time." },
                            { value: "published", title: "Publish now", description: "Live in the catalogue immediately." },
                            { value: "archived", title: "Archived", description: "Kept, but removed from the catalogue." },
                          ].map((option) => (
                            <RadioCard
                              key={option.value}
                              name="status"
                              value={option.value}
                              checked={status === option.value}
                              onChange={(value) => setStatus(value as ContentStatus)}
                              title={option.title}
                              description={option.description}
                            />
                          ))}
                        </div>

                        {status === "scheduled" ? (
                          <div className="mt-3 max-w-sm">
                            <Field label="Publish at" htmlFor="up-schedule">
                              <DatePicker
                                id="up-schedule"
                                value={scheduledFor}
                                onChange={setScheduledFor}
                                withTime
                              />
                            </Field>
                          </div>
                        ) : null}
                      </div>

                      <div className="border-t border-border pt-5">
                        <p className="text-sm font-medium text-fg">Monetisation Model</p>
                          <p className="mt-1 text-xs text-fg-muted">
                            Choose how this video is distributed and monetised.
                          </p>
                          <div className="mt-3 grid gap-2 sm:grid-cols-2">
                            {/* Option 1: Standard Distribution */}
                            <label
                                className={cn(
                                  "flex cursor-pointer gap-2.5 rounded border p-3 transition-colors",
                                  !isRentBuyActive
                                    ? "border-accent bg-accent/[0.07]"
                                    : "border-border bg-surface-2 hover:border-border-strong",
                                )}
                              >
                                <input
                                  type="radio"
                                  name="monetisation-model"
                                  checked={!isRentBuyActive}
                                  onChange={() => setIsRentBuyActive(false)}
                                  className="mt-0.5 size-4 shrink-0 border border-border-strong bg-surface accent-[rgb(var(--nx-accent))]"
                                />
                                <span className="min-w-0">
                                  <span className="block text-sm font-medium text-fg">
                                    Standard Distribution
                                  </span>
                                  <span className="mt-0.5 block text-xs text-fg-muted">
                                    {isEndUser
                                      ? "Free for everyone. Posts from a personal account don't earn money."
                                      : "Free for everyone with Ads, Ad-free for Premium users. You earn revenue from both."}
                                  </span>
                                </span>
                            </label>

                            {/* Option 2: Direct Sale (Rent/Buy) */}
                            {!isEndUser ? (
                              <label
                                className={cn(
                                  "flex gap-2.5 rounded border p-3 transition-colors relative",
                                  isRentBuyActive
                                    ? "border-accent bg-accent/[0.07]"
                                    : "border-border bg-surface-2",
                                  !hasPaidBusinessPlan ? "opacity-60 cursor-not-allowed" : "cursor-pointer hover:border-border-strong"
                                )}
                              >
                                <input
                                  type="radio"
                                  name="monetisation-model"
                                  checked={isRentBuyActive}
                                  disabled={!hasPaidBusinessPlan}
                                  onChange={() => {
                                    if (hasPaidBusinessPlan) {
                                      setIsRentBuyActive(true);
                                    }
                                  }}
                                  className="mt-0.5 size-4 shrink-0 border border-border-strong bg-surface accent-[rgb(var(--nx-accent))]"
                                />
                                <span className="min-w-0">
                                  <span className="flex items-center gap-2 text-sm font-medium text-fg">
                                    Direct Sale (Rent / Buy)
                                    {!hasPaidBusinessPlan && <IconLock className="size-4 text-fg-muted" />}
                                  </span>
                                  <span className="mt-0.5 block text-xs text-fg-muted">
                                    Set a one-time price or rental fee for this video.
                                  </span>
                                  {!hasPaidBusinessPlan && (
                                     <Button size="xs" variant="secondary" className="mt-2 block" onClick={(e) => { e.preventDefault(); router.push('/plans'); }}>Upgrade to Business to sell directly</Button>
                                  )}
                                </span>
                              </label>
                            ) : null}
                          </div>

                          {isRentBuyActive && (
                            <div className="mt-4 grid gap-4 sm:grid-cols-2">
                              <Field label="Rent price (AUD)" htmlFor="rentPrice" hint="Price for 48-hour access.">
                                <Input type="number" id="rentPrice" min="0" step="0.01" value={rentPriceStr} onChange={e => setRentPriceStr(e.target.value)} placeholder="4.99" />
                              </Field>
                              <Field label="Buy price (AUD)" htmlFor="buyPrice" hint="Price for lifetime access.">
                                <Input type="number" id="buyPrice" min="0" step="0.01" value={buyPriceStr} onChange={e => setBuyPriceStr(e.target.value)} placeholder="14.99" />
                              </Field>
                            </div>
                          )}
                        </div>

                      <div className="border-t border-border pt-5">
                        <Switch
                          checked={sponsored}
                          onCheckedChange={setSponsored}
                          label="This video contains paid promotion"
                          description="Required by policy. Sponsored videos are labelled and routed to review."
                        />
                        {sponsored ? (
                          <div className="mt-3 max-w-sm">
                            <Field label="Sponsor name" htmlFor="sponsor">
                              <Input
                                id="sponsor"
                                value={sponsorName}
                                onChange={(event) => setSponsorName(event.target.value)}
                                placeholder="Kestrel Rigs"
                              />
                            </Field>
                          </div>
                        ) : null}
                      </div>

                      {!isEndUser ? (
                      <div className="border-t border-border pt-5">
                        <p className="text-sm font-medium text-fg">
                          Commerce link (optional)
                        </p>
                        <p className="mt-1 text-xs text-fg-muted">
                          Adds a “Shop this video” card during playback, linked to a
                          Mart product.
                        </p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <Field label="Product name" htmlFor="commerce-name">
                            <Input
                              id="commerce-name"
                              value={commerceProduct}
                              onChange={(event) => setCommerceProduct(event.target.value)}
                              placeholder="SirulUltra 1.33x adapter"
                              sizeVariant="sm"
                            />
                          </Field>
                          <Field label="Price ($)" htmlFor="commerce-price">
                            <Input
                              id="commerce-price"
                              value={commercePrice}
                              onChange={(event) => setCommercePrice(event.target.value)}
                              sizeVariant="sm"
                              inputMode="decimal"
                            />
                          </Field>
                        </div>
                      </div>
                      ) : null}

                      <div className="border-t border-border pt-5">
                        <p className="text-sm font-medium text-fg">Organise</p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <Field label="Add to playlists">
                            <MultiSelect
                              options={playlists.map((playlist) => ({
                                value: playlist.id,
                                label: playlist.title,
                              }))}
                              value={playlistIds}
                              onChange={setPlaylistIds}
                              placeholder="None"
                              allLabel="Not in a playlist"
                            />
                          </Field>
                          <Field label="Series" htmlFor="series">
                            <Select
                              id="series"
                              value={seriesId}
                              onChange={(event) => setSeriesId(event.target.value)}
                            >
                              <option value="">Not part of a series</option>
                              {series.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.title}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          {seriesId ? (
                            <div className="grid grid-cols-2 gap-3">
                              <Field label="Season" htmlFor="season">
                                <Input
                                  id="season"
                                  value={seasonNumber}
                                  onChange={(e) => setSeasonNumber(e.target.value)}
                                  inputMode="numeric"
                                  sizeVariant="sm"
                                />
                              </Field>
                              <Field label="Episode" htmlFor="episode">
                                <Input
                                  id="episode"
                                  value={episodeNumber}
                                  onChange={(e) => setEpisodeNumber(e.target.value)}
                                  inputMode="numeric"
                                  sizeVariant="sm"
                                />
                              </Field>
                            </div>
                          ) : null}
                        </div>
                      </div>

                    </>
                  ) : null}
                </CardBody>
              </Card>

              <div className="mt-4 flex items-center justify-between gap-3">
                <Button
                  variant="ghost"
                  onClick={() => setStep((current) => Math.max(0, current - 1))}
                  disabled={step === 0}
                >
                  Back
                </Button>
                <div className="flex gap-2">
                  {step === STEPS.length - 1 ? (
                    <Button
                      variant="primary"
                      onClick={submit}
                      loading={publishDraft.isPending}
                    >
                      {status === "published" ? "Publish" : `Save as ${status}`}
                    </Button>
                  ) : (
                    <Button variant="primary" onClick={goNext} disabled={!canContinue}>
                      Continue
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}

/* ---------------------------- Upload progress ----------------------------- */

function UploadProgress({
  session,
  onPause,
  onResume,
  onCancel,
  resumable = true,
}: {
  session: UploadSession;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  /** False for a real upload (a single real PUT, no chunk-level resume tracking exists
   * yet — see docs/DEVELOPMENT-PLAN.md's P2 entry) — hides pause/resume/retry controls
   * that would otherwise imply a capability that isn't real yet. */
  resumable?: boolean;
}) {
  const percent = (session.uploadedBytes / session.fileSizeBytes) * 100;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface-2 p-4">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-full",
            session.phase === "failed"
              ? "bg-danger/15 text-danger"
              : session.phase === "complete"
                ? "bg-success/15 text-success"
                : "bg-accent-soft text-accent",
          )}
        >
          {session.phase === "failed" ? (
            <IconAlertTriangle className="size-5" />
          ) : session.phase === "complete" ? (
            <IconCheck className="size-5" />
          ) : (
            <IconCloudUpload className="size-5" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-fg">{session.fileName}</p>
          <p className="mt-0.5 text-xs text-fg-muted nx-tnum">
            {formatBytes(session.uploadedBytes)} of {formatBytes(session.fileSizeBytes)}
            {resumable ? ` · chunk ${session.chunkIndex}/${session.totalChunks}` : ""}
          </p>
        </div>

        <div className="flex gap-2">
          {resumable && session.phase === "uploading" ? (
            <Button variant="secondary" size="sm" onClick={onPause}>
              <IconPlayerPause />
              Pause
            </Button>
          ) : null}
          {resumable && session.phase === "paused" ? (
            <Button variant="primary" size="sm" onClick={onResume}>
              <IconPlayerPlay />
              Resume
            </Button>
          ) : null}
          {resumable && session.phase === "failed" ? (
            <Button variant="primary" size="sm" onClick={onResume}>
              <IconRefresh />
              Retry from chunk {session.chunkIndex}
            </Button>
          ) : null}
          {session.phase !== "complete" ? (
            <Button variant="ghost" size="sm" onClick={onCancel}>
              {session.phase === "failed" && !resumable ? "Choose a file again" : "Cancel"}
            </Button>
          ) : null}
        </div>
      </div>

      <ProgressBar
        value={percent}
        tone={
          session.phase === "failed"
            ? "danger"
            : session.phase === "complete"
              ? "success"
              : "accent"
        }
        striped={session.phase === "processing"}
        label={
          session.phase === "uploading"
            ? "Uploading"
            : session.phase === "paused"
              ? "Paused"
              : session.phase === "failed"
                ? "Upload interrupted"
                : session.phase === "processing"
                  ? "Finishing up"
                  : "Upload complete"
        }
        valueLabel={`${percent.toFixed(0)}%`}
      />

      {session.error ? (
        <p className="flex items-start gap-2 rounded border border-danger/30 bg-danger/10 p-3 text-xs leading-relaxed text-fg-muted">
          <IconAlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
          {session.error}
        </p>
      ) : null}

      {session.phase === "complete" ? (
        <p className="flex items-start gap-2 rounded border border-success/30 bg-success/10 p-3 text-xs leading-relaxed text-fg-muted">
          <IconCheck className="mt-0.5 size-4 shrink-0 text-success" />
          Transfer finished. Continue to the details.
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------ Bulk import ------------------------------- */

function BulkImportPanel({ channelId, isRealChannel }: { channelId: string; isRealChannel: boolean }) {
  const [started, setStarted] = React.useState(false);
  const [realRows, setRealRows] = React.useState<BulkImportRow[] | null>(null);
  const { data: mockRows = [], isLoading: isMockLoading } = useBulkImport(started && !isRealChannel);
  const parseManifest = useParseBulkImport();
  const commitImport = useCommitBulkImport();
  const rows = isRealChannel ? realRows ?? [] : mockRows;
  const isLoading = isRealChannel ? false : isMockLoading;
  const { toast } = useToast();
  const [selected, setSelected] = React.useState<string[]>([]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const columns: Array<Column<BulkImportRow>> = [
    {
      key: "file",
      header: "File",
      sortValue: (row) => row.fileName,
      cell: (row) => (
        <span className="font-mono text-xs text-fg-muted">{row.fileName}</span>
      ),
    },
    {
      key: "title",
      header: "Title",
      sortValue: (row) => row.title,
      cell: (row) => <span className="font-medium text-fg">{row.title}</span>,
    },
    {
      key: "type",
      header: "Type",
      secondary: true,
      sortValue: (row) => row.contentType,
      cell: (row) => (
        <Badge tone="neutral" size="sm">
          {CONTENT_TYPE_LABELS[row.contentType]}
        </Badge>
      ),
    },
    {
      key: "language",
      header: "Language",
      secondary: true,
      sortValue: (row) => row.language,
      cell: (row) => row.language,
    },
    {
      key: "rating",
      header: "Rating",
      secondary: true,
      cell: (row) => <Badge tone="outline" size="sm">{ageRatingLabel(row.ageRating)}</Badge>,
    },
    {
      key: "access",
      header: "Access",
      secondary: true,
      cell: (row) => row.accessModel,
    },
    {
      key: "status",
      header: "Validation",
      sortValue: (row) => row.status,
      cell: (row) => (
        <div>
          <Badge
            tone={
              row.status === "ready"
                ? "published"
                : row.status === "warning"
                  ? "pending"
                  : "rejected"
            }
            size="sm"
          >
            {row.status}
          </Badge>
          {row.message ? (
            <p className="mt-1 max-w-xs text-2xs leading-snug text-fg-subtle">
              {row.message}
            </p>
          ) : null}
        </div>
      ),
    },
  ];

  if (!started) {
    return (
      <Card>
        <CardHeader
          title="Bulk upload & metadata import"
          description="For distributors and enterprise accounts. Upload a CSV manifest and validate every row before staging them as drafts."
        />
        <CardBody>
          <div className="rounded-lg border-2 border-dashed border-border bg-surface-2 px-6 py-12 text-center">
            <IconTable className="mx-auto size-9 text-fg-subtle" />
            <p className="mt-3 font-display text-base font-semibold text-fg">
              Import a metadata manifest
            </p>
            <p className="mt-1 text-sm text-fg-muted">
              {isRealChannel
                ? "CSV with a header row: fileName, title, contentType, language, releaseDate, ageRating, accessModel."
                : "CSV, TSV or Media Manifest XML. Rows are validated against your rights schedule before anything publishes."}
            </p>
            {isRealChannel ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    try {
                      const parsed = await parseManifest.mutateAsync(file);
                      setRealRows(parsed);
                      setStarted(true);
                    } catch (err) {
                      toast({
                        title: "Couldn't parse the manifest",
                        description: err instanceof Error ? err.message : "Something went wrong.",
                        tone: "error",
                      });
                    }
                  }}
                />
                <Button
                  variant="primary"
                  className="mt-5"
                  loading={parseManifest.isPending}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Upload a CSV manifest
                </Button>
              </>
            ) : (
              <Button variant="primary" className="mt-5" onClick={() => setStarted(true)}>
                Load a sample manifest
              </Button>
            )}
          </div>
        </CardBody>
      </Card>
    );
  }

  const ready = rows.filter((row) => row.status !== "error");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-fg nx-tnum">
            {rows.length} rows · {ready.length} importable ·{" "}
            {rows.length - ready.length} blocked
          </p>
          <p className="mt-0.5 text-xs text-fg-subtle">
            Fix errors in the manifest, or edit rows inline before importing.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStarted(false);
              setRealRows(null);
              setSelected([]);
            }}
          >
            Load a different manifest
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={ready.length === 0}
            loading={commitImport.isPending}
            onClick={async () => {
              const toImport = selected.length
                ? rows.filter((row) => selected.includes(row.id))
                : ready;
              if (!isRealChannel) {
                toast({
                  title: `${toImport.length} titles queued`,
                  description: "Mock import — rows would be created as drafts for review.",
                });
                return;
              }
              try {
                const { staged } = await commitImport.mutateAsync({ channelId, rows: toImport });
                toast({
                  title: `${staged} draft${staged === 1 ? "" : "s"} created`,
                  description: "Find them in Content, ready to finish and publish.",
                });
                setStarted(false);
                setRealRows(null);
                setSelected([]);
              } catch (err) {
                toast({
                  title: "Couldn't import the manifest",
                  description: err instanceof Error ? err.message : "Something went wrong.",
                  tone: "error",
                });
              }
            }}
          >
            Import {selected.length || ready.length} rows
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-fg-muted">Validating manifest…</p>
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          selectable
          selected={selected}
          onSelectedChange={setSelected}
          pageSize={12}
          caption="Bulk import validation"
        />
      )}
    </div>
  );
}

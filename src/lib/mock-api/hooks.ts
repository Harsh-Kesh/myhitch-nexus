"use client";

import * as React from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { usePlaybackPreference } from "@/lib/playback-preferences";
import * as api from "./index";
import type {
  AnalyticsRange,
  BulkImportRow,
  Campaign,
  Category,
  Channel,
  Comment,
  LiveEvent,
  MediaKind,
  ModerationAction,
  ModerationItem,
  Organisation,
  PlatformConfigTables,
  SearchFilters,
  User,
  Video,
  VideoDraft,
  ViewerPlaylist,
} from "./types";

/**
 * Query keys are namespaced by resource so a mutation can invalidate exactly
 * what it affects — e.g. actioning a moderation item refreshes the queue, the
 * audit log and the affected video without touching anything else.
 */
export const qk = {
  featured: ["featured"] as const,
  search: (filters: SearchFilters) => ["search", filters] as const,
  video: (id: string) => ["video", id] as const,
  related: (id: string) => ["related", id] as const,
  categories: ["categories"] as const,
  category: (slug: string) => ["category", slug] as const,
  channel: (id: string) => ["channel", id] as const,
  channels: ["channels"] as const,
  channelVideos: (id: string, all?: boolean) => ["channel-videos", id, all] as const,
  following: ["following"] as const,
  entitlement: (videoId: string) => ["entitlement", videoId] as const,
  requestCountry: ["request-country"] as const,
  comments: (videoId: string) => ["comments", videoId] as const,
  moderationComments: (channelId: string) => ["moderation-comments", channelId] as const,
  myRating: (videoId: string) => ["my-rating", videoId] as const,
  watchlist: ["watchlist"] as const,
  // profileId included in every one of these three keys — see useActiveProfileId's own
  // comment for why: none of this data means the same thing for two different profiles
  // on the same account, so the query key has to say which profile it's for.
  myPlaylists: (videoId?: string, profileId?: string | null) => ["my-playlists", videoId, profileId ?? null] as const,
  playlistDetail: (id: string) => ["playlist-detail", id] as const,
  continueWatching: (profileId?: string | null) => ["continue-watching", profileId ?? null] as const,
  watchProgress: (videoId: string, profileId?: string | null) => ["watch-progress", videoId, profileId ?? null] as const,
  liveEvents: (status?: LiveEvent["status"]) => ["live-events", status] as const,
  liveEvent: (id: string) => ["live-event", id] as const,
  channelLive: (id: string) => ["channel-live", id] as const,
  chat: (id: string) => ["chat", id] as const,
  polls: (id: string) => ["polls", id] as const,
  upload: (id: string) => ["upload", id] as const,
  thumbnails: (id: string) => ["thumbnails", id] as const,
  bulkImport: ["bulk-import"] as const,
  playlists: (channelId: string) => ["playlists", channelId] as const,
  playlist: (id: string) => ["playlist", id] as const,
  series: (channelId?: string) => ["series", channelId] as const,
  seriesDetail: (seriesId: string) => ["series-detail", seriesId] as const,
  analytics: (channelId: string, range: AnalyticsRange) =>
    ["analytics", channelId, range] as const,
  revenue: (channelId: string) => ["revenue", channelId] as const,
  campaigns: (advertiserId?: string) => ["campaigns", advertiserId] as const,
  campaign: (id: string) => ["campaign", id] as const,
  campaignSeries: (id: string) => ["campaign-series", id] as const,
  leads: (channelId: string) => ["leads", channelId] as const,
  productLinks: (channelId: string) => ["product-links", channelId] as const,
  videoProductLinks: (videoId: string) => ["video-product-links", videoId] as const,
  adminSummary: ["admin-summary"] as const,
  adminFinance: ["admin-finance"] as const,
  moderationQueue: (queue?: ModerationItem["queue"]) => ["moderation-queue", queue] as const,
  auditLog: (filters?: Record<string, unknown>) => ["audit-log", filters] as const,
  adminUsers: ["admin-users"] as const,
  organisations: ["organisations"] as const,
  cases: ["cases"] as const,
  config: ["platform-config"] as const,
  user: ["current-user"] as const,
  purchases: ["purchases"] as const,
  subscriptions: ["subscriptions"] as const,
  planPurchases: ["plan-purchases"] as const,
  notifications: ["notifications"] as const,
  myMagazineArticles: ["my-magazine-articles"] as const,
  magazineArticle: (id: string) => ["magazine-article", id] as const,
  mySponsorshipListings: ["my-sponsorship-listings"] as const,
  sponsorshipListing: (id: string) => ["sponsorship-listing", id] as const,
  organizationVerification: (organizationId: string) => ["organization-verification", organizationId] as const,
  verificationDocuments: (organizationId: string) => ["verification-documents", organizationId] as const,
};

type Opts<T> = Omit<UseQueryOptions<T, Error, T>, "queryKey" | "queryFn">;

/* ----------------------------- Discovery ------------------------------- */

export const useFeaturedContent = () =>
  useQuery({ queryKey: qk.featured, queryFn: api.getFeaturedContent });

export const useSearchVideos = (filters: SearchFilters, opts?: Opts<Awaited<ReturnType<typeof api.searchVideos>>>) =>
  useQuery({
    queryKey: qk.search(filters),
    queryFn: () => api.searchVideos(filters),
    ...opts,
  });

export const useVideo = (id: string) =>
  useQuery({ queryKey: qk.video(id), queryFn: () => api.getVideo(id), enabled: Boolean(id) });

/** Starts reading a video's page while someone is still pointing at its card, so it is ready
 * when they click. A mouse passing over a row of cards asks for nothing: it has to rest. */
export function useReadyVideo(id: string, off = false) {
  const client = useQueryClient();
  const [saveData] = usePlaybackPreference("dataSaver");
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  if (off || saveData) return {};

  const start = () => {
    void client.prefetchQuery({ queryKey: qk.video(id), queryFn: () => api.getVideo(id), staleTime: 30_000 });
    if (api.looksLikeRealId(id)) {
      void client.prefetchQuery({
        queryKey: qk.entitlement(id),
        queryFn: () => api.getEntitlement("", id),
        staleTime: 30_000,
      });
    }
  };
  return {
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType === "mouse") timer.current = setTimeout(start, 120);
    },
    onPointerLeave: () => clearTimeout(timer.current),
    onPointerDown: start,
  };
}

export const useRelatedVideos = (id: string) =>
  useQuery({
    queryKey: qk.related(id),
    queryFn: () => api.getRelatedVideos(id),
    enabled: Boolean(id),
  });

export const useCategories = () =>
  useQuery({ queryKey: qk.categories, queryFn: api.getCategories });

export const useCategory = (slug: string) =>
  useQuery({ queryKey: qk.category(slug), queryFn: () => api.getCategory(slug) });

/* ------------------------------ Channels -------------------------------- */

export const useChannel = (id: string) =>
  useQuery({ queryKey: qk.channel(id), queryFn: () => api.getChannel(id), enabled: Boolean(id) });

export const useChannels = () =>
  useQuery({ queryKey: qk.channels, queryFn: api.getChannels });

export function useUpdateChannel(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Channel>) => api.updateChannel(id, patch),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.channel(id) });
      client.invalidateQueries({ queryKey: qk.channels });
    },
  });
}

export const useChannelVideos = (channelId: string, includeUnpublished = false) =>
  useQuery({
    queryKey: qk.channelVideos(channelId, includeUnpublished),
    queryFn: () => api.getChannelVideos(channelId, { includeUnpublished }),
    enabled: Boolean(channelId),
  });

/** sourceVideoId: on a title's page, that title (the earnings pool counts follows per title). */
export function useToggleFollow(sourceVideoId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => api.toggleFollow(channelId, sourceVideoId),
    // Optimistic so the follow button and the channel's own follower count
    // (a separate query, qk.channel — not covered by invalidating qk.following)
    // update instantly instead of waiting on a round trip + refetch.
    onMutate: async (channelId: string) => {
      const followingKey = [...qk.following, channelId];
      await client.cancelQueries({ queryKey: followingKey });
      await client.cancelQueries({ queryKey: qk.channel(channelId) });
      const previousFollowing = client.getQueryData<boolean>(followingKey);
      const previousChannel = client.getQueryData<Channel>(qk.channel(channelId));
      const nextFollowing = !previousFollowing;
      client.setQueryData(followingKey, nextFollowing);
      if (previousChannel) {
        client.setQueryData(qk.channel(channelId), {
          ...previousChannel,
          followers: previousChannel.followers + (nextFollowing ? 1 : -1),
        });
      }
      return { previousFollowing, previousChannel };
    },
    onError: (_err, channelId, context) => {
      if (!context) return;
      client.setQueryData([...qk.following, channelId], context.previousFollowing);
      if (context.previousChannel) client.setQueryData(qk.channel(channelId), context.previousChannel);
    },
    onSettled: (_data, _err, channelId) => {
      client.invalidateQueries({ queryKey: qk.following });
      client.invalidateQueries({ queryKey: qk.featured });
      client.invalidateQueries({ queryKey: qk.channel(channelId) });
    },
  });
}

export const useIsFollowing = (channelId: string) =>
  useQuery({
    queryKey: [...qk.following, channelId],
    queryFn: () => api.isFollowing(channelId),
    enabled: Boolean(channelId),
  });

/* ---------------------------- Entitlement ------------------------------- */

// userId defaults to the mock viewer id — real callers pass the real signed-in
// account's id (video-client.tsx does, from useCurrentUser()) so a real video's
// entitlement check in mock-api/index.ts's getEntitlement() actually queries against
// the right account instead of a hardcoded mock id that can never own anything real.
// `ready` defaults to true for every other caller of this hook; video-client.tsx passes
// `!isCurrentUserLoading` so this never fires (and caches) with the default userId
// before the real one is known — qk.entitlement() doesn't key on userId, so a query
// that already ran with the wrong id wouldn't otherwise refetch once the real one
// arrives (the same hydration-ordering gap admin-shell.tsx hit — see its own comment).
export const useEntitlement = (videoId: string, userId = "usr_viewer", ready = true) =>
  useQuery({
    queryKey: qk.entitlement(videoId),
    queryFn: () => api.getEntitlement(userId, videoId),
    // A real video's answer comes from the server, which knows who is asking already.
    enabled: Boolean(videoId) && (ready || api.looksLikeRealId(videoId)),
  });

export const useRequestCountry = () =>
  useQuery({ queryKey: qk.requestCountry, queryFn: api.getRequestCountry });

export function useSetRequestCountry() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.setRequestCountry,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.requestCountry });
      client.invalidateQueries({ queryKey: ["entitlement"] });
    },
  });
}


export function useCheckout() {
  return useMutation({
    mutationFn: ({ videoId, kind }: { videoId: string; kind: "buy" | "rent" | "ppv" }) => 
      api.startCheckout(videoId, kind),
  });
}

export function useStartSubscription() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      plan,
      interval,
    }: {
      plan: "premium" | "family" | "business";
      interval?: "month" | "year";
    }) => api.startSubscription(plan, interval),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.subscriptions });
      client.invalidateQueries({ queryKey: ["entitlement"] });
    },
  });
}

/* ------------------------------ Playback -------------------------------- */

export const useWatchProgress = (videoId: string) => {
  const profileId = useActiveProfileId();
  const signedIn = useIsSignedIn();
  return useQuery({
    queryKey: qk.watchProgress(videoId, profileId),
    queryFn: () => api.getWatchProgress(videoId),
    enabled: Boolean(videoId) && signedIn,
  });
};

export const useContinueWatching = () => {
  const profileId = useActiveProfileId();
  const signedIn = useIsSignedIn();
  return useQuery({
    queryKey: qk.continueWatching(profileId),
    queryFn: api.getContinueWatching,
    enabled: signedIn,
  });
};

/** The link an uploaded title plays from. It lasts at least two hours, so it's asked for once a visit. */
export function useMediaSource(video: Video | null | undefined, allowed: boolean) {
  const profileId = useActiveProfileId();
  const enabled = Boolean(allowed && video?.uploaded);
  const query = useQuery({
    queryKey: ["media-source", video?.id, profileId],
    queryFn: () => api.getMediaSource(video!),
    enabled,
    staleTime: 60 * 60_000,
    gcTime: 60 * 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  return {
    url: enabled ? (query.data ?? null) : null,
    pending: enabled && query.isPending,
    failed: enabled && query.isError,
    renew: () => void query.refetch(),
  };
}

export function useClearWatchHistory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.clearWatchHistory,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["continue-watching"] });
      client.invalidateQueries({ queryKey: ["progress"] });
      client.invalidateQueries({ queryKey: qk.featured });
    },
  });
}

export const useSignedInDevices = () => {
  const signedIn = useIsSignedIn();
  return useQuery({ queryKey: ["signed-in-devices"], queryFn: api.getSignedInDevices, enabled: signedIn });
};

export function useSignOutDevice() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id?: string) => api.signOutDevice(id),
    onSuccess: () => client.invalidateQueries({ queryKey: ["signed-in-devices"] }),
  });
}

export function useSetAccountPicture() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.setAccountPicture,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.user }),
  });
}

export function useDeleteVideo() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.deleteVideo,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["channel-videos"] });
      client.invalidateQueries({ queryKey: ["video"] });
    },
  });
}

export function useSaveWatchProgress() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      videoId,
      position,
      duration,
    }: {
      videoId: string;
      position: number;
      duration: number;
    }) => api.saveWatchProgress(videoId, position, duration),
    // Only when this ping just counted a real view (see saveWatchProgress's own
    // comment) — not on every position update a playing video sends, which would
    // otherwise refetch the video query every few seconds for no reason.
    onSuccess: (data, variables) => {
      if (data.viewCounted) client.invalidateQueries({ queryKey: qk.video(variables.videoId) });
    },
  });
}

/* ------------------------------- Social --------------------------------- */

export const useComments = (videoId: string) =>
  useQuery({
    queryKey: qk.comments(videoId),
    queryFn: () => api.getComments(videoId),
    enabled: Boolean(videoId),
  });

export function usePostComment(videoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.postComment(videoId, body),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.comments(videoId) }),
  });
}

export function useReplyToComment(videoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, body }: { commentId: string; body: string }) =>
      api.replyToComment(commentId, body),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.comments(videoId) }),
  });
}

export function useToggleCommentLike(videoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) => api.toggleCommentLike(videoId, commentId),
    // Optimistic, same reasoning as useToggleWatchlist above — waiting on the round trip
    // for a like button makes it feel broken, not just slow. Patches both a top-level
    // comment and one nested in `replies`, since a like can target either.
    onMutate: async (commentId: string) => {
      await client.cancelQueries({ queryKey: qk.comments(videoId) });
      const previous = client.getQueryData<Comment[]>(qk.comments(videoId));
      const flip = (c: Comment) =>
        c.id === commentId
          ? { ...c, likedByMe: !c.likedByMe, likes: c.likes + (c.likedByMe ? -1 : 1) }
          : c;
      client.setQueryData<Comment[]>(qk.comments(videoId), (current = []) =>
        current.map((c) => ({ ...flip(c), replies: c.replies.map((r) => flip(r as Comment)) })),
      );
      return { previous };
    },
    onError: (_err, _commentId, context) => {
      if (context?.previous) client.setQueryData(qk.comments(videoId), context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: qk.comments(videoId) }),
  });
}

export const useModerationComments = (channelId: string) =>
  useQuery({
    queryKey: qk.moderationComments(channelId),
    queryFn: () => api.getModerationComments(channelId),
    enabled: Boolean(channelId),
  });

export function useModerateComment(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      commentId,
      action,
    }: {
      commentId: string;
      action: "publish" | "hold" | "remove" | "pin" | "heart";
    }) => api.moderateComment(commentId, action),
    onMutate: async ({ commentId, action }) => {
      await client.cancelQueries({ queryKey: qk.moderationComments(channelId) });
      await client.cancelQueries({ queryKey: ["comments"] });

      const previousModerationComments = client.getQueryData<Comment[]>(
        qk.moderationComments(channelId),
      );

      if (previousModerationComments) {
        client.setQueryData<Comment[]>(
          qk.moderationComments(channelId),
          previousModerationComments.map((item: Comment) => {
            if (item.id === commentId) {
              const updated = { ...item };
              if (action === "publish") updated.status = "published";
              if (action === "hold") updated.status = "held";
              if (action === "remove") updated.status = "removed";
              if (action === "pin") updated.pinned = !updated.pinned;
              if (action === "heart") updated.heartedByCreator = !updated.heartedByCreator;
              return updated;
            }
            return item;
          }),
        );
      }

      client.setQueriesData<Comment[]>({ queryKey: ["comments"] }, (oldComments) => {
        if (!oldComments) return oldComments;
        return oldComments.map((item: Comment) => {
          if (item.id === commentId) {
            const updated = { ...item };
            if (action === "publish") updated.status = "published";
            if (action === "hold") updated.status = "held";
            if (action === "remove") updated.status = "removed";
            if (action === "pin") updated.pinned = !updated.pinned;
            if (action === "heart") updated.heartedByCreator = !updated.heartedByCreator;
            return updated;
          }
          return item;
        });
      });

      return { previousModerationComments };
    },
    onError: (_err, _variables, context) => {
      if (context?.previousModerationComments) {
        client.setQueryData(
          qk.moderationComments(channelId),
          context.previousModerationComments,
        );
      }
    },
    onSettled: () => {
      client.invalidateQueries({ queryKey: qk.moderationComments(channelId) });
      client.invalidateQueries({ queryKey: ["comments"] });
    },
  });
}

export const useMyRating = (videoId: string) => {
  const signedIn = useIsSignedIn();
  return useQuery({
    queryKey: qk.myRating(videoId),
    queryFn: () => api.getMyRating(videoId),
    enabled: Boolean(videoId) && signedIn,
  });
};

export function useRateVideo(videoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (stars: 1 | 2 | 3 | 4 | 5) => api.rateVideo(videoId, stars),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.myRating(videoId) });
      client.invalidateQueries({ queryKey: qk.video(videoId) });
    },
  });
}

export function useLikeVideo(videoId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.likeVideo(videoId),
    onSuccess: (result) => {
      if (result) client.setQueryData(["video-liked", videoId], result.liked);
      void client.invalidateQueries({ queryKey: qk.video(videoId) });
    },
  });
}

/** Whether the signed-in account likes a real title. */
export const useVideoLiked = (videoId: string, signedIn: boolean) =>
  useQuery({
    queryKey: ["video-liked", videoId],
    queryFn: () => api.isVideoLiked(videoId),
    enabled: Boolean(videoId) && signedIn,
  });

export function useReportVideo(videoId: string) {
  return useMutation({
    mutationFn: ({ reason, details }: { reason: string; details?: string }) =>
      api.reportVideo(videoId, reason, details),
  });
}

export const useWatchlist = () => {
  const signedIn = useIsSignedIn();
  return useQuery({ queryKey: qk.watchlist, queryFn: api.getWatchlist, enabled: signedIn });
};

export function useToggleWatchlist() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.toggleWatchlist,
    // Optimistic — the quick-add button on a card and the main button on the video
    // page both derive "in watchlist" purely from membership in this cached list, so
    // flipping membership here updates them instantly instead of waiting on the
    // server round trip + refetch. The added placeholder only needs `id` to satisfy
    // that membership check; onSettled's invalidate replaces it with the real row
    // (with poster/title/etc.) as soon as the request completes.
    onMutate: async (videoId: string) => {
      await client.cancelQueries({ queryKey: qk.watchlist });
      const previous = client.getQueryData<Video[]>(qk.watchlist);
      client.setQueryData<Video[]>(qk.watchlist, (current = []) => {
        const exists = current.some((item) => item.id === videoId);
        if (exists) return current.filter((item) => item.id !== videoId);
        return [...current, { id: videoId } as unknown as Video];
      });
      return { previous };
    },
    onError: (_err, _videoId, context) => {
      if (context?.previous) client.setQueryData(qk.watchlist, context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: qk.watchlist }),
  });
}

/* ------------------------------ Playlists -------------------------------- */

// videoId, if given, adds a `containsVideo` flag per playlist (the "Save to playlist"
// modal's checkbox state) computed server-side in the same query.
export const useMyPlaylists = (videoId?: string) => {
  const profileId = useActiveProfileId();
  return useQuery({ queryKey: qk.myPlaylists(videoId, profileId), queryFn: () => api.getMyPlaylists(videoId) });
};

// Prefix-only key, used for invalidation — invalidateQueries matches by prefix, so this
// clears every useMyPlaylists() variant (with or without a videoId) in one call, not just
// the exact no-videoId form qk.myPlaylists() would otherwise pin to.
const MY_PLAYLISTS_PREFIX = ["my-playlists"] as const;

export const usePlaylistDetail = (playlistId: string) =>
  useQuery({
    queryKey: qk.playlistDetail(playlistId),
    queryFn: () => api.getPlaylistDetail(playlistId),
    enabled: Boolean(playlistId),
  });

export function useCreateMyPlaylist() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.createMyPlaylist,
    onSuccess: () => client.invalidateQueries({ queryKey: MY_PLAYLISTS_PREFIX }),
  });
}

export function useUpdateMyPlaylist(playlistId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Parameters<typeof api.updateMyPlaylist>[1]) => api.updateMyPlaylist(playlistId, patch),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: MY_PLAYLISTS_PREFIX });
      client.invalidateQueries({ queryKey: qk.playlistDetail(playlistId) });
    },
  });
}

export function useDeletePlaylist() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.deletePlaylist,
    onSuccess: () => client.invalidateQueries({ queryKey: MY_PLAYLISTS_PREFIX }),
  });
}

// Shared by add/remove below — the "Save to playlist" modal's checkbox otherwise only
// flips once the round trip completes, which reads as slow/unresponsive even though the
// request itself is fast. Patches the exact qk.myPlaylists(videoId) entry the modal reads
// (the one query scoped to this video, carrying `containsVideo`), same shape as
// useToggleWatchlist's optimistic update above.
function useOptimisticPlaylistToggle(nowIn: boolean) {
  const client = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    mutationFn: ({ playlistId, videoId }: { playlistId: string; videoId: string }) =>
      nowIn
        ? api.addVideoToPlaylist(playlistId, videoId)
        : api.removeVideoFromPlaylist(playlistId, videoId),
    onMutate: async ({ playlistId, videoId }) => {
      const key = qk.myPlaylists(videoId, profileId);
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<ViewerPlaylist[]>(key);
      client.setQueryData<ViewerPlaylist[]>(key, (current = []) =>
        current.map((p) =>
          p.id === playlistId
            ? { ...p, containsVideo: nowIn, videoCount: p.videoCount + (nowIn ? 1 : -1) }
            : p,
        ),
      );
      return { previous, key };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) client.setQueryData(context.key, context.previous);
    },
    onSettled: (_data, _err, { playlistId }) => {
      client.invalidateQueries({ queryKey: MY_PLAYLISTS_PREFIX });
      client.invalidateQueries({ queryKey: qk.playlistDetail(playlistId) });
    },
  });
}

export function useAddVideoToPlaylist() {
  return useOptimisticPlaylistToggle(true);
}

export function useRemoveVideoFromPlaylist() {
  return useOptimisticPlaylistToggle(false);
}

/* -------------------------------- Live ---------------------------------- */

export const useLiveEvents = (status?: LiveEvent["status"]) =>
  useQuery({ queryKey: qk.liveEvents(status), queryFn: () => api.getLiveEvents(status) });

export const useLiveEvent = (id: string) =>
  useQuery({
    queryKey: qk.liveEvent(id),
    queryFn: () => api.getLiveEvent(id),
    enabled: Boolean(id),
    // Going live, ending and slow mode are all the host's doing: viewers find out here.
    refetchInterval: (query) => (query.state.data?.status === "ended" ? false : 15_000),
  });

export const useChannelLiveEvents = (channelId: string) =>
  useQuery({
    queryKey: qk.channelLive(channelId),
    queryFn: () => api.getChannelLiveEvents(channelId),
    enabled: Boolean(channelId),
  });

export function useCreateLiveEvent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.createLiveEvent,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["live-events"] });
      client.invalidateQueries({ queryKey: ["channel-live"] });
    },
  });
}

export function useRegenerateStreamKey() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.regenerateStreamKey,
    onSuccess: () => client.invalidateQueries({ queryKey: ["live-event"] }),
  });
}

export function usePublishReplay() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.publishReplay,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["live-event"] });
      client.invalidateQueries({ queryKey: ["live-events"] });
      client.invalidateQueries({ queryKey: ["channel-videos"] });
      client.invalidateQueries({ queryKey: qk.auditLog() });
    },
  });
}

export function useStartLiveEvent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.startLiveEvent,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["live-event"] });
      client.invalidateQueries({ queryKey: ["live-events"] });
      client.invalidateQueries({ queryKey: ["channel-live"] });
    },
  });
}

export function useEndLiveEvent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.endLiveEvent,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["live-event"] });
      client.invalidateQueries({ queryKey: ["live-events"] });
    },
  });
}

export const useChatMessages = (eventId: string) =>
  useQuery({
    queryKey: qk.chat(eventId),
    queryFn: () => api.getChatMessages(eventId),
    enabled: Boolean(eventId),
    refetchInterval: api.looksLikeRealId(eventId) ? 4_000 : false,
  });

export function useSendChatMessage(eventId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.sendChatMessage(eventId, body),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.chat(eventId) }),
  });
}

export function useModerateChatMessage(eventId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      messageId,
      action,
    }: {
      messageId: string;
      action: "hold" | "remove" | "restore";
    }) => api.moderateChatMessage(eventId, messageId, action),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.chat(eventId) }),
  });
}

export const usePolls = (eventId: string) =>
  useQuery({
    queryKey: qk.polls(eventId),
    queryFn: () => api.getPolls(eventId),
    enabled: Boolean(eventId),
    refetchInterval: api.looksLikeRealId(eventId) ? 10_000 : false,
  });

export function useVotePoll(eventId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ pollId, optionId }: { pollId: string; optionId: string }) =>
      api.votePoll(eventId, pollId, optionId),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.polls(eventId) }),
  });
}

/* ------------------------------ Uploads --------------------------------- */

export const useThumbnailSuggestions = (sessionId: string) =>
  useQuery({
    queryKey: qk.thumbnails(sessionId),
    queryFn: () => api.getThumbnailSuggestions(sessionId),
    enabled: Boolean(sessionId),
  });

export const useBulkImport = (enabled: boolean) =>
  useQuery({ queryKey: qk.bulkImport, queryFn: () => api.validateBulkImport(), enabled });

/** Real CSV manifest parse — see bulkImport.ts. Returns the review rows; nothing is
 * written to the database until useCommitBulkImport(). */
export function useParseBulkImport() {
  return useMutation({
    mutationFn: (file: File) => api.parseBulkImportManifest(file),
  });
}

export function useCommitBulkImport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, rows }: { channelId: string; rows: BulkImportRow[] }) =>
      api.commitBulkImport(channelId, rows),
    onSuccess: () => client.invalidateQueries({ queryKey: ["channel-videos"] }),
  });
}

export function useCreateStudioUpload() {
  return useMutation({
    mutationFn: ({
      channelId,
      fileName,
      fileSizeBytes,
      kind,
    }: {
      channelId: string;
      fileName: string;
      fileSizeBytes: number;
      kind?: MediaKind;
    }) => api.createStudioUploadUrl(channelId, fileName, fileSizeBytes, kind),
  });
}

export function useUploadThumbnailFile() {
  return useMutation({
    mutationFn: ({ channelId, file }: { channelId: string; file: File }) => api.uploadThumbnailFile(channelId, file),
  });
}

export function useSuggestedThumbnails() {
  return useMutation({
    mutationFn: ({ channelId, masterAssetPath }: { channelId: string; masterAssetPath: string }) =>
      api.getSuggestedThumbnails(channelId, masterAssetPath),
  });
}

export function usePublishDraft() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: VideoDraft) => api.publishDraft(draft),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["channel-videos"] });
      client.invalidateQueries({ queryKey: ["moderation-queue"] });
      client.invalidateQueries({ queryKey: qk.adminSummary });
      client.invalidateQueries({ queryKey: qk.auditLog() });
      client.invalidateQueries({ queryKey: ["search"] });
    },
  });
}

export function useUpdateVideoStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ videoId, status }: { videoId: string; status: Parameters<typeof api.updateVideoStatus>[1] }) =>
      api.updateVideoStatus(videoId, status),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["channel-videos"] });
      client.invalidateQueries({ queryKey: ["video"] });
      client.invalidateQueries({ queryKey: qk.auditLog() });
    },
  });
}

export function useUpdateVideoDetails() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ videoId, patch }: { videoId: string; patch: api.VideoDetailsPatch }) =>
      api.updateVideoDetails(videoId, patch),
    onSuccess: (_data, { videoId }) => {
      client.invalidateQueries({ queryKey: ["channel-videos"] });
      client.invalidateQueries({ queryKey: qk.video(videoId) });
      client.invalidateQueries({ queryKey: ["search"] });
    },
  });
}

/* ---------------------------- Collections ------------------------------- */

export const usePlaylists = (channelId: string) =>
  useQuery({
    queryKey: qk.playlists(channelId),
    queryFn: () => api.getPlaylists(channelId),
    enabled: Boolean(channelId),
  });

export const usePlaylist = (id: string) =>
  useQuery({ queryKey: qk.playlist(id), queryFn: () => api.getPlaylist(id), enabled: Boolean(id) });

export function useCreatePlaylist(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.createPlaylist,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.playlists(channelId) }),
  });
}

export function useUpdatePlaylist(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof api.updatePlaylist>[1] }) =>
      api.updatePlaylist(id, patch),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.playlists(channelId) }),
  });
}

export const useSeries = (channelId?: string) =>
  useQuery({ queryKey: qk.series(channelId), queryFn: () => api.getSeries(channelId) });

export function useCreateSeries(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ title, description }: { title: string; description: string }) =>
      api.createSeries(channelId, title, description),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.series(channelId) }),
  });
}

export const useSeriesDetail = (seriesId: string) =>
  useQuery({
    queryKey: qk.seriesDetail(seriesId),
    queryFn: () => api.getSeriesDetail(seriesId),
    enabled: Boolean(seriesId),
  });

/* ----------------------------- Analytics -------------------------------- */

export const useCreatorAnalytics = (channelId: string, range: AnalyticsRange = "28d", videoId: string | null = null) =>
  useQuery({
    queryKey: [...qk.analytics(channelId, range), videoId],
    queryFn: () => api.getCreatorAnalytics(channelId, range, videoId),
    enabled: Boolean(channelId),
  });

export const useRevenueSummary = (channelId: string) =>
  useQuery({
    queryKey: qk.revenue(channelId),
    queryFn: () => api.getRevenueSummary(channelId),
    enabled: Boolean(channelId),
  });

export const useCampaignSeries = (campaignId: string) =>
  useQuery({
    queryKey: qk.campaignSeries(campaignId),
    queryFn: () => api.getCampaignSeries(campaignId),
    enabled: Boolean(campaignId),
  });

/* ---------------------------- Advertising ------------------------------- */

export const useCampaigns = (advertiserId?: string) =>
  useQuery({ queryKey: qk.campaigns(advertiserId), queryFn: () => api.getCampaigns(advertiserId) });

export const useCampaign = (id: string) =>
  useQuery({ queryKey: qk.campaign(id), queryFn: () => api.getCampaign(id), enabled: Boolean(id) });

export function useCreateCampaign() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: Parameters<typeof api.createCampaign>[0]) =>
      api.createCampaign(payload),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["campaigns"] });
      client.invalidateQueries({ queryKey: ["moderation-queue"] });
      client.invalidateQueries({ queryKey: qk.adminSummary });
      client.invalidateQueries({ queryKey: qk.auditLog() });
    },
  });
}

export function useCampaignAudienceEstimate(countries: string[], devices: string[], enabled: boolean) {
  return useQuery({
    queryKey: ["campaign-audience-estimate", countries, devices],
    queryFn: () => api.getCampaignAudienceEstimate(countries, devices),
    enabled,
  });
}

export function useSubmitCampaign() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.submitCampaign,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["campaigns"] });
      client.invalidateQueries({ queryKey: ["campaign"] });
      client.invalidateQueries({ queryKey: qk.auditLog() });
    },
  });
}

export function useUpdateCampaignStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: Campaign["status"]; reason?: string }) =>
      api.updateCampaignStatus(id, status, reason),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["campaigns"] });
      client.invalidateQueries({ queryKey: ["campaign"] });
      client.invalidateQueries({ queryKey: qk.auditLog() });
    },
  });
}

export const useLeads = (channelId: string) =>
  useQuery({ queryKey: qk.leads(channelId), queryFn: () => api.getLeads(channelId), enabled: Boolean(channelId) });

export function useUpdateLeadStatus(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: Parameters<typeof api.updateLeadStatus>[1] }) =>
      api.updateLeadStatus(id, status),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.leads(channelId) }),
  });
}

export const useProductLinks = (channelId: string) =>
  useQuery({
    queryKey: qk.productLinks(channelId),
    queryFn: () => api.getProductLinks(channelId),
    enabled: Boolean(channelId),
  });

export function useCreateProductLink(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.createProductLink,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.productLinks(channelId) }),
  });
}

export function useDeleteProductLink(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.deleteProductLink,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.productLinks(channelId) }),
  });
}

/** Real product links attached to this specific video — separate from useProductLinks()
 * above, which is the owner's full org-wide list in Studio. A mock video's own affiliate
 * links stay on video.pricing.affiliateLinks, untouched — this only ever has data for a
 * real video. */
export const useVideoProductLinkCards = (videoId: string) =>
  useQuery({
    queryKey: qk.videoProductLinks(videoId),
    queryFn: () => api.getVideoProductLinkCards(videoId),
    enabled: Boolean(videoId),
  });

/* -------------------------------- Admin --------------------------------- */

export const useAdminSummary = (enabled = true) =>
  useQuery({ queryKey: qk.adminSummary, queryFn: api.getAdminSummary, enabled });

export const useAdminFinance = () =>
  useQuery({ queryKey: qk.adminFinance, queryFn: api.getAdminFinance });

export const useAdminAnalytics = (range: AnalyticsRange = "28d") =>
  useQuery({ queryKey: ["admin-analytics", range], queryFn: () => api.getAdminAnalytics(range) });

export const useModerationQueue = (queue?: ModerationItem["queue"]) =>
  useQuery({ queryKey: qk.moderationQueue(queue), queryFn: () => api.getModerationQueue(queue) });

export function useActionModerationItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      itemId,
      action,
      reason,
    }: {
      itemId: string;
      action: ModerationAction;
      reason: string;
    }) => api.actionModerationItem(itemId, action, reason),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["moderation-queue"] });
      client.invalidateQueries({ queryKey: ["audit-log"] });
      client.invalidateQueries({ queryKey: qk.adminSummary });
      client.invalidateQueries({ queryKey: ["video"] });
      client.invalidateQueries({ queryKey: ["campaigns"] });
      client.invalidateQueries({ queryKey: qk.organisations });
      client.invalidateQueries({ queryKey: ["channel-videos"] });
    },
  });
}

export const useAuditLog = (filters: Parameters<typeof api.getAuditLog>[0] = {}) =>
  useQuery({ queryKey: qk.auditLog(filters), queryFn: () => api.getAuditLog(filters) });

export const useAdminUsers = () =>
  useQuery({ queryKey: qk.adminUsers, queryFn: api.getAdminUsers });

export function useCreateAdminUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; fullName: string; roles: User["roles"] }) =>
      api.createAdminUser(input),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.adminUsers });
      client.invalidateQueries({ queryKey: ["audit-log"] });
    },
  });
}

export function useSetPassword() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (newPassword: string) => api.setPassword(newPassword),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.user }),
  });
}

export function useUpdateUserRole() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, roles, reason }: { userId: string; roles: User["roles"]; reason: string }) =>
      api.updateUserRole(userId, roles, reason),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.adminUsers });
      client.invalidateQueries({ queryKey: ["audit-log"] });
    },
  });
}

export function useUpdateUserStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      status,
      reason,
    }: {
      userId: string;
      status: User["status"];
      reason: string;
    }) => api.updateUserStatus(userId, status, reason),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.adminUsers });
      client.invalidateQueries({ queryKey: ["audit-log"] });
    },
  });
}

export const useOrganisations = () =>
  useQuery({ queryKey: qk.organisations, queryFn: api.getOrganisations });

export function useUpdateOrganisationStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      orgId,
      status,
      reason,
    }: {
      orgId: string;
      status: Organisation["verificationStatus"];
      reason: string;
    }) => api.updateOrganisationStatus(orgId, status, reason),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.organisations });
      client.invalidateQueries({ queryKey: ["audit-log"] });
      client.invalidateQueries({ queryKey: ["channel"] });
    },
  });
}

export const useCases = () => useQuery({ queryKey: qk.cases, queryFn: api.getCases });

export function useAddCaseNote() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      caseId,
      body,
      kind,
    }: {
      caseId: string;
      body: string;
      kind: "note" | "escalation" | "resolution";
    }) => api.addCaseNote(caseId, body, kind),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.cases });
      client.invalidateQueries({ queryKey: ["audit-log"] });
    },
  });
}

export const usePlatformConfig = () =>
  useQuery({ queryKey: qk.config, queryFn: api.getPlatformConfig });

export function useAddCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: Omit<Category, "id" | "videoCount">) => api.addCategory(payload),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.config });
      client.invalidateQueries({ queryKey: qk.categories });
      client.invalidateQueries({ queryKey: ["audit-log"] });
    },
  });
}

/**
 * React Query cannot carry a generic through `mutationFn`, so the table/rows
 * pair is widened to a union here and narrowed by the calling screen.
 */
type ConfigTableUpdate = {
  [K in keyof PlatformConfigTables]: { table: K; rows: PlatformConfigTables[K] };
}[keyof PlatformConfigTables];

export function useUpdateConfigTable() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ table, rows }: ConfigTableUpdate) =>
      api.updateConfigTable(table, rows as never),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.config });
      client.invalidateQueries({ queryKey: ["audit-log"] });
    },
  });
}

/* ------------------------------- Account -------------------------------- */

export const useCurrentUser = () =>
  useQuery({ queryKey: qk.user, queryFn: api.getCurrentUser });

/** False until we know, and for a visitor: what belongs to an account (watchlist, progress,
 * notifications) is only asked for once there is one. */
export const useIsSignedIn = (): boolean => Boolean(useCurrentUser().data);

/** A signed-in account's own real channel — never the shared mock demo persona
 * (ch_helio/ch_mara). An account with no channel of its own gets null, not someone
 * else's data — see business-shell.tsx/studio-shell.tsx for the empty-state gate this
 * backs. */
export function useOwnedChannelId(): { channelId: string | null; isLoading: boolean } {
  const { data: user, isLoading } = useCurrentUser();
  const channelId = user?.channelId && api.looksLikeRealId(user.channelId) ? user.channelId : null;
  return { channelId, isLoading };
}

/** The one thing every profile-scoped query (continue watching, watch progress, "my
 * playlists") needs baked into its own query key — otherwise React Query treats
 * "Sarah's continue-watching" and "Tommy's" as the exact same cache entry, since nothing
 * about the key itself changed when the active profile did. Found live 2026-09-26: a
 * profile switch correctly updated the account's activeProfileId (see mock-api/index.ts's
 * applyRealAccount() fix) but every one of these rails kept showing whichever profile's
 * data happened to be cached first, because their query keys never varied by profile. */
export const useActiveProfileId = (): string | null => {
  const { data: user } = useCurrentUser();
  return user?.activeProfileId ?? null;
};

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.login,
    // Who is asking changes every answer (what they may watch, their lists), not just this one.
    onSuccess: () => client.invalidateQueries(),
  });
}

export function useUpdateUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<User>) => api.updateUser(patch),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.user }),
  });
}

export function useSwitchProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.switchProfile,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.user });
      client.invalidateQueries({ queryKey: qk.featured });
      client.invalidateQueries({ queryKey: ["continue-watching"] });
    },
  });
}

export const usePurchases = () =>
  useQuery({ queryKey: qk.purchases, queryFn: api.getPurchases });

export const useSubscriptions = () => {
  // Real, reproducible race found live: on a fresh page load, this query's queryFn reads
  // store.user.id/store.loggedIn synchronously to decide mock-vs-real — but those are
  // only made correct as a *side effect* of useCurrentUser()'s own queryFn resolving
  // (applyRealAccount()/store.loggedIn = true|false, both in index.ts). Nothing
  // previously stopped this query from firing (and getting cached) before that
  // resolution landed, so a signed-in real account with zero real subscriptions could
  // observe /plans still showing the seeded demo persona's "Active Plan" on Premium —
  // whichever request won the race, not whichever was actually true. Gating on
  // useCurrentUser() having settled (same qk.user cache entry, so this adds no extra
  // request) closes the window without touching the mock/real branch logic itself.
  const { isLoading: isUserLoading } = useCurrentUser();
  return useQuery({ queryKey: qk.subscriptions, queryFn: api.getSubscriptions, enabled: !isUserLoading });
};

export const usePlanPurchases = () => {
  // Same real/mock-branch race as useSubscriptions() above, same fix.
  const { isLoading: isUserLoading } = useCurrentUser();
  return useQuery({ queryKey: qk.planPurchases, queryFn: api.getPlanPurchases, enabled: !isUserLoading });
};

export function useCancelSubscription() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.cancelSubscription,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.subscriptions }),
  });
}

export function useResumeSubscription() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.resumeSubscription,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.subscriptions }),
  });
}

export const useNotifications = () => {
  const signedIn = useIsSignedIn();
  return useQuery({ queryKey: qk.notifications, queryFn: api.getNotifications, enabled: signedIn });
};

export function useMarkNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id?: string) =>
      id ? api.markNotificationRead(id) : api.markAllNotificationsRead(),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.notifications }),
  });
}

export function useRegister() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.register,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.user }),
  });
}

export function useVerifyOtp() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.verifyOtp,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.user }),
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.logout,
    // Personalized queries (home rails' Continue watching / From channels you
    // follow, and the dedicated continue-watching list) were server-rendered from
    // the now-dead session — invalidating only qk.user left their stale cached
    // payload on screen until an unrelated refetch or a manual reload happened to
    // clear it.
    onSuccess: () => {
      // These are only asked for while someone is signed in, so marking them out of date
      // would leave the last person's on screen: drop them.
      client.setQueryData(qk.user, null);
      for (const queryKey of [["continue-watching"], ["watch-progress"], ["my-rating"], qk.watchlist, qk.notifications]) {
        client.removeQueries({ queryKey });
      }
      client.invalidateQueries({ queryKey: qk.user });
      client.invalidateQueries({ queryKey: qk.featured });
      // Prefix match — clears every profile's cached my-playlists variant at once, not just
      // whichever profile happened to be active when this fired (queryKey now includes
      // profileId — see useActiveProfileId's own comment).
      client.invalidateQueries({ queryKey: MY_PLAYLISTS_PREFIX });
      client.invalidateQueries({ queryKey: qk.following });
    },
  });
}

/* ------------------------------ Magazine -------------------------------- */

export const useMyMagazineArticles = () =>
  useQuery({ queryKey: qk.myMagazineArticles, queryFn: api.getMyMagazineArticles });

export const useMagazineArticle = (id: string) =>
  useQuery({
    queryKey: qk.magazineArticle(id),
    queryFn: () => api.getMagazineArticle(id),
    enabled: Boolean(id),
  });

export function useCreateMagazineArticle() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.createMagazineArticle,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.myMagazineArticles }),
  });
}

export function useUpdateMagazineArticle(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Parameters<typeof api.updateMagazineArticle>[1]) =>
      api.updateMagazineArticle(id, patch),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.magazineArticle(id) });
      client.invalidateQueries({ queryKey: qk.myMagazineArticles });
    },
  });
}

export function useSubmitMagazineArticle(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.submitMagazineArticle(id),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.magazineArticle(id) });
      client.invalidateQueries({ queryKey: qk.myMagazineArticles });
    },
  });
}

export function useWithdrawMagazineArticle(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.withdrawMagazineArticle(id),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.magazineArticle(id) });
      client.invalidateQueries({ queryKey: qk.myMagazineArticles });
    },
  });
}

/* --------------------------- Sponsorship ("Exchange Hub") ---------------- */

export const useMySponsorshipListings = () =>
  useQuery({ queryKey: qk.mySponsorshipListings, queryFn: api.getMySponsorshipListings });

export const useSponsorshipListing = (id: string) =>
  useQuery({
    queryKey: qk.sponsorshipListing(id),
    queryFn: () => api.getSponsorshipListing(id),
    enabled: Boolean(id),
  });

export function useCreateSponsorshipListing() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.createSponsorshipListing,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.mySponsorshipListings }),
  });
}

export function useUpdateSponsorshipListing(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Parameters<typeof api.updateSponsorshipListing>[1]) =>
      api.updateSponsorshipListing(id, patch),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.sponsorshipListing(id) });
      client.invalidateQueries({ queryKey: qk.mySponsorshipListings });
    },
  });
}

export function useSubmitSponsorshipListing(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.submitSponsorshipListing(id),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.sponsorshipListing(id) });
      client.invalidateQueries({ queryKey: qk.mySponsorshipListings });
    },
  });
}

export function useWithdrawSponsorshipListing(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.withdrawSponsorshipListing(id),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: qk.sponsorshipListing(id) });
      client.invalidateQueries({ queryKey: qk.mySponsorshipListings });
    },
  });
}

/* -------------- Organisation verification (2026-09-17) -------------- */

export const useOrganizationVerification = (organizationId: string) =>
  useQuery({
    queryKey: qk.organizationVerification(organizationId),
    queryFn: () => api.getOrganizationVerification(organizationId),
    enabled: Boolean(organizationId),
  });

export function useSaveVerificationDraft(organizationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: api.OrganizationVerificationDraft) =>
      api.saveOrganizationVerificationDraft(organizationId, draft),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.organizationVerification(organizationId) }),
  });
}

export function useRunAbnLookup(organizationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (abn: string) => api.runOrganizationAbnLookup(organizationId, abn),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.organizationVerification(organizationId) }),
  });
}

export const useVerificationDocuments = (organizationId: string) =>
  useQuery({
    queryKey: qk.verificationDocuments(organizationId),
    queryFn: () => api.getVerificationDocuments(organizationId),
    enabled: Boolean(organizationId),
  });

export function useUploadVerificationDocument(organizationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ documentType, file }: { documentType: "business_registration" | "licence" | "insurance" | "other"; file: File }) =>
      api.uploadVerificationDocument(organizationId, documentType, file),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.verificationDocuments(organizationId) }),
  });
}

export function useSubmitOrganizationVerification(organizationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.submitOrganizationVerification(organizationId),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.organizationVerification(organizationId) }),
  });
}


export function useCommentSettings() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['comment-settings'],
    queryFn: async () => {
      const res = await fetch('/api/studio/comments/settings/');
      if (!res.ok) throw new Error('Failed to load settings');
      return res.json() as Promise<{ holdLinks: boolean, holdNewAccounts: boolean, blockedWords: string[] }>;
    }
  });
  const mutation = useMutation({
    mutationFn: async (data: { holdLinks?: boolean, holdNewAccounts?: boolean, blockedWords?: string[] }) => {
      const res = await fetch('/api/studio/comments/settings/', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error('Failed to save settings');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['comment-settings'] })
  });
  return { query, mutation };
}

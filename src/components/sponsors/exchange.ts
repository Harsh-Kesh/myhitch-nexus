// The browser's side of the Exchange Hub page. It only ever talks to Nexus's own routes
// under /api/myhitch-exchange/; the server signs and makes the real calls.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type PostKind = "wanted" | "available" | "project";

export interface ExchangePost {
  id: string;
  kind: PostKind;
  title: string;
  status: string;
  reason: string | null;
  site: string;
  offerCount: number;
  closesOn: string | null;
  createdAt: string;
  url: string;
}

export interface ExchangeList {
  posts: ExchangePost[];
  exchangeUrl?: string;
  dealRoomUrl?: string;
}

export interface NewPost {
  kind: PostKind;
  title: string;
  body?: string;
  needs?: string[];
  lookingFor?: string[];
  budgetCents?: number;
  packages?: Array<{ name: string; cents: number; gives?: string }>;
  closesOn?: string;
  city?: string;
  itemId?: string;
}

const HUB_DOWN = "The Exchange Hub isn't answering. Try again in a minute.";

/** A refusal, with the words to show and, when the hub gives one, a link that helps. */
export class ExchangeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
    readonly url: string | null,
  ) {
    super(message);
  }
}

/** Links come from the hub, so anything that isn't a web address is dropped. */
export function webUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

async function call<T>(path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    // trailingSlash is on, so every address ends in one.
    res = await fetch(`/api/myhitch-exchange/${path}/`, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ExchangeError(HUB_DOWN, 0, "hub_down", null);
  }
  const out = await res.json().catch(() => null);
  if (!res.ok || !out) {
    throw new ExchangeError(
      out?.error ?? HUB_DOWN,
      res.status,
      out ? (out.code ?? null) : "hub_down",
      webUrl(out?.url),
    );
  }
  return out as T;
}

const keys = {
  check: (channelId: string) => ["myhitch-exchange", "check", channelId] as const,
  posts: (channelId: string) => ["myhitch-exchange", "posts", channelId] as const,
  videos: (channelId: string) => ["myhitch-exchange", "videos", channelId] as const,
};

/** Is this business ready to post? A refusal is an answer, so it isn't retried. */
export const useExchangeCheck = (channelId: string | null) =>
  useQuery({
    queryKey: keys.check(channelId ?? ""),
    queryFn: () => call<{ ok: boolean; business?: { name?: string } }>("check"),
    enabled: Boolean(channelId),
    retry: false,
  });

export const useExchangePosts = (channelId: string) =>
  useQuery({
    queryKey: keys.posts(channelId),
    queryFn: () => call<ExchangeList>("posts"),
    retry: false,
  });

/** Every published video on the channel, read a page at a time. */
export const usePublishedVideos = (channelId: string) =>
  useQuery({
    queryKey: keys.videos(channelId),
    queryFn: async () => {
      const all: Array<{ id: string; title: string }> = [];
      for (let offset = 0; offset < 1000; offset += 100) {
        const res = await fetch(`/api/channels/${channelId}/videos/?limit=100&offset=${offset}`);
        if (!res.ok) throw new Error("Couldn't load your videos.");
        const { items } = (await res.json()) as { items: Array<{ id: string; title: string }> };
        all.push(...items.map(({ id, title }) => ({ id, title })));
        if (items.length < 100) break;
      }
      return all;
    },
  });

export function useCreateExchangePost(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (post: NewPost) => call<{ post: ExchangePost }>("posts", post),
    // Also after a failure: a call that timed out may still have made the post.
    onSettled: () => client.invalidateQueries({ queryKey: keys.posts(channelId) }),
  });
}

export function useCloseExchangePost(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => call<{ post: ExchangePost }>("posts/close", { postId }),
    onSettled: () => client.invalidateQueries({ queryKey: keys.posts(channelId) }),
  });
}

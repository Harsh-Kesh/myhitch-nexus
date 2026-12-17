"use client";

import { IconRefresh, IconSpeakerphone } from "@tabler/icons-react";
import * as React from "react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/empty-state";
import { ConfirmModal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { useCloseExchangePost, useExchangePosts, webUrl, type ExchangePost } from "./exchange";
import { ExchangeProblem, MyHitchLink } from "./exchange-notice";

const KIND_LABEL: Record<string, string> = {
  wanted: "Looking for a sponsor",
  available: "Ready to sponsor",
  project: "Looking for a partner",
};

interface StatusView {
  label: string;
  tone: BadgeProps["tone"];
  note?: string;
}

const STATUS: Record<string, StatusView> = {
  checking: { label: "Being checked", tone: "info" },
  in_review: { label: "In review", tone: "pending", note: "A person at MYHitch is checking it." },
  open: { label: "Live on MYHitch", tone: "success" },
  rejected: { label: "Not approved", tone: "rejected" },
  closed: { label: "Closed", tone: "neutral" },
  removed: { label: "Removed by MYHitch", tone: "danger" },
};

const CAN_CLOSE = ["checking", "in_review", "open"];
const SHOWS_REASON = ["in_review", "rejected"];

function closingDate(day: string): string {
  const [year, month, date] = day.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function PostRow({ post, onClose }: { post: ExchangePost; onClose: () => void }) {
  // Always the state the hub sent, even one this page doesn't know yet.
  const status: StatusView = STATUS[post.status] ?? { label: post.status.replace(/_/g, " "), tone: "neutral" };
  const url = webUrl(post.url);
  return (
    <li className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="break-words font-medium leading-snug text-fg">{post.title}</p>
          <p className="mt-1 text-xs text-fg-muted">{KIND_LABEL[post.kind] ?? "Post"}</p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      {status.note ? <p className="text-xs text-fg-muted">{status.note}</p> : null}
      {post.reason && SHOWS_REASON.includes(post.status) ? (
        <p className="break-words rounded bg-surface-2 px-3 py-2 text-xs leading-relaxed text-fg-muted">
          {post.reason}
        </p>
      ) : null}
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
        <div className="flex gap-1.5">
          <dt className="text-fg-muted">Offers</dt>
          <dd className="nx-tnum font-semibold text-fg">{post.offerCount}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-fg-muted">Closes</dt>
          <dd className="text-fg">{post.closesOn ? closingDate(post.closesOn) : "No date set"}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        {url ? <MyHitchLink href={url}>Open in MYHitch</MyHitchLink> : null}
        {CAN_CLOSE.includes(post.status) ? (
          <Button size="sm" variant="ghost" onClick={onClose} aria-label={`Close this post: ${post.title}`}>
            Close this post
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function MyPosts({ channelId }: { channelId: string }) {
  const { toast } = useToast();
  const { data, error, isLoading, isFetching, refetch } = useExchangePosts(channelId);
  const close = useCloseExchangePost(channelId);
  const [closing, setClosing] = React.useState<ExchangePost | null>(null);

  // The hub sends this business's posts from every MYHitch site; only Nexus's belong here.
  const posts = (data?.posts ?? []).filter((post) => post.site === "nexus");
  const exchangeUrl = webUrl(data?.exchangeUrl);
  const dealRoomUrl = webUrl(data?.dealRoomUrl);

  const confirmClose = () => {
    if (!closing) return;
    close.mutate(closing.id, {
      onSuccess: () => toast({ title: "Post closed" }),
      onError: (problem) =>
        toast({ tone: "error", title: "The post wasn't closed", description: problem.message }),
      onSettled: () => setClosing(null),
    });
  };

  return (
    <Card>
      <CardHeader
        title="My posts"
        description="Posts you made from Nexus."
        action={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Refresh my posts"
            loading={isFetching}
            onClick={() => refetch()}
          >
            {isFetching ? null : <IconRefresh />}
          </Button>
        }
      />

      {error ? (
        <CardBody>
          <ExchangeProblem error={error} onRetry={() => refetch()} />
        </CardBody>
      ) : isLoading ? (
        <CardBody className="space-y-3" aria-busy>
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-8 w-40" />
        </CardBody>
      ) : posts.length === 0 ? (
        <EmptyState
          compact
          icon={<IconSpeakerphone />}
          title="No posts yet"
          description="Send your first post and follow it here."
        />
      ) : (
        <ul className="divide-y divide-border">
          {posts.map((post) => (
            <PostRow key={post.id} post={post} onClose={() => setClosing(post)} />
          ))}
        </ul>
      )}

      {exchangeUrl || dealRoomUrl ? (
        <div className="flex flex-wrap gap-2 border-t border-border px-5 py-4">
          {exchangeUrl ? <MyHitchLink href={exchangeUrl}>See all your posts in MYHitch</MyHitchLink> : null}
          {dealRoomUrl ? (
            <MyHitchLink href={dealRoomUrl} variant="ghost">
              Deal Rooms
            </MyHitchLink>
          ) : null}
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(closing)}
        onClose={() => {
          if (!close.isPending) setClosing(null);
        }}
        title="Are you sure?"
        description={
          closing
            ? `This closes “${closing.title}” and ends any offers that are waiting. It can't be undone.`
            : undefined
        }
        confirmLabel="Close this post"
        loading={close.isPending}
        onConfirm={confirmClose}
      />
    </Card>
  );
}

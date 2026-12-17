"use client";

// Posts to MYHitch's central Exchange Hub, and this business's own posts on it. Offers,
// payments and Deal Rooms all happen in MYHitch. Business Studio's layout has already
// checked the role and plan; the server checks again that it's the channel's owner.
import { IconClockPause, IconLock } from "@tabler/icons-react";
import { PageBody, PageHeader } from "@/components/layout/workspace-shell";
import { ExchangeError, useExchangeCheck } from "@/components/sponsors/exchange";
import { ExchangeProblem } from "@/components/sponsors/exchange-notice";
import { MyPosts } from "@/components/sponsors/my-posts";
import { PostForm } from "@/components/sponsors/post-form";
import { EmptyState, Skeleton } from "@/components/ui/empty-state";
import { useOwnedChannelId } from "@/lib/mock-api/hooks";

const COLUMNS = "grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]";

export default function SponsorsPage() {
  const { channelId } = useOwnedChannelId();
  const { data, error, refetch } = useExchangeCheck(channelId);
  const code = error instanceof ExchangeError ? error.code : null;

  return (
    <>
      <PageHeader
        title="Sponsors and partners"
        description="Post to the MYHitch Exchange Hub, where businesses find sponsors and partners. Offers and payments happen in MYHitch."
      />
      <PageBody>
        {channelId && data?.ok ? (
          <div className={COLUMNS}>
            <PostForm channelId={channelId} />
            <MyPosts channelId={channelId} />
          </div>
        ) : code === "not_live" ? (
          <EmptyState
            icon={<IconClockPause />}
            title="The Exchange Hub isn't open here yet"
            description="Once it opens, you can post for sponsors and partners from this page."
          />
        ) : code === "owner_only" ? (
          <EmptyState icon={<IconLock />} title="Only the owner can post" description={error?.message} />
        ) : error || data ? (
          <div className="max-w-2xl">
            <ExchangeProblem error={error} onRetry={() => refetch()} />
          </div>
        ) : (
          <div className={COLUMNS} aria-busy>
            <Skeleton className="h-96 w-full" />
            <Skeleton className="h-60 w-full" />
          </div>
        )}
      </PageBody>
    </>
  );
}

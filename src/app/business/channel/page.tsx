"use client";

import {
  IconClockHour4,
  IconCreditCard,
  IconExternalLink,
  IconPencil,
  IconPlus,
  IconSpeakerphone,
  IconUsers,
  IconVideo,
} from "@tabler/icons-react";
import * as React from "react";
import {
  CellMain,
  DashboardPage,
  DataTable,
  ActionLink,
  MainRow,
  MiniStat,
  Panel,
  RowActions,
  SideList,
  StatCard,
  StatPair,
  StatRow,
  Tiles,
  TitleBar,
} from "@/components/dashboard/dashboard";
import { RefreshButton, ViewsCard, ViewsChart, percentChange } from "@/components/dashboard/views";
import { PageBody } from "@/components/layout/workspace-shell";
import { Avatar } from "@/components/ui/avatar";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Poster } from "@/components/video/poster";
import { CHANNEL_KIND_LABELS } from "@/lib/mock-api/data/channels";
import {
  useCampaigns,
  useChannel,
  useChannelVideos,
  useCreatorAnalytics,
  useLeads,
  useOwnedChannelId,
  useProductLinks,
} from "@/lib/mock-api/hooks";
import type { AnalyticsRange } from "@/lib/mock-api/types";
import { artworkStyle } from "@/lib/artwork";
import {
  compactNumber,
  formatCurrency,
  formatDate,
  formatWatchHours,
  relativeTime,
  titleCase,
} from "@/lib/utils";

const dollars = (minor: number) => formatCurrency(minor, "AUD", { compact: true });

export default function BusinessChannelPage() {
  const { channelId: ownedChannelId } = useOwnedChannelId();
  const channelId = ownedChannelId ?? "";
  const [range, setRange] = React.useState<AnalyticsRange>("28d");

  const { data: channel, isLoading: isChannelLoading } = useChannel(channelId);
  // includeUnpublished:true now hits a real, membership-gated endpoint for a real
  // channel (see src/app/api/channels/[id]/videos/route.ts) — shows drafts/pending/
  // scheduled videos here too, not just published ones.
  const { data: videos = [], isLoading: videosLoading } = useChannelVideos(channelId, true);
  const { data: month, isError: viewsUnavailable } = useCreatorAnalytics(channelId, "28d");
  const { data: year } = useCreatorAnalytics(channelId, "365d");
  const { data: chart } = useCreatorAnalytics(channelId, range);
  const { data: campaigns = [], isLoading: campaignsLoading } = useCampaigns(channelId);
  const { data: leads = [], isLoading: leadsLoading } = useLeads(channelId);
  const { data: productLinks = [], isLoading: productsLoading } = useProductLinks(channelId);

  if (isChannelLoading) return null;
  if (!channel) {
    return (
      <PageBody>
        <EmptyState
          icon={<IconVideo />}
          title="Channel not found"
          description="We couldn't load your channel details. Try refreshing, or contact support if this keeps happening."
        />
      </PageBody>
    );
  }

  const newLeads = leads.filter((lead) => lead.status === "new");
  const activeCampaigns = campaigns.filter((campaign) => campaign.status === "active");
  const spend = activeCampaigns.reduce((total, campaign) => total + campaign.spend.amount, 0);
  const budget = activeCampaigns.reduce((total, campaign) => total + campaign.budget.amount, 0);
  const watchChange = percentChange(month?.deltas.watchTime);

  return (
    <DashboardPage>
      <TitleBar title="Channel overview" subtitle="Your business presence on Nexus at a glance.">
        <RefreshButton />
        <Button variant="secondary" href={`/channel/${channel.id}`}>
          <IconExternalLink />
          View public page
        </Button>
        <Button variant="primary" href="/business/campaigns/new">
          <IconPlus />
          New campaign
        </Button>
      </TitleBar>

      <StatRow>
        <StatCard
          tone="deep"
          icon={<IconSpeakerphone />}
          value={campaignsLoading ? "…" : dollars(spend)}
          label="Spent on active campaigns"
          note={
            activeCampaigns.length > 0
              ? `Of ${dollars(budget)} across ${activeCampaigns.length} active ${activeCampaigns.length === 1 ? "campaign" : "campaigns"}`
              : "No active campaigns"
          }
          menu={[
            { label: "Manage campaigns", icon: <IconSpeakerphone />, href: "/business/campaigns" },
            { label: "Open billing", icon: <IconCreditCard />, href: "/business/billing" },
          ]}
        />
        <ViewsCard month={month} year={year} unavailable={viewsUnavailable} />
        <StatPair>
          <MiniStat
            tone="solid"
            icon={<IconClockHour4 />}
            value={month ? formatWatchHours(month.totals.watchTimeSeconds) : "…"}
            label={`Watch time, 28 days${watchChange === undefined ? "" : ` (${watchChange > 0 ? "+" : ""}${watchChange}%)`}`}
          />
          <MiniStat
            tone="plain"
            icon={<IconUsers />}
            value={leadsLoading ? "…" : String(newLeads.length)}
            label={`New leads, ${leads.length} in total`}
          />
        </StatPair>
      </StatRow>

      <MainRow>
        <ViewsChart data={chart} range={range} onRangeChange={setRange} />
        <SideList
          title="Campaigns"
          menu={[
            { label: "New campaign", icon: <IconPlus />, href: "/business/campaigns/new" },
            { label: "Manage campaigns", icon: <IconSpeakerphone />, href: "/business/campaigns" },
          ]}
          rows={campaigns.slice(0, 6).map((campaign) => ({
            id: campaign.id,
            title: campaign.name,
            note: `${dollars(campaign.spend.amount)} of ${dollars(campaign.budget.amount)}`,
            tag: {
              label: titleCase(campaign.status),
              tone:
                campaign.status === "active" || campaign.status === "completed"
                  ? "good"
                  : campaign.status === "rejected"
                    ? "danger"
                    : "slow",
            },
            href: "/business/campaigns",
          }))}
          emptyText={campaignsLoading ? "Loading…" : "No campaigns yet. Create one to advertise on Nexus."}
          viewAllHref={campaigns.length > 0 ? "/business/campaigns" : "/business/campaigns/new"}
          viewAllLabel={campaigns.length > 0 ? "Manage" : "Create one"}
        />
      </MainRow>

      {/* Identity */}
      <section className="mhd-panel overflow-hidden" aria-label="Your channel">
        <Poster
          src={channel.bannerUrl}
          alt={channel.name}
          gradient={channel.bannerGradient}
          seed={`${channel.id}-banner`}
          ratio="none"
          className="h-28 w-full sm:h-36"
        />
        <div className="mhd-panel-body space-y-5">
          <div className="flex flex-wrap items-center gap-4">
            <Avatar
              name={channel.name}
              gradient={channel.avatarGradient}
              src={channel.avatarUrl}
              size="xl"
              square
              verified={channel.verified}
              className="-mt-14 ring-4 ring-surface"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="mhd-panel-title">{channel.name}</h2>
                <Badge tone="accent">{CHANNEL_KIND_LABELS[channel.kind]}</Badge>
                <Badge
                  tone={
                    channel.verificationStatus === "verified"
                      ? "published"
                      : channel.verificationStatus === "pending"
                        ? "pending"
                        : "draft"
                  }
                  className="capitalize"
                >
                  {channel.verificationStatus}
                </Badge>
              </div>
              <p className="mhd-panel-sub">{channel.tagline}</p>
            </div>
          </div>
          <Tiles
            items={[
              { label: "Handle", value: `@${channel.handle}` },
              { label: "Followers", value: compactNumber(channel.followers) },
              {
                label: "Videos",
                value: String(videos.length),
                note: `${videos.filter((video) => video.status === "published").length} published`,
                href: "/business/videos",
              },
              { label: "Joined", value: formatDate(channel.joinedAt) },
            ]}
          />
        </div>
      </section>

      <Panel
        title="Recent videos"
        note="Your most recent videos"
        flush
        tools={
          <Button variant="secondary" href="/business/videos">
            All videos
          </Button>
        }
      >
        <DataTable
          rows={videos.slice(0, 5)}
          rowKey={(video) => video.id}
          emptyText={videosLoading ? "Loading…" : "No videos yet."}
          columns={[
            {
              key: "title",
              label: "Video",
              render: (video) => (
                <CellMain title={video.title} art={artworkStyle(video)} href={`/video/${video.id}`} />
              ),
            },
            {
              key: "published",
              label: "Published",
              render: (video) => (video.publishedAt ? relativeTime(video.publishedAt) : "Not published"),
            },
            { key: "status", label: "Status", render: (video) => <StatusBadge status={video.status} /> },
            { key: "views", label: "Views", number: true, render: (video) => <b>{compactNumber(video.views)}</b> },
            {
              key: "actions",
              label: "Actions",
              render: (video) => (
                <RowActions>
                  <ActionLink label={`Manage ${video.title}`} icon={<IconPencil />} href="/business/videos" />
                  <ActionLink label={`Watch ${video.title}`} icon={<IconExternalLink />} href={`/video/${video.id}`} />
                </RowActions>
              ),
            },
          ]}
        />
      </Panel>

      <div className="mhd-two">
        <SideList
          title="Latest leads"
          rows={leads.slice(0, 5).map((lead) => ({
            id: lead.id,
            title: lead.name,
            note: lead.company,
            tag: { label: titleCase(lead.status), tone: lead.status === "new" ? "slow" : "good" },
          }))}
          emptyText={leadsLoading ? "Loading…" : "No leads yet."}
          viewAllHref="/business/leads"
          viewAllLabel="All leads"
        />
        <SideList
          title="Product links"
          rows={productLinks.map((link) => ({
            id: link.id,
            title: link.productName,
            note: `${compactNumber(link.clicks)} clicks, ${compactNumber(link.conversions)} conversions`,
            value: formatCurrency(link.price.amount, link.price.currency, { compact: true }),
          }))}
          emptyText={productsLoading ? "Loading…" : "No product links yet."}
          viewAllHref="/business/product-links"
          viewAllLabel="Manage"
        />
      </div>
    </DashboardPage>
  );
}

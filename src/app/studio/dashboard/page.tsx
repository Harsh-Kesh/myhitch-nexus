"use client";

import {
  IconBroadcast,
  IconChartBar,
  IconClockHour4,
  IconCoin,
  IconExternalLink,
  IconPencil,
  IconUpload,
  IconVideo,
} from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import {
  CellMain,
  DashboardPage,
  DataTable,
  ActionLink,
  MainRow,
  MiniStat,
  Notice,
  Panel,
  RowActions,
  Select,
  SideList,
  StatCard,
  StatPair,
  StatRow,
  Tiles,
  TitleBar,
} from "@/components/dashboard/dashboard";
import { RefreshButton, ViewsCard, ViewsChart, percentChange, viewTrend } from "@/components/dashboard/views";
import { Badge, LiveBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { artworkStyle } from "@/lib/artwork";
import {
  useChannelLiveEvents,
  useChannelVideos,
  useCreatorAnalytics,
  useCurrentUser,
  useModerationComments,
  useOwnedChannelId,
} from "@/lib/mock-api/hooks";
import type { AnalyticsRange } from "@/lib/mock-api/types";
import {
  compactNumber,
  formatCurrency,
  formatDateTime,
  formatDuration,
  formatPercent,
  formatWatchHours,
  relativeTime,
} from "@/lib/utils";

const against = (delta: number | null | undefined) => {
  if (delta === undefined) return undefined;
  if (delta === null) return "New in this period";
  const change = percentChange(delta);
  return change === undefined ? "Same as the 28 days before" : `${change > 0 ? "+" : ""}${change}% on the 28 days before`;
};

export default function StudioDashboardPage() {
  const { data: user } = useCurrentUser();
  const { channelId: ownedChannelId } = useOwnedChannelId();
  const channelId = ownedChannelId ?? "";

  const [videoId, setVideoId] = React.useState("");
  const [range, setRange] = React.useState<AnalyticsRange>("28d");
  const video = videoId || null;
  const { data: month, isError: viewsUnavailable } = useCreatorAnalytics(channelId, "28d", video);
  const { data: year } = useCreatorAnalytics(channelId, "365d", video);
  const { data: chart } = useCreatorAnalytics(channelId, range, video);
  // The ranked list always compares every video, whichever one the filter shows.
  const { data: channelMonth } = useCreatorAnalytics(channelId, "28d");
  const { data: videos = [], isLoading: videosLoading } = useChannelVideos(channelId, true);
  const { data: comments = [] } = useModerationComments(channelId);
  const { data: liveEvents = [], isLoading: liveLoading } = useChannelLiveEvents(channelId);

  const published = videos.filter((item) => item.status === "published");
  const drafts = videos.filter((item) => item.status === "draft");
  const pending = videos.filter((item) => item.status === "pending");
  const held = comments.filter((comment) => comment.status === "held");
  const liveNow = liveEvents.find((event) => event.status === "live");

  return (
    <>
      {liveNow ? (
        <Notice tone="plain" icon={<LiveBadge size="sm" />}>
          <Link href={`/live/${liveNow.id}`} className="hover:underline">
            {liveNow.title}, {compactNumber(liveNow.viewerCount)} watching
          </Link>
        </Notice>
      ) : null}
      <DashboardPage>
        <TitleBar
          title={`Welcome back, ${user?.name?.split(" ")[0] ?? "creator"}`}
          subtitle="Last 28 days across your channel."
        >
          <Select
            aria-label="Show figures for"
            value={videoId}
            onChange={(event) => setVideoId(event.target.value)}
          >
            <option value="">All videos</option>
            {published.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </Select>
          <RefreshButton />
          <Button variant="secondary" href="/studio/live">
            <IconBroadcast />
            Go live
          </Button>
          <Button variant="primary" href="/studio/upload">
            <IconUpload />
            Upload
          </Button>
        </TitleBar>

        <StatRow>
          <StatCard
            tone="deep"
            icon={<IconCoin />}
            value={
              month
                ? formatCurrency(month.totals.revenue.amount, month.totals.revenue.currency, { compact: true })
                : "…"
            }
            label="Estimated revenue"
            note={month?.deltas.revenue === null ? "New in the last 28 days" : "In the last 28 days"}
            change={percentChange(month?.deltas.revenue)}
            changeTitle="Compared with the 28 days before"
            menu={[
              { label: "Open revenue", icon: <IconCoin />, href: "/studio/revenue" },
              { label: "Full analytics", icon: <IconChartBar />, href: "/studio/analytics" },
            ]}
          />
          <ViewsCard month={month} year={year} unavailable={viewsUnavailable} />
          <StatPair>
            <MiniStat
              tone="solid"
              icon={<IconClockHour4 />}
              value={month ? formatWatchHours(month.totals.watchTimeSeconds) : "…"}
              label="Watch time, last 28 days"
            />
            <MiniStat
              tone="plain"
              icon={<IconVideo />}
              value={videosLoading ? "…" : String(videos.length)}
              label={`${videos.length === 1 ? "Video" : "Videos"}, ${published.length} published`}
            />
          </StatPair>
        </StatRow>

        <MainRow>
          <ViewsChart data={chart} range={range} onRangeChange={setRange} />
          <SideList
            title="Top performing"
            menu={[
              { label: "All content", icon: <IconVideo />, href: "/studio/content" },
              { label: "Upload", icon: <IconUpload />, href: "/studio/upload" },
            ]}
            highlight={
              channelMonth
                ? {
                    title: "Last 28 days",
                    note: against(channelMonth.deltas.views) ?? "Views across every video",
                    value: compactNumber(channelMonth.totals.views),
                    trend: viewTrend(channelMonth.timeSeries),
                  }
                : undefined
            }
            rows={(channelMonth?.topVideos ?? []).slice(0, 5).map((row) => ({
              id: row.videoId,
              title: row.title,
              note: `${row.watchHours.toLocaleString("en-AU", { maximumFractionDigits: 1 })}h watched`,
              value: compactNumber(row.views),
              percent: Math.round(row.completionRate),
              percentTitle: "How much of it people watch on average",
              href: `/video/${row.videoId}`,
            }))}
            emptyText={channelMonth ? "Nothing watched in the last 28 days yet." : "Loading…"}
            viewAllHref="/studio/analytics"
            viewAllLabel="Full analytics"
          />
        </MainRow>

        <Panel title="Your channel at a glance" note="How people watch, and what is waiting for you" line={false}>
          <Tiles
            items={[
              {
                label: "Unique viewers",
                value: month ? compactNumber(month.totals.uniqueViewers) : "…",
                note: against(month?.deltas.uniqueViewers),
              },
              {
                label: "Watch time",
                value: month ? formatWatchHours(month.totals.watchTimeSeconds) : "…",
                note: against(month?.deltas.watchTime),
              },
              {
                label: "Completion rate",
                value: month ? formatPercent(month.totals.completionRate, 0) : "…",
                note: month ? `${formatDuration(month.totals.averageViewDuration)} on average` : undefined,
              },
              {
                label: "Awaiting review",
                value: String(pending.length),
                note: "Videos being checked",
                href: "/studio/content",
              },
              {
                label: "Held comments",
                value: String(held.length),
                note: held.length > 0 ? "Need a decision" : "Nothing to decide",
                href: "/studio/comments",
              },
              {
                label: "Drafts",
                value: String(drafts.length),
                note: "Unfinished",
                href: "/studio/content",
              },
            ]}
          />
        </Panel>

        <Panel
          title="Recent uploads"
          note="Your most recent videos"
          flush
          tools={
            <div className="mhd-panel-tools">
              <Button variant="secondary" href="/studio/content">
                All content
              </Button>
              <Link href="/studio/upload" className="mhd-btn mhd-btn-ink">
                <IconUpload />
                New video
              </Link>
            </div>
          }
        >
          <DataTable
            rows={videos.slice(0, 6)}
            rowKey={(row) => row.id}
            emptyText={videosLoading ? "Loading…" : "Nothing uploaded yet. Upload a video to get started."}
            columns={[
              {
                key: "title",
                label: "Video",
                render: (row) => (
                  <CellMain
                    title={row.title}
                    note={formatDuration(row.durationSeconds)}
                    art={artworkStyle(row)}
                    href={row.status === "published" ? `/video/${row.id}` : undefined}
                  />
                ),
              },
              {
                key: "published",
                label: "Published",
                render: (row) => (row.publishedAt ? relativeTime(row.publishedAt) : "Not published"),
              },
              { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
              { key: "views", label: "Views", number: true, render: (row) => <b>{compactNumber(row.views)}</b> },
              { key: "comments", label: "Comments", number: true, render: (row) => compactNumber(row.commentCount) },
              {
                key: "actions",
                label: "Actions",
                render: (row) => (
                  <RowActions>
                    <ActionLink label={`Manage ${row.title}`} icon={<IconPencil />} href="/studio/content" />
                    {row.status === "published" ? (
                      <ActionLink label={`Watch ${row.title}`} icon={<IconExternalLink />} href={`/video/${row.id}`} />
                    ) : null}
                  </RowActions>
                ),
              },
            ]}
          />
        </Panel>

        <Panel
          title="Live schedule"
          note="Streams on your channel"
          flush
          tools={
            <Button variant="secondary" href="/studio/live">
              Manage
            </Button>
          }
        >
          <DataTable
            rows={liveEvents.slice(0, 5)}
            rowKey={(event) => event.id}
            emptyText={liveLoading ? "Loading…" : "No streams scheduled. Schedule one from Live."}
            columns={[
              { key: "title", label: "Stream", render: (event) => <CellMain title={event.title} /> },
              { key: "start", label: "Starts", render: (event) => formatDateTime(event.scheduledStart) },
              {
                key: "status",
                label: "Status",
                render: (event) =>
                  event.status === "live" ? (
                    <LiveBadge />
                  ) : (
                    <Badge
                      tone={
                        event.status === "upcoming"
                          ? "scheduled"
                          : event.status === "cancelled"
                            ? "rejected"
                            : "archived"
                      }
                      className="capitalize"
                    >
                      {event.status}
                    </Badge>
                  ),
              },
              {
                key: "peak",
                label: "Most watching",
                number: true,
                render: (event) => (event.peakViewers > 0 ? compactNumber(event.peakViewers) : "—"),
              },
            ]}
          />
        </Panel>
      </DashboardPage>
    </>
  );
}

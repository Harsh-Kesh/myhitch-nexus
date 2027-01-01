"use client";

// Studio → Revenue: the channel's share of the MYHitch earnings pool (earningPool.ts).
import { IconClock, IconEye, IconMessageCircle, IconThumbUp, IconUserPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import type { ContentGroup, PoolSettings } from "@/lib/earningPool";
import { compactNumber, formatCurrency } from "@/lib/utils";

interface Activity {
  id?: string;
  videoId?: string | null;
  title: string;
  group?: ContentGroup;
  contentGroup?: ContentGroup;
  views: number;
  watchSeconds: number;
  follows: number;
  likes: number;
  comments: number;
  share?: number;
  multiplier?: number;
  amountMinor?: number;
}

interface EarningsView {
  canEarn: boolean;
  settings: PoolSettings;
  thisMonth: { period: string; titles: Activity[] };
  periods: Array<{ period: string; poolMinor: number; currency: string; amountMinor: number; share: number; items: Activity[] }>;
}

const GROUP_LABEL: Record<ContentGroup, string> = { song: "Song", video: "Video", film: "Film" };

const monthName = (period: string) => {
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" });
};
const minutes = (seconds: number) => `${compactNumber(Math.round(seconds / 60))} min`;
const pct = (value: number) => `${(value * 100).toFixed(value > 0 && value < 0.001 ? 3 : 2)}%`;
const sum = (rows: Activity[], key: "views" | "watchSeconds" | "follows" | "likes" | "comments") =>
  rows.reduce((total, row) => total + row[key], 0);

const plural = (n: number, one: string) => `${compactNumber(n)} ${one}${n === 1 ? "" : "s"}`;

function activityColumns(withEarnings: boolean): Array<Column<Activity>> {
  const columns: Array<Column<Activity>> = [
    {
      key: "title",
      header: "Content",
      sortValue: (row) => row.title,
      cell: (row) => (
        <span className="block min-w-0 max-w-[16rem]">
          <span className="block truncate text-fg" title={row.title}>{row.title}</span>
          <span className="text-xs text-fg-subtle">{GROUP_LABEL[(row.contentGroup ?? row.group) as ContentGroup] ?? "Video"}</span>
        </span>
      ),
    },
    { key: "views", header: "Views", align: "right", sortValue: (r) => r.views, cell: (r) => <span className="nx-tnum">{compactNumber(r.views)}</span> },
    { key: "watch", header: "Watch time", align: "right", secondary: true, sortValue: (r) => r.watchSeconds, cell: (r) => <span className="nx-tnum">{minutes(r.watchSeconds)}</span> },
    {
      key: "response",
      header: "Follows, likes, comments",
      secondary: true,
      sortValue: (r) => r.follows + r.likes + r.comments,
      cell: (r) => (
        <span className="nx-tnum text-fg-muted">
          {plural(r.follows, "follow")}, {plural(r.likes, "like")}, {plural(r.comments, "comment")}
        </span>
      ),
    },
  ];
  if (withEarnings) {
    columns.push(
      { key: "share", header: "Share of pool", align: "right", sortValue: (r) => r.share ?? 0, cell: (r) => <span className="nx-tnum">{pct(r.share ?? 0)}</span> },
      {
        key: "amount",
        header: "Earnings",
        align: "right",
        sortValue: (r) => r.amountMinor ?? 0,
        cell: (r) => <span className="nx-tnum font-medium text-fg">{formatCurrency(r.amountMinor ?? 0)}</span>,
      },
    );
  }
  return columns;
}

export function EarningsPoolCard({ channelId }: { channelId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["studio-earnings", channelId],
    queryFn: async (): Promise<EarningsView> => {
      const res = await fetch(`/api/studio/earnings/?channelId=${encodeURIComponent(channelId)}`);
      const body = (await res.json().catch(() => ({}))) as EarningsView & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't load your earnings.");
      return body;
    },
  });
  const [picked, setPicked] = React.useState<string | null>(null);

  if (isLoading) return <div className="nx-skeleton h-48 rounded-lg" />;
  if (error || !data) {
    return (
      <Card>
        <CardHeader title="MYHitch earnings pool" />
        <CardBody>
          <p className="text-sm text-fg-muted">{error instanceof Error ? error.message : "Couldn't load your earnings."}</p>
        </CardBody>
      </Card>
    );
  }

  const { settings, thisMonth, periods } = data;
  const month = periods.find((p) => p.period === picked) ?? periods[0] ?? null;
  const w = settings.weights;
  const factors = [
    ["Views", w.views],
    ["Watch time", w.watchTime],
    ["Follows", w.follows],
    ["Likes", w.likes],
    ["Comments", w.comments],
  ] as const;

  return (
    <Card className="min-w-0 max-w-full">
      <CardHeader
        title="MYHitch earnings pool"
        description={`Every month MYHitch shares A$1 of every A$${compactNumber(settings.ratio)} it earns between creators, by how people watch and respond to their songs, videos and films.`}
      />
      <CardBody className="space-y-5">
        {!data.canEarn ? (
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-4 text-sm text-fg-muted">
            <span className="font-medium text-fg">Your channel doesn&apos;t earn from the pool yet.</span> Earnings go to verified
            business accounts. Your activity is still shown below.
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="text-sm font-medium text-fg">How your share is worked out</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {factors.map(([label, bp]) => (
                <li key={label}>
                  <Badge tone="neutral" size="sm">
                    {label} {bp / 100}%
                  </Badge>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-relaxed text-fg-subtle">
              Each title scores its share of all views, watch time, follows from its page, likes and comments on the
              site that month. Your own channel&apos;s plays, likes and comments don&apos;t count.
            </p>
          </div>
          <div>
            <p className="text-sm font-medium text-fg">Longer content counts for more</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              <li><Badge tone="outline" size="sm">Songs {settings.multipliers.song.toFixed(1)}×</Badge></li>
              <li><Badge tone="outline" size="sm">Videos {settings.multipliers.video.toFixed(1)}×</Badge></li>
              <li><Badge tone="outline" size="sm">Films {settings.multipliers.film.toFixed(1)}×</Badge></li>
            </ul>
          </div>
        </div>

        <div>
          <p className="text-sm font-medium text-fg">{monthName(thisMonth.period)} so far</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            <Stat label="Views" value={compactNumber(sum(thisMonth.titles, "views"))} icon={<IconEye />} />
            <Stat label="Watch time" value={minutes(sum(thisMonth.titles, "watchSeconds"))} icon={<IconClock />} />
            <Stat label="Follows" value={compactNumber(sum(thisMonth.titles, "follows"))} icon={<IconUserPlus />} />
            <Stat label="Likes" value={compactNumber(sum(thisMonth.titles, "likes"))} icon={<IconThumbUp />} />
            <Stat label="Comments" value={compactNumber(sum(thisMonth.titles, "comments"))} icon={<IconMessageCircle />} />
          </div>
          <p className="mt-2 text-xs text-fg-subtle">
            Earnings for {monthName(thisMonth.period)} are worked out after the month ends, once MYHitch&apos;s income for it is in.
          </p>
        </div>

        <div className="border-t border-border pt-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-fg">Paid months</p>
              {month ? (
                <p className="mt-0.5 text-xs text-fg-muted">
                  {monthName(month.period)}: <span className="font-medium text-fg">{formatCurrency(month.amountMinor, month.currency)}</span>{" "}
                  from a {formatCurrency(month.poolMinor, month.currency)} pool ({pct(month.share)} of it). Added to your balance.
                </p>
              ) : null}
            </div>
            {periods.length > 1 ? (
              <Select
                aria-label="Month"
                sizeVariant="sm"
                className="w-44"
                value={month?.period ?? ""}
                onChange={(event) => setPicked(event.target.value)}
              >
                {periods.map((p) => (
                  <option key={p.period} value={p.period}>{monthName(p.period)}</option>
                ))}
              </Select>
            ) : null}
          </div>
          {month ? (
            <div className="mt-3 min-w-0 max-w-full overflow-x-auto">
              <DataTable
                dense
                caption={`Earnings by title, ${monthName(month.period)}`}
                columns={activityColumns(true)}
                rows={month.items}
                rowKey={(row) => row.videoId ?? row.title}
              />
            </div>
          ) : (
            <p className="mt-3 rounded border border-dashed border-border px-3 py-4 text-center text-sm text-fg-subtle">
              No paid months yet. Your first one appears here once MYHitch finalises a month you had activity in.
            </p>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

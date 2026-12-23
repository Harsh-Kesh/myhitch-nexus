"use client";

import { IconEye, IconRefresh } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import type { AnalyticsRange } from "@/lib/mock-api/types";
import { compactNumber, cn, formatDate, formatNumber } from "@/lib/utils";
import { BarChart, Button, ChartCard, Select, StatCard, type BarDatum } from "./dashboard";

interface ViewsPoint {
  date: string;
  views: number;
  watchHours: number;
  uniqueViewers: number;
}

export interface ViewsData {
  totals: { views: number; uniqueViewers: number };
  deltas: { views: number | null };
  timeSeries: ViewsPoint[];
}

export const PERIODS: Record<AnalyticsRange, string> = {
  "7d": "Last 7 days",
  "28d": "Last 28 days",
  "90d": "Last 90 days",
  "365d": "Last 12 months",
};

const hours = (value: number) =>
  `${value.toLocaleString("en-AU", { maximumFractionDigits: value < 10 ? 1 : 0 })}h`;

/** Days as they are, or gathered into weeks (90 days) or calendar months (a year). */
function viewBars(points: ViewsPoint[], range: AnalyticsRange): BarDatum[] {
  const groups: Array<{ key: string; label: string; points: ViewsPoint[] }> = [];
  points.forEach((point, index) => {
    const key =
      range === "365d"
        ? point.date.slice(0, 7)
        : range === "90d"
          ? // Counted back from today, so the last bar is always a full week.
            String(Math.floor((points.length - 1 - index) / 7))
          : point.date;
    const last = groups[groups.length - 1];
    if (last?.key === key) {
      last.points.push(point);
      return;
    }
    const label =
      range === "365d"
        ? new Intl.DateTimeFormat("en-GB", { month: "short" }).format(new Date(point.date))
        : formatDate(point.date, "short");
    groups.push({ key, label, points: [point] });
  });
  const total = (list: ViewsPoint[], pick: (point: ViewsPoint) => number) =>
    list.reduce((sum, point) => sum + pick(point), 0);
  return groups.map((group) => ({
    label: range === "90d" ? `Week of ${group.label}` : group.label,
    axisLabel: group.label,
    values: [total(group.points, (point) => point.views)],
    details: [
      { label: "Watch time", value: hours(total(group.points, (point) => point.watchHours)) },
      // Viewers can't be added up across days without counting people twice.
      ...(group.points.length === 1
        ? [{ label: "Unique viewers", value: formatNumber(group.points[0].uniqueViewers) }]
        : []),
    ],
  }));
}

/** Ten or so points for a card's small line. Nothing to draw when there were no views. */
export function viewTrend(points: ViewsPoint[] = []): number[] | undefined {
  if (!points.some((point) => point.views > 0)) return undefined;
  const size = Math.max(1, Math.ceil(points.length / 12));
  const trend: number[] = [];
  for (let end = points.length; end > 0; end -= size) {
    trend.unshift(
      points.slice(Math.max(0, end - size), end).reduce((sum, point) => sum + point.views, 0),
    );
  }
  return trend;
}

/** For a card's change chip. No chip when nothing changed, as it would still point up. */
export const percentChange = (delta: number | null | undefined) =>
  typeof delta === "number" && delta.toFixed(1) !== "0.0" && delta.toFixed(1) !== "-0.0"
    ? Number(delta.toFixed(1))
    : undefined;

/** The main-colour card: views over the last 28 days or 12 months. */
export function ViewsCard({
  month,
  year,
  unavailable,
}: {
  month?: ViewsData;
  year?: ViewsData;
  /** Set when the figures could not be loaded, for example for a role that may not see them. */
  unavailable?: boolean;
}) {
  const [period, setPeriod] = React.useState("month");
  const data = period === "month" ? month : year;
  return (
    <StatCard
      tone="brand"
      icon={<IconEye />}
      value={data ? compactNumber(data.totals.views) : unavailable ? "—" : "…"}
      label={`Views, ${period === "month" ? "last 28 days" : "last 12 months"}`}
      note={
        data
          ? `${compactNumber(data.totals.uniqueViewers)} unique viewers`
          : unavailable
            ? "Not available for this account"
            : undefined
      }
      change={percentChange(data?.deltas.views)}
      changeTitle={period === "month" ? "Compared with the 28 days before" : "Compared with the year before"}
      trend={viewTrend(data?.timeSeries)}
      toggle={{
        label: "Views over",
        options: [
          { id: "month", label: "Month" },
          { id: "year", label: "Year" },
        ],
        value: period,
        onChange: setPeriod,
      }}
    />
  );
}

/** The wide chart card: views in bars, with its own period. */
export function ViewsChart({
  data,
  range,
  onRangeChange,
}: {
  data?: ViewsData;
  range: AnalyticsRange;
  onRangeChange: (range: AnalyticsRange) => void;
}) {
  const watched = data?.timeSeries.reduce((sum, point) => sum + point.watchHours, 0) ?? 0;
  return (
    <ChartCard
      title="Views and watch time"
      value={data ? formatNumber(data.totals.views) : "…"}
      note={data ? `${hours(watched)} watched in the ${PERIODS[range].toLowerCase()}` : "Loading…"}
      tools={
        <Select
          aria-label="Chart period"
          value={range}
          onChange={(event) => onRangeChange(event.target.value as AnalyticsRange)}
        >
          {(Object.keys(PERIODS) as AnalyticsRange[]).map((key) => (
            <option key={key} value={key}>
              {PERIODS[key]}
            </option>
          ))}
        </Select>
      }
    >
      <BarChart
        data={data ? viewBars(data.timeSeries, range) : []}
        series={["Views"]}
        format={formatNumber}
        formatAxis={compactNumber}
        whole
        emptyText={data ? "No views in this period yet. They appear here as people watch." : "Loading…"}
      />
    </ChartCard>
  );
}

/** Loads the page's figures again. */
export function RefreshButton() {
  const client = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  return (
    <Button
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={async () => {
        setBusy(true);
        await client.refetchQueries({ type: "active" }).catch(() => {});
        setBusy(false);
      }}
    >
      <IconRefresh className={cn(busy && "mhd-spin")} />
      Refresh
    </Button>
  );
}

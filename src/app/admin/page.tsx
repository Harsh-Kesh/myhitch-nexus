"use client";

import {
  IconBroadcast,
  IconChartBar,
  IconCoin,
  IconListCheck,
  IconUsers,
} from "@tabler/icons-react";
import {
  BarChart,
  ChartCard,
  DashboardPage,
  DataTable,
  MainRow,
  MiniStat,
  Panel,
  SideList,
  StatCard,
  StatPair,
  StatRow,
  Tiles,
  TitleBar,
} from "@/components/dashboard/dashboard";
import { RefreshButton, ViewsCard } from "@/components/dashboard/views";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { channelById } from "@/lib/mock-api/data/channels";
import {
  useAdminAnalytics,
  useAdminSummary,
  useAuditLog,
  useModerationQueue,
} from "@/lib/mock-api/hooks";
import { compactNumber, formatCurrency, formatDate, formatNumber, relativeTime } from "@/lib/utils";

const QUEUES = [
  { key: "pendingContent", label: "Pending comments", note: "Awaiting first review", href: "/admin/reviews?queue=pending-review" },
  { key: "reportedContent", label: "Reported", note: "Flagged by viewers", href: "/admin/reviews?queue=reported" },
  { key: "copyrightClaims", label: "Copyright claims", note: "Rights disputes", href: "/admin/reports", urgent: true },
  { key: "liveIncidents", label: "Live incidents", note: "Active streams needing attention", href: "/admin/reviews?queue=live-incident", urgent: true },
  { key: "campaignsAwaitingApproval", label: "Campaigns", note: "Advertising awaiting approval", href: "/admin/ads" },
] as const;

const SEVERITY_TONE = { critical: "danger", warning: "warning", notice: "info", info: "neutral" } as const;

export default function AdminDashboardPage() {
  const { data: summary, isError: summaryUnavailable } = useAdminSummary();
  // Shown while loading, and in place of figures this account is not allowed to see.
  const blank = summaryUnavailable ? "—" : "…";
  const { data: month, isError: viewsUnavailable } = useAdminAnalytics("28d");
  const { data: year } = useAdminAnalytics("365d");
  const { data: queue = [], isLoading: queueLoading, isError: queueUnavailable } = useModerationQueue();
  const { data: audit = [], isLoading: auditLoading, isError: auditUnavailable } = useAuditLog();

  const open = queue.filter((item) => item.status === "open");
  const urgent = open.filter((item) => item.priority === "urgent" || item.priority === "high");
  const total = (key: "reviews" | "reports") =>
    summary?.trend.reduce((sum, day) => sum + day[key], 0) ?? 0;

  return (
    <DashboardPage>
      <TitleBar title="Platform overview" subtitle="Moderation load, live operations and platform health.">
        <RefreshButton />
        <Button variant="primary" href="/admin/reviews">
          <IconListCheck />
          Open review queue
        </Button>
      </TitleBar>

      <StatRow>
        <StatCard
          tone="deep"
          icon={<IconCoin />}
          value={summary ? formatCurrency(summary.revenue30d.amount, "AUD", { compact: true }) : blank}
          label="Revenue, last 30 days"
          note={
            summary
              ? `${formatCurrency(summary.payoutsDue.amount, "AUD", { compact: true })} in payouts due`
              : summaryUnavailable
                ? "Not available for this account"
                : undefined
          }
          menu={[
            { label: "Open finance", icon: <IconCoin />, href: "/admin/finance" },
            { label: "Full analytics", icon: <IconChartBar />, href: "/admin/analytics" },
          ]}
        />
        <ViewsCard month={month} year={year} unavailable={viewsUnavailable} />
        <StatPair>
          <MiniStat
            tone="solid"
            icon={<IconUsers />}
            value={summary ? compactNumber(summary.totalUsers) : blank}
            label="Total users"
          />
          <MiniStat
            tone="plain"
            icon={<IconBroadcast />}
            value={summary ? String(summary.activeLiveEvents) : blank}
            label="Live now"
          />
        </StatPair>
      </StatRow>

      <MainRow>
        <ChartCard
          title="Moderation load"
          value={summary ? formatNumber(total("reviews") + total("reports")) : blank}
          note="Reviews completed and new reports, last 30 days"
        >
          <BarChart
            data={(summary?.trend ?? []).map((day) => ({
              label: formatDate(day.date, "short"),
              values: [day.reviews, day.reports],
            }))}
            series={["Reviews completed", "New reports"]}
            totalLabel="Reviews and reports"
            format={formatNumber}
            formatAxis={compactNumber}
            whole
            emptyText={
              summary
                ? "No reviews or reports in the last 30 days."
                : summaryUnavailable
                  ? "Not available for this account."
                  : "Loading…"
            }
          />
        </ChartCard>
        <SideList
          title="Needs attention"
          menu={[
            { label: "Review queue", icon: <IconListCheck />, href: "/admin/reviews" },
          ]}
          highlight={{
            title: "Open in the queue",
            note: "High and urgent are listed below",
            value: queueLoading ? "…" : queueUnavailable ? "—" : formatNumber(open.length),
          }}
          rows={urgent.slice(0, 6).map((item) => ({
            id: item.id,
            title: item.title,
            note: [channelById(item.channelId)?.name, relativeTime(item.submittedAt)].filter(Boolean).join(", "),
            tag: {
              label: item.priority === "urgent" ? "Urgent" : "High",
              tone: item.priority === "urgent" ? "danger" : "slow",
            },
            href: "/admin/reviews",
          }))}
          emptyText={
            queueLoading
              ? "Loading…"
              : queueUnavailable
                ? "The review queue is not available for this account."
                : "Nothing urgent. The queue is under control."
          }
          viewAllHref="/admin/reviews"
        />
      </MainRow>

      <Panel title="Waiting for a decision" note="Everything the team still has to look at" line={false}>
        <Tiles
          items={QUEUES.map((item) => ({
            label: item.label,
            value: summary ? formatNumber(summary[item.key]) : blank,
            note: item.note,
            href: item.href,
            danger: "urgent" in item && (summary?.[item.key] ?? 0) > 0,
          }))}
        />
      </Panel>

      <Panel
        title="Recent platform activity"
        note="Every administrative action is recorded"
        flush
        tools={
          <Button variant="secondary" href="/admin/audit-logs">
            Full audit log
          </Button>
        }
      >
        <DataTable
          rows={audit.slice(0, 8)}
          rowKey={(entry) => entry.id}
          emptyText={
            auditLoading
              ? "Loading…"
              : auditUnavailable
                ? "The audit log is not available for this account."
                : "No activity yet."
          }
          columns={[
            { key: "action", label: "Action", render: (entry) => <code className="font-mono text-sm text-accent">{entry.action}</code> },
            { key: "reason", label: "Reason", render: (entry) => <span className="line-clamp-2 min-w-48 max-w-xl">{entry.reason}</span> },
            { key: "actor", label: "By", render: (entry) => entry.actor },
            { key: "when", label: "When", render: (entry) => <span className="whitespace-nowrap">{relativeTime(entry.createdAt)}</span> },
            {
              key: "severity",
              label: "Severity",
              render: (entry) => (
                <Badge tone={SEVERITY_TONE[entry.severity]} className="capitalize">
                  {entry.severity}
                </Badge>
              ),
            },
          ]}
        />
      </Panel>
    </DashboardPage>
  );
}

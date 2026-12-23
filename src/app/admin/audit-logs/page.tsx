"use client";

import {
  IconAlertOctagon,
  IconAlertTriangle,
  IconDownload,
  IconFileText,
  IconInfoCircle,
} from "@tabler/icons-react";
import * as React from "react";
import { Filters, SearchField, Select as FilterSelect } from "@/components/dashboard/dashboard";
import { PageBody, PageHeader } from "@/components/layout/workspace-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, Stat } from "@/components/ui/card";
import { EmptyState, TableSkeleton } from "@/components/ui/empty-state";
import { looksLikeRealId } from "@/lib/mock-api";
import { useAuditLog, useCurrentUser } from "@/lib/mock-api/hooks";
import { csvSection, downloadCsv } from "@/lib/csv";
import type { AuditLogEntry } from "@/lib/mock-api/types";
import { cn, formatDateTime, relativeTime } from "@/lib/utils";

const SEVERITY_TONE = {
  info: "neutral",
  notice: "info",
  warning: "warning",
  critical: "danger",
} as const;

export default function AuditLogPage() {
  const { data: user } = useCurrentUser();
  const isRealAdmin = Boolean(user?.id && looksLikeRealId(user.id));
  const [query, setQuery] = React.useState("");
  const [severity, setSeverity] = React.useState("");
  const [targetType, setTargetType] = React.useState("");

  const { data: entries = [], isLoading } = useAuditLog({
    query: query || undefined,
    severity: (severity || undefined) as AuditLogEntry["severity"] | undefined,
    targetType: targetType || undefined,
  });

  const { data: allEntries = [] } = useAuditLog();

  const targetTypes = Array.from(
    new Set(allEntries.map((entry) => entry.targetType)),
  ).sort();

  const counts = {
    critical: allEntries.filter((e) => e.severity === "critical").length,
    warning: allEntries.filter((e) => e.severity === "warning").length,
    notice: allEntries.filter((e) => e.severity === "notice").length,
  };

  return (
    <>
      <PageHeader
        title="Audit log"
        description="An immutable record of every administrative and publishing action. Filter by actor, severity or target."
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={entries.length === 0}
            onClick={() =>
              downloadCsv(`nexus-audit-log-${new Date().toISOString().slice(0, 10)}.csv`, [
                csvSection(
                  "Audit log",
                  ["When", "Who", "Role", "Action", "Severity", "Target type", "Target", "Reason"],
                  entries.map((entry) => [
                    entry.createdAt,
                    entry.actor,
                    entry.actorRole,
                    entry.action,
                    entry.severity,
                    entry.targetType,
                    entry.targetId,
                    entry.reason,
                  ]),
                ),
              ])
            }
          >
            <IconDownload />
            Export
          </Button>
        }
      />

      <PageBody>
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Total entries" value={String(allEntries.length)} icon={<IconFileText />} />
          <Stat icon={<IconAlertOctagon />} label="Critical" value={String(counts.critical)} invertDelta />
          <Stat icon={<IconAlertTriangle />} label="Warning" value={String(counts.warning)} invertDelta />
          <Stat icon={<IconInfoCircle />} label="Notice" value={String(counts.notice)} />
        </div>

        <Filters>
          <SearchField
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search action, actor, reason or target id"
            aria-label="Search action, actor, reason or target id"
          />
          <FilterSelect
            value={severity}
            onChange={(event) => setSeverity(event.target.value)}
            aria-label="Filter by severity"
          >
            <option value="">All severities</option>
            <option value="info">Info</option>
            <option value="notice">Notice</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
          </FilterSelect>
          <FilterSelect
            value={targetType}
            onChange={(event) => setTargetType(event.target.value)}
            aria-label="Filter by target type"
          >
            <option value="">All target types</option>
            {targetTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </FilterSelect>
          {(query || severity || targetType) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery("");
                setSeverity("");
                setTargetType("");
              }}
            >
              Clear filters
            </Button>
          )}
        </Filters>

        {isLoading ? (
          <TableSkeleton rows={10} cols={4} />
        ) : entries.length === 0 ? (
          <EmptyState
            icon={<IconFileText />}
            title="No matching entries"
            description="Try widening the filters."
          />
        ) : (
          <Card>
            <CardBody className="p-0">
              <ol className="divide-y divide-border">
                {entries.map((entry) => (
                  <li key={entry.id} className="flex gap-4 px-5 py-4">
                    <span
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        entry.severity === "critical"
                          ? "bg-danger"
                          : entry.severity === "warning"
                            ? "bg-warning"
                            : entry.severity === "notice"
                              ? "bg-info"
                              : "bg-fg-subtle",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="font-mono text-xs font-medium text-accent">
                          {entry.action}
                        </code>
                        <Badge tone={SEVERITY_TONE[entry.severity]} size="sm">
                          {entry.severity}
                        </Badge>
                        <Badge tone="outline" size="sm">
                          {entry.targetType}
                        </Badge>
                      </div>

                      <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">
                        {entry.reason}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-fg-subtle">
                        <span>
                          <span className="text-fg-muted">{entry.actor}</span> ·{" "}
                          {entry.actorRole}
                        </span>
                        <span className="font-mono">{entry.targetId}</span>
                        <span className="font-mono">{entry.ip}</span>
                        <span className="nx-tnum" title={formatDateTime(entry.createdAt)}>
                          {relativeTime(entry.createdAt)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        )}

        <p className="text-xs leading-relaxed text-fg-subtle">
          {isRealAdmin
            ? "Entries can't be edited or removed here. How long they are kept hasn't been decided yet."
            : "In production this log would be append-only and retained per the platform retention policy. Here it lives in browser memory and reseeds on reload."}
        </p>
      </PageBody>
    </>
  );
}

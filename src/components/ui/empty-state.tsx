"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: { label: string; href?: string; onClick?: () => void };
  secondaryAction?: { label: string; href?: string; onClick?: () => void };
  className?: string;
  compact?: boolean;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  className,
  compact,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "nx-empty flex flex-col items-center justify-center rounded-lg bg-gradient-to-b from-surface-2/70 to-transparent text-center",
        compact ? "px-5 py-10" : "px-6 py-20",
        className,
      )}
    >
      {icon ? (
        <span className="mb-4 inline-flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent [&_svg]:size-6">
          {icon}
        </span>
      ) : null}
      <p className="nx-wide font-display text-xl font-semibold text-fg">{title}</p>
      {description ? (
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-fg-muted">
          {description}
        </p>
      ) : null}
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {action ? (
            <Button variant="primary" href={action.href} onClick={action.onClick}>
              {action.label}
            </Button>
          ) : null}
          {secondaryAction ? (
            <Button
              variant="ghost"
              href={secondaryAction.href}
              onClick={secondaryAction.onClick}
            >
              {secondaryAction.label}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Skeletons -------------------------------- */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("nx-skeleton rounded", className)} />;
}

export function VideoCardSkeleton({ wide = true }: { wide?: boolean }) {
  return (
    <div className="space-y-2.5">
      <Skeleton className={cn("w-full rounded-lg", wide ? "aspect-video" : "aspect-[2/3]")} />
      <Skeleton className="h-4 w-[85%]" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  );
}

export function RailSkeleton({
  count = 6,
  wide = true,
}: {
  count?: number;
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "grid gap-4",
        wide
          ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 3xl:grid-cols-6"
          : "grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6",
      )}
    >
      {Array.from({ length: count }, (_, index) => (
        <VideoCardSkeleton key={index} wide={wide} />
      ))}
    </div>
  );
}

/** A column of small cards, picture beside text, as in a "Related" list. */
export function RowListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex gap-3">
          <div className="nx-skeleton aspect-video w-40 shrink-0 rounded-lg sm:w-48" />
          <div className="min-w-0 flex-1 pt-1">
            <div className="nx-skeleton h-4 w-full rounded" />
            <div className="nx-skeleton mt-2 h-4 w-2/3 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-border rounded-lg border border-border">
      {Array.from({ length: rows }, (_, rowIndex) => (
        <div key={rowIndex} className="flex items-center gap-4 px-4 py-3.5">
          {Array.from({ length: cols }, (_, colIndex) => (
            <Skeleton
              key={colIndex}
              className={cn("h-4", colIndex === 0 ? "flex-[2]" : "flex-1")}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

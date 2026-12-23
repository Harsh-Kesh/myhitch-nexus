"use client";

import * as React from "react";
import type { DashboardSearch, SearchResult } from "./dashboard";

export interface SearchEntry {
  id: string;
  title: string;
  /** Shown on the right, for example a status. */
  note?: string;
  /** Heading in the results, and what the filter button narrows to. */
  group: string;
  href: string;
  /** More words to match on, for example an email address. */
  keywords?: string;
}

const PER_GROUP = 6;

/**
 * The search box in a workspace's top bar. `active` turns true once something is typed, so
 * a workspace only loads the lists it searches when they are needed.
 */
export function useDashboardSearch(placeholder: string, groups: string[]) {
  const [query, setQuery] = React.useState("");
  const [scope, setScope] = React.useState("all");
  const wanted = query.trim().toLowerCase();

  const bind = (entries: SearchEntry[], loading: boolean): DashboardSearch => {
    const taken: Record<string, number> = {};
    const results: SearchResult[] = !wanted
      ? []
      : groups.flatMap((group) =>
          entries.filter((entry) => {
            if (entry.group !== group || (scope !== "all" && scope !== group)) return false;
            if (!`${entry.title} ${entry.keywords ?? ""}`.toLowerCase().includes(wanted)) return false;
            taken[group] = (taken[group] ?? 0) + 1;
            return taken[group] <= PER_GROUP;
          }),
        );
    return {
      value: query,
      onChange: setQuery,
      placeholder,
      results,
      loading: loading && results.length === 0,
      scopes: [
        { id: "all", label: "Everything" },
        ...groups.map((group) => ({ id: group, label: `${group} only` })),
      ],
      scope,
      onScopeChange: setScope,
    };
  };

  return { active: wanted !== "", bind };
}

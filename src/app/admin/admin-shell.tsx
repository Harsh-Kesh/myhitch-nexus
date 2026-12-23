"use client";

import {
  IconBroadcast,
  IconBuildingCommunity,
  IconBuildingSkyscraper,
  IconChartBar,
  IconCoin,
  IconFileText,
  IconGavel,
  IconLayoutDashboard,
  IconListCheck,
  IconSettings,
  IconSpeakerphone,
  IconUsers,
  IconVideo,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useDashboardSearch } from "@/components/dashboard/use-dashboard-search";
import { WorkspaceShell, navEntries } from "@/components/layout/workspace-shell";
import { getAdminUsers, getOrganisations } from "@/lib/mock-api";
import { qk, useAdminSummary, useCurrentUser, useSearchVideos } from "@/lib/mock-api/hooks";
import { titleCase } from "@/lib/utils";


interface AdminNavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  /** Which scoped tiers can use this page — a UX complement to the real server-side
   * checks (docs/openapi.yaml's matrix), never a substitute for them: hiding a link a
   * tier can't use avoids a dead-end 403, it doesn't do the actual enforcing. */
  }

export function AdminShell({ children }: { children: React.ReactNode }) {
  // Every admin data function (getModerationQueue, getAdminUsers, ...) branches
  // real/mock on store.user.id, which only gets hydrated to the real signed-in
  // account once useCurrentUser() resolves and calls applyRealAccount() — see
  // mock-api/index.ts's header comment on that function. Without gating children on
  // it, a page's own queries (e.g. useModerationQueue() in /admin/reviews) fire in
  // the same render pass as this shell, before that hydration has happened, and
  // permanently cache the wrong (mock) branch's result — found by actually logging
  // in as a real admin and seeing the seeded mock queue instead of the real one.
  const { isLoading: isUserLoading } = useCurrentUser();
  // Waits for the account for the same reason: asked too early, it kept the sample totals
  // and the overview showed them as if they were real.
  const { data: summary } = useAdminSummary(!isUserLoading);

  // The same lists the Users, Organisations and Content pages load, fetched on first search.
  const { active: searching, bind: bindSearch } = useDashboardSearch("Search users, organisations and content", [
    "Users",
    "Organisations",
    "Content",
    "Pages",
  ]);
  const { data: users = [], isFetching: usersLoading } = useQuery({
    queryKey: qk.adminUsers,
    queryFn: getAdminUsers,
    enabled: searching,
  });
  const { data: organisations = [], isFetching: organisationsLoading } = useQuery({
    queryKey: qk.organisations,
    queryFn: getOrganisations,
    enabled: searching,
  });
  const { data: catalogue, isFetching: videosLoading } = useSearchVideos({ pageSize: 200 }, { enabled: searching });
  const videos = catalogue?.items ?? [];

    const reviewCount =
    (summary?.pendingContent ?? 0) +
    (summary?.reportedContent ?? 0) +
    (summary?.copyrightClaims ?? 0) +
    (summary?.liveIncidents ?? 0) +
    (summary?.verificationQueue ?? 0);

  const groups: Array<{ title?: string; items: AdminNavItem[] }> = [
    {
      items: [
        { href: "/admin", label: "Dashboard", icon: <IconLayoutDashboard />},
        { href: "/admin/analytics", label: "Analytics", icon: <IconChartBar />},
        {
          href: "/admin/reviews",
          label: "Review queue",
          icon: <IconListCheck />,
          badge: reviewCount,
        },
      ],
    },
    {
      title: "Manage",
      items: [
        { href: "/admin/users", label: "Users", icon: <IconUsers />},
        {
          href: "/admin/organisations",
          label: "Organisations",
          icon: <IconBuildingCommunity />,
        },
        {
          href: "/admin/enterprise",
          label: "Enterprise",
          icon: <IconBuildingSkyscraper />,
        },
        { href: "/admin/content", label: "Content", icon: <IconVideo />},
        { href: "/admin/live", label: "Live", icon: <IconBroadcast />},
        {
          href: "/admin/ads",
          label: "Advertising",
          icon: <IconSpeakerphone />,
          badge: summary?.campaignsAwaitingApproval,
        },
      ],
    },
    {
      title: "Oversight",
      items: [
        { href: "/admin/finance", label: "Finance", icon: <IconCoin />},
        {
          href: "/admin/reports",
          label: "Cases",
          icon: <IconGavel />,
        },
        {
          href: "/admin/audit-logs",
          label: "Audit log",
          icon: <IconFileText />,
        },
        { href: "/admin/settings", label: "Settings", icon: <IconSettings />},
      ],
    },
  ];

  return (
    <WorkspaceShell
      workspace={{
        title: "Admin console",
        subtitle: "Platform operations",
        href: "/admin",
      }}
      accentLabel="Admin"
      groups={groups}
      search={bindSearch(
        [
          ...users.map((user) => ({
            id: user.id,
            title: user.name,
            note: titleCase(user.status),
            keywords: user.email,
            group: "Users",
            href: `/admin/users?q=${encodeURIComponent(user.email)}`,
          })),
          ...organisations.map((organisation) => ({
            id: organisation.id,
            title: organisation.name,
            note: titleCase(organisation.verificationStatus),
            keywords: organisation.representativeEmail,
            group: "Organisations",
            href: "/admin/organisations",
          })),
          ...videos.map((video) => ({
            id: video.id,
            title: video.title,
            group: "Content",
            href: `/video/${video.id}`,
          })),
          ...navEntries(groups),
        ],
        usersLoading || organisationsLoading || videosLoading,
      )}
    >
      {isUserLoading ? null : children}
    </WorkspaceShell>
  );
}

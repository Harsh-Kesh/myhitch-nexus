"use client";

import { IconArrowLeft, IconLogout, IconSettings } from "@tabler/icons-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { useTheme } from "@/app/providers";
import { WorkspaceContext, useWorkspace } from "@/components/dashboard/context";
import {
  BackLink,
  DashboardShell,
  TitleBar,
  type DashboardSearch,
} from "@/components/dashboard/dashboard";
import type { SearchEntry } from "@/components/dashboard/use-dashboard-search";
import "@/components/dashboard/dashboard.css";
import "@/components/dashboard/nexus.css";
import { useCurrentUser, useLogout, useNotifications } from "@/lib/mock-api/hooks";
import { portalLogoutUrl } from "@/lib/portalSsoState";
import { assetPath, cn, relativeTime } from "@/lib/utils";

export interface WorkspaceNavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export interface WorkspaceNavGroup {
  title?: string;
  items: WorkspaceNavItem[];
}

/** The pages in a workspace's menu, for its search box. */
export const navEntries = (groups: WorkspaceNavGroup[]): SearchEntry[] =>
  groups.flatMap((group) =>
    group.items.map((item) => ({
      id: `page-${item.href}`,
      title: item.label,
      group: "Pages",
      href: item.href,
    })),
  );

/**
 * Shared frame for Creator Studio, Business Studio and Admin: the MYHitch dashboard
 * template (components/dashboard) with Nexus's logo, menu, search and theme switch.
 */
export function WorkspaceShell({
  workspace,
  groups,
  children,
  accentLabel,
  channels,
  activeChannelId,
  onSelectChannel,
  search,
}: {
  workspace: { title: string; href: string; subtitle?: string };
  groups: WorkspaceNavGroup[];
  children: React.ReactNode;
  accentLabel?: string;
  channels?: Array<{ id: string; name: string; role?: string }>;
  activeChannelId?: string;
  onSelectChannel?: (channelId: string) => void;
  search?: DashboardSearch;
}) {
  // Paths end in a slash (`trailingSlash`); the links in the menu do not.
  const pathname = usePathname().replace(/(.)\/$/, "$1");
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { data: user } = useCurrentUser();
  const { data: notifications = [], isLoading: notificationsLoading } = useNotifications();
  const logout = useLogout();
  const context = React.useMemo(() => ({ home: workspace.href }), [workspace.href]);

  const handleSignOut = () => {
    if (logout.isPending) return;
    logout.mutate(undefined, {
      // Then end the MYHitch portal session too, or the next sign-in would come straight
      // back into this account. The portal returns to Nexus's home page.
      onSuccess: () => {
        const portalLogout = portalLogoutUrl();
        if (portalLogout) window.location.assign(portalLogout);
        else router.push("/");
      },
    });
  };
  const signOutLabel = logout.isPending ? "Signing out…" : "Sign out";

  const active = groups
    .flatMap((group) => group.items)
    .find(
      (item) =>
        pathname === item.href ||
        (item.href !== workspace.href && pathname.startsWith(`${item.href}/`)),
    );

  const note =
    channels && channels.length > 1 ? (
      <select
        aria-label="Switch channel"
        value={activeChannelId}
        onChange={(event) => onSelectChannel?.(event.target.value)}
        className="mhd-field mhd-select w-full"
      >
        {channels.map((channel) => (
          <option key={channel.id} value={channel.id}>
            {channel.name} {channel.role ? `(${channel.role})` : ""}
          </option>
        ))}
      </select>
    ) : (
      workspace.subtitle
    );

  return (
    <WorkspaceContext.Provider value={context}>
      <DashboardShell
        logo={
          <Link href="/" aria-label="MYHitch Nexus home">
            <img
              className="mhd-brand-mark mhd-logo-light"
              src={assetPath("/images/brand/logo.png")}
              alt="MYHitch Nexus"
            />
            <img
              className="mhd-brand-mark mhd-logo-dark"
              src={assetPath("/images/brand/logo-dark.png")}
              alt="MYHitch Nexus"
            />
          </Link>
        }
        nav={groups.map((group, index) => ({
          // The first group is the workspace itself, so it carries its name.
          label: group.title ?? workspace.title,
          note: index === 0 ? note : undefined,
          items: group.items.map((item) => ({
            id: item.href,
            label: item.label,
            icon: item.icon,
            href: item.href,
            badge: item.badge ? String(item.badge) : undefined,
          })),
        }))}
        active={active?.href ?? ""}
        footer={[
          { id: "site", label: "Back to Nexus", icon: <IconArrowLeft />, href: "/" },
          {
            id: "sign-out",
            label: signOutLabel,
            icon: <IconLogout />,
            danger: true,
            onClick: handleSignOut,
          },
        ]}
        search={search}
        notifications={notifications.slice(0, 6).map((item) => ({
          id: item.id,
          title: item.title,
          detail: relativeTime(item.createdAt),
          href: item.href,
          unread: !item.read,
        }))}
        notificationsLoading={notificationsLoading}
        notificationsUnread={notifications.filter((item) => !item.read).length}
        notificationsFooter={{ label: "Notification preferences", href: "/account/notifications" }}
        user={
          user
            ? {
                name: user.name,
                email: user.email,
                note: accentLabel ? `${accentLabel} account` : undefined,
                avatarUrl: user.avatarUrl,
              }
            : undefined
        }
        userMenu={[
          { label: "Profile and settings", icon: <IconSettings />, href: "/account/profile" },
          { label: signOutLabel, icon: <IconLogout />, danger: true, onClick: handleSignOut },
        ]}
        themeToggle={{ value: theme, onChange: setTheme }}
      >
        {/* List pages read the search text from the address, which Next.js wants inside one. */}
        <React.Suspense>{children}</React.Suspense>
      </DashboardShell>
    </WorkspaceContext.Provider>
  );
}

/** Heading block of a workspace page: back link, title, buttons, then any tabs. */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumb?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const pathname = usePathname().replace(/(.)\/$/, "$1");
  const home = useWorkspace()?.home;
  // One level up inside a section (an article back to the list), otherwise the overview.
  const parent = pathname.split("/").slice(0, -1).join("/");
  const back = parent.split("/").length > 2 ? parent : home;

  return (
    <div className={cn("mhd-page mhd-page-head", className)}>
      {breadcrumb ?? (back && pathname !== home ? <BackLink href={back} /> : null)}
      <TitleBar title={title} subtitle={description}>
        {actions}
      </TitleBar>
      {children}
    </div>
  );
}

export function PageBody({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn("mhd-page", className)}>{children}</div>;
}

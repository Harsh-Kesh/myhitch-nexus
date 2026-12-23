"use client";

import {
  IconBell,
  IconBookmark,
  IconCreditCard,
  IconDownload,
  IconGavel,
  IconHistory,
  IconPlaylist,
  IconReceipt,
  IconSettings,
  IconUser,
} from "@tabler/icons-react";
import { AuthGuard } from "@/components/layout/auth-guard";
import { NavTabs } from "@/components/ui/tabs";

const TABS = [
  { href: "/account/profile", label: "Profile", icon: <IconUser /> },
  { href: "/account/watchlist", label: "Watchlist", icon: <IconBookmark /> },
  { href: "/account/playlists", label: "Playlists", icon: <IconPlaylist /> },
  { href: "/account/downloads", label: "Downloads", icon: <IconDownload /> },
  { href: "/account/history", label: "History", icon: <IconHistory /> },
  { href: "/account/billing", label: "Billing", icon: <IconReceipt /> },
  { href: "/account/subscriptions", label: "Subscriptions", icon: <IconCreditCard /> },
  { href: "/account/copyright", label: "Copyright", icon: <IconGavel /> },
  { href: "/account/notifications", label: "Notifications", icon: <IconBell /> },
  { href: "/account/settings", label: "Settings", icon: <IconSettings /> },
];

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <div className="mx-auto min-h-dvh max-w-[86rem] px-4 py-6 sm:px-6 lg:px-8">
        <h1 className="nx-wide font-display text-3xl font-bold leading-none text-fg sm:text-5xl">
          Your account
        </h1>
        <p className="mt-3 text-base text-fg-muted">
          Profiles, viewing activity, billing and preferences.
        </p>
        <NavTabs items={TABS} className="mt-5" />
        <div className="py-6">{children}</div>
      </div>
    </AuthGuard>
  );
}

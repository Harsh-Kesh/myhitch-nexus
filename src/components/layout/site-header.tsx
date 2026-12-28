"use client";

import {
  IconBell,
  IconBookmark,
  IconPlaylist,
  IconBroadcast,
  IconBuildingStore,
  IconChevronDown,
  IconDownload,
  IconHistory,
  IconLayoutGrid,
  IconLogout,
  IconMenu2,
  IconMoon,
  IconSearch,
  IconSettings,
  IconShieldCog,
  IconStarFilled,
  IconSun,
  IconUser,
  IconUsers,
  IconVideoPlus,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { useTheme } from "@/app/providers";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";
import { Modal } from "@/components/ui/modal";
import { verifyProfilePin } from "@/lib/mock-api";
import {
  useCurrentUser,
  useLogout,
  useNotifications,
  useSubscriptions,
  useSwitchProfile,
} from "@/lib/mock-api/hooks";
import { portalLogoutUrl } from "@/lib/portalSsoState";
import type { ViewerProfile } from "@/lib/mock-api/types";
import { useSlidingThumb } from "@/components/ui/choice";
import { cn, relativeTime } from "@/lib/utils";
import { NexusMark } from "./logo";

const PRIMARY_NAV: Array<{
  href: string;
  label: string;
  /** Home matches "/" only — prefix matching would light it on every route. */
  exact?: boolean;
}> = [
  { href: "/", label: "Home", exact: true },
  // Right after Home, not last — Explore is the general browse/filter gateway for a
  // visitor who doesn't already know which vertical they want; the specific verticals
  // below it serve someone who does. Burying it after nine named verticals meant it was
  // the one nav item most people would never scroll/tab to.
  { href: "/explore", label: "Explore" },
  { href: "/films", label: "Films" },
  { href: "/music", label: "Music" },
  { href: "/live", label: "Live" },
  { href: "/podcasts", label: "Podcasts" },
  { href: "/creators", label: "Creators" },
  { href: "/entertainment", label: "Entertainment" },
  { href: "/education", label: "Education" },
  { href: "/news", label: "News" },
  { href: "/commercial", label: "Commercial" },
];

/** On desktop the bar carries this many; the rest sit behind "More" until the
 * window is wide enough for all of them. The mobile sheet always lists every one. */
const BAR_COUNT = 7;

/** Pages that open on full-bleed artwork, which the header floats over. */
const opensOnArtwork = (pathname: string) =>
  pathname === "/" ||
  /^\/(channel|films|explore|entertainment|education|news|commercial|category)(\/|$)/.test(pathname);

const isNavActive = (pathname: string, item: (typeof PRIMARY_NAV)[number]) =>
  item.exact ? pathname === item.href : pathname.startsWith(item.href);

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { data: user } = useCurrentUser();
  const { data: subscriptions = [] } = useSubscriptions();
  const { data: notifications = [] } = useNotifications();
  const switchProfile = useSwitchProfile();
  const logout = useLogout();

  const [query, setQuery] = React.useState("");
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [pinChallengeProfile, setPinChallengeProfile] = React.useState<ViewerProfile | null>(null);
  const [enteredPin, setEnteredPin] = React.useState("");
  const [pinError, setPinError] = React.useState("");
  const [verifyingPin, setVerifyingPin] = React.useState(false);

  const [hovered, setHovered] = React.useState<string | null>(null);
  const nav = useSlidingThumb<HTMLElement>(`${pathname}|${hovered}|${searchOpen}`);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const [scrolled, setScrolled] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  React.useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const floating = opensOnArtwork(pathname) && !scrolled && !mobileOpen;
  const isGuest = !user;
  // Upload only makes sense for an account that actually has a channel to publish to
  // (Creator/Business/etc.) — a plain Viewer has nowhere for an upload to go. Was gated
  // on "signed in" alone, so every viewer saw the button too.
  const hasChannel = Boolean(user?.channelId);
  const unread = notifications.filter((item) => !item.read).length;
  // Real `plan` field, not string-matching id/name — see account/settings's identical fix.
  const hasFamilyPlan = subscriptions.some((s) => s.status === "active" && s.plan === "family");
  // The Creators directory has its own local search that actually filters channels;
  // this header search only ever searches videos (BrowseView/Typesense), so showing
  // both boxes here — one that works for this page's content and one that doesn't —
  // was genuinely misleading, not just redundant.
  const hideGlobalSearch = pathname === "/creators" || pathname.startsWith("/creators/");
  const activeProfile = user?.profiles.find(
    (profile) => profile.id === user.activeProfileId,
  );

  React.useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim()) return;
    router.push(`/search?q=${encodeURIComponent(query.trim())}`);
  };

  const handleLogout = () => {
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

  // Found live 2026-09-26 while fixing the header showing a stale active profile after
  // a switch: this dropdown's own profile rows switched straight through with no PIN
  // check at all, unlike switch-profile/page.tsx's identical list, which correctly
  // prompts for one. Same gate as that page's handleSelectProfile().
  // The dropdown no longer lists profiles (it links to Switch Profile), so this
  // is unused for now - kept, with its PIN dialog below, for when it does again.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleSelectProfile = (profile: ViewerProfile) => {
    if ((profile.hasPinSet || profile.pinCode) && profile.id !== user?.activeProfileId) {
      setPinChallengeProfile(profile);
      setEnteredPin("");
      setPinError("");
      return;
    }
    switchProfile.mutate(profile.id);
  };

  const handleVerifyPin = async () => {
    if (!pinChallengeProfile) return;
    setVerifyingPin(true);
    setPinError("");
    try {
      const correct = await verifyProfilePin(pinChallengeProfile.id, enteredPin);
      if (correct) {
        const profile = pinChallengeProfile;
        setPinChallengeProfile(null);
        switchProfile.mutate(profile.id);
      } else {
        setPinError("Incorrect PIN. Please try again.");
      }
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Couldn't verify the PIN. Try again.");
    } finally {
      setVerifyingPin(false);
    }
  };

  return (
    <header
      data-surface={floating ? "cinema" : undefined}
      className={cn(
        "sticky top-0 z-40 border-b text-fg transition-[background-color,border-color] duration-300",
        floating ? "border-transparent" : "nx-glass border-border/70",
      )}
    >
      {floating ? (
        <div aria-hidden className="nx-scrim-top pointer-events-none absolute inset-x-0 top-0 h-28" />
      ) : null}
      <div className="relative flex h-header items-center gap-2 px-3 sm:gap-3 sm:px-6 lg:px-10">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="Open navigation"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((current) => !current)}
        >
          {mobileOpen ? <IconX /> : <IconMenu2 />}
        </Button>

        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="MYHitch Nexus Home">
          <NexusMark onDark={floating} className="h-11 w-auto sm:h-[3.25rem]" />
          {activeProfile && (activeProfile.isKids || activeProfile.kind === "child") ? (
            <span className="rounded-sm bg-accent px-2 py-0.5 text-xs font-bold text-accent-fg">
              Kids
            </span>
          ) : null}
        </Link>

        <nav
          aria-label="Primary"
          ref={nav.ref}
          onMouseLeave={() => setHovered(null)}
          className={cn(
            "relative mx-auto hidden items-center rounded-full border p-1 transition-colors duration-300 lg:flex",
            floating ? "border-white/15 bg-black/30 backdrop-blur-2xl backdrop-saturate-150" : "border-border-strong/50 bg-surface-2/60",
            searchOpen && "lg:hidden 2xl:flex",
          )}
        >
          {nav.box ? (
            <span
              aria-hidden
              className={cn(
                "absolute inset-y-1 rounded-full transition-[left,width,background-color] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]",
                hovered ? "bg-fg/15" : "bg-accent",
              )}
              style={nav.box}
            />
          ) : null}
          {PRIMARY_NAV.map((item, index) => {
            const active = isNavActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                data-active={(hovered ? hovered === item.href : active) ? "" : undefined}
                onMouseEnter={() => setHovered(item.href)}
                className={cn(
                  "relative whitespace-nowrap rounded-full px-3 py-2 text-sm transition-colors duration-300 xl:px-4",
                  active
                    ? hovered
                      ? "font-semibold text-accent"
                      : "font-semibold text-accent-fg"
                    : "font-medium text-fg-muted hover:text-fg",
                  index >= BAR_COUNT && "hidden 3xl:block",
                )}
              >
                {item.label}
              </Link>
            );
          })}
          <Menu
            align="start"
            className="3xl:hidden"
            trigger={
              <button
                type="button"
                className={cn(
                  "relative flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium transition-colors hover:text-fg xl:px-4",
                  PRIMARY_NAV.slice(BAR_COUNT).some((item) => isNavActive(pathname, item))
                    ? "text-accent"
                    : "text-fg-muted",
                )}
              >
                More
                <IconChevronDown className="size-4" />
              </button>
            }
          >
            {PRIMARY_NAV.slice(BAR_COUNT).map((item) => (
              <MenuItem key={item.href} href={item.href} active={isNavActive(pathname, item)}>
                {item.label}
              </MenuItem>
            ))}
          </Menu>
        </nav>

        {/* Search — hidden on /creators, which has its own local search below */}
        {hideGlobalSearch ? null : (
          <form
            onSubmit={submitSearch}
            role="search"
            className={cn(
              "ml-auto flex-1 justify-end gap-2 2xl:ml-0 2xl:max-w-sm lg:max-w-lg",
              searchOpen ? "flex animate-fade-in" : "hidden",
            )}
          >
            <div className="relative w-full">
              <IconSearch className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-subtle" />
              <input
                ref={searchInputRef}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setSearchOpen(false);
                }}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search titles, creators, businesses…"
                aria-label="Search"
                className="h-11 w-full rounded-full border border-border-strong bg-surface-2/90 pl-11 pr-4 text-sm text-fg placeholder:text-fg-subtle transition-colors focus:border-accent focus:outline-none"
              />
            </div>
          </form>
        )}

        <div
          className={cn(
            "flex items-center gap-0.5 sm:gap-1",
            !searchOpen && "ml-auto lg:ml-0",
            searchOpen && "hidden lg:flex",
          )}
        >
          {hideGlobalSearch || searchOpen ? null : (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Search"
              className="text-fg"
              onClick={() => setSearchOpen(true)}
            >
              <IconSearch />
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            onClick={toggleTheme}
            className="hidden sm:inline-flex"
          >
            {theme === "dark" ? <IconSun /> : <IconMoon />}
          </Button>

          {/* ---- GUEST: show Sign in button only ---- */}
          {isGuest ? (
            <Button variant="primary" href="/auth/login" className="ml-1 h-9 sm:h-10">
              Sign in
            </Button>
          ) : (
            <>
              {/* Upload — only for an account with a real channel to upload to */}
              {hasChannel ? (
                <Button
                  variant="ghost"
                  size="sm"
                  href="/studio/upload"
                  className="hidden md:inline-flex"
                >
                  <IconVideoPlus />
                  Upload
                </Button>
              ) : null}

              {/* Notifications — authenticated only */}
              <Menu
                // Menu puts this on the trigger, so it carries the count the badge shows.
                label={unread ? `Notifications, ${unread > 9 ? "9+" : unread} unread` : "Notifications"}
                panelClassName="w-80"
                trigger={
                  <button
                    type="button"
                    className="relative inline-flex size-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                  >
                    <IconBell className="size-5" />
                    {unread > 0 ? (
                      <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-accent text-[9px] font-bold text-accent-fg nx-tnum">
                        {unread > 9 ? "9+" : unread}
                      </span>
                    ) : null}
                  </button>
                }
              >
                <div className="flex items-center justify-between px-2.5 py-2">
                  <p className="text-sm font-semibold text-fg">Notifications</p>
                  <Link
                    href="/account/notifications"
                    className="text-2xs font-medium text-accent hover:underline"
                  >
                    Preferences
                  </Link>
                </div>
                <MenuSeparator />
                <div className="nx-scrollbar max-h-80 overflow-y-auto">
                  {notifications.slice(0, 6).map((item) => (
                    <MenuItem key={item.id} href={item.href} className="items-start">
                      <span className="block">
                        <span className="flex items-center gap-2">
                          {!item.read ? (
                            <span className="size-1.5 shrink-0 rounded-full bg-accent" />
                          ) : null}
                          <span
                            className={cn(
                              "text-xs",
                              item.read ? "text-fg-muted" : "font-medium text-fg",
                            )}
                          >
                            {item.title}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-2xs text-fg-subtle">
                          {relativeTime(item.createdAt)}
                        </span>
                      </span>
                    </MenuItem>
                  ))}
                </div>
              </Menu>

              {/* Account menu — authenticated only */}
              <Menu
                panelClassName="w-64"
                trigger={
                  <button
                    type="button"
                    className="ml-0.5 flex items-center gap-1 rounded-full p-0.5 transition-colors hover:bg-surface-2"
                  >
                    <span className="sr-only">Account, </span>
                    <Avatar
                      name={activeProfile?.name ?? user?.name ?? "Guest"}
                      gradient={activeProfile?.avatarGradient ?? user?.avatarGradient}
                      src={activeProfile?.avatarUrl ?? user?.avatarUrl}
                      size="sm"
                    />
                    <IconChevronDown className="size-3.5 text-fg-subtle" />
                  </button>
                }
              >
                <>
                  <div className="px-2.5 py-2">
                    <p className="truncate text-sm font-medium text-fg">{user.name}</p>
                    <p className="truncate text-xs text-fg-subtle">{user.email}</p>
                  </div>
                  
                  {hasFamilyPlan ? (() => {
  const activeProfile = user.profiles.find((p) => p.id === user.activeProfileId) || user.profiles[0];
  if (!activeProfile) return null;
  return (
    <>
      <MenuSeparator />
      <MenuLabel>Viewing as</MenuLabel>
      <MenuItem
        active
        icon={
          <Avatar
            name={activeProfile.name}
            gradient={activeProfile.avatarGradient}
            src={activeProfile.avatarUrl}
            size="xs"
          />
        }
        trailing={
          activeProfile.kind !== "adult" ? (
            <Badge tone="outline" size="sm">
              {activeProfile.maxAgeRating}
            </Badge>
          ) : undefined
        }
      >
        {activeProfile.name}
      </MenuItem>
      <MenuSeparator />
      <MenuItem href="/switch-profile" icon={<IconUsers />}>
        Switch Profile
      </MenuItem>
    </>
  );
})() : null}
                  <MenuSeparator />
                </>
                <MenuItem href="/account/profile" icon={<IconUser />}>
                  Profile &amp; settings
                </MenuItem>
                <MenuItem href="/account/watchlist" icon={<IconBookmark />}>
                  Watchlist
                </MenuItem>
                <MenuItem href="/account/playlists" icon={<IconPlaylist />}>
                  Playlists
                </MenuItem>
                <MenuItem href="/account/downloads" icon={<IconDownload />}>
                  Downloads
                </MenuItem>
                <MenuItem href="/account/history" icon={<IconHistory />}>
                  Watch history
                </MenuItem>
                <MenuItem href="/plans" icon={<IconStarFilled />}>
                  Plans &amp; pricing
                </MenuItem>
                {hasChannel || user.roles.some((role) =>
                  ["creator", "business", "advertiser", "moderator", "finance-admin", "super-admin"].includes(role),
                ) ? (
                  <>
                    <MenuSeparator />
                    <MenuLabel>Workspaces</MenuLabel>
                    {/* Every account with a channel posts from the Studio, personal accounts
                        included (they got here only through Upload before). */}
                    {hasChannel || user.roles.includes("creator") ? (
                      <MenuItem href="/studio/dashboard" icon={<IconLayoutGrid />}>
                        Creator Studio
                      </MenuItem>
                    ) : null}
                    {user.roles.includes("creator") ? (
                      <MenuItem href="/studio/live" icon={<IconBroadcast />}>
                        Go live
                      </MenuItem>
                    ) : null}
                    {user.roles.includes("business") || user.roles.includes("advertiser") ? (
                      <MenuItem href="/business/channel" icon={<IconBuildingStore />}>
                        Business Studio
                      </MenuItem>
                    ) : null}
                    {user.roles.some((role) => ["moderator", "finance-admin", "super-admin"].includes(role)) ? (
                      <MenuItem href="/admin" icon={<IconShieldCog />}>
                        Admin console
                      </MenuItem>
                    ) : null}
                  </>
                ) : null}
                <MenuSeparator />
                <MenuItem href="/account/settings" icon={<IconSettings />}>
                  Settings
                </MenuItem>
                <MenuItem onClick={handleLogout} icon={<IconLogout />}>
                  Sign out
                </MenuItem>
              </Menu>
            </>
          )}
        </div>

        {searchOpen ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close search"
            onClick={() => setSearchOpen(false)}
          >
            <IconX />
          </Button>
        ) : null}
      </div>

      {/* Mobile nav */}
      {mobileOpen ? (
        <nav
          aria-label="Mobile"
          className="h-[calc(100dvh-var(--nx-header-h))] overflow-y-auto border-t border-border bg-bg px-4 pb-8 pt-3 animate-fade-in lg:hidden"
        >
          <div className="flex flex-col">
            {PRIMARY_NAV.map((item) => {
              const active = isNavActive(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "nx-wide flex items-center border-b border-border/60 py-3.5 text-2xl font-semibold transition-colors",
                    active ? "text-accent" : "text-fg hover:text-accent",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
          <div className="mt-6 flex gap-2">
            {isGuest ? (
              <Button variant="primary" href="/auth/login" block>
                Sign in
              </Button>
            ) : hasChannel ? (
              <Button variant="primary" href="/studio/upload" block>
                <IconVideoPlus />
                Upload
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? <IconSun /> : <IconMoon />}
            </Button>
          </div>
        </nav>
      ) : null}

      <Modal
        open={Boolean(pinChallengeProfile)}
        onClose={() => setPinChallengeProfile(null)}
        title={`Enter PIN for ${pinChallengeProfile?.name ?? "Profile"}`}
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-2 p-3">
            <Avatar name={pinChallengeProfile?.name ?? ""} gradient={pinChallengeProfile?.avatarGradient} size="md" />
            <div>
              <p className="font-semibold text-fg">{pinChallengeProfile?.name}</p>
              <p className="text-xs text-fg-muted">This profile is protected with a 4-digit PIN.</p>
            </div>
          </div>

          <Field label="4-Digit PIN" htmlFor="header-pin-input" error={pinError}>
            <Input
              id="header-pin-input"
              type="password"
              maxLength={4}
              autoFocus
              placeholder="••••"
              value={enteredPin}
              onChange={(e) => {
                setEnteredPin(e.target.value.replace(/\D/g, ""));
                setPinError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleVerifyPin();
              }}
            />
          </Field>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setPinChallengeProfile(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleVerifyPin} loading={verifyingPin}>
              Unlock Profile
            </Button>
          </div>
        </div>
      </Modal>
    </header>
  );
}

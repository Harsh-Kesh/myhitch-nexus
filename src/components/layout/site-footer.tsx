import Link from "next/link";
import { NexusMark } from "./logo";

const COLUMNS = [
  {
    title: "Discover",
    links: [
      { label: "Films & cinema", href: "/films" },
      { label: "Commercial", href: "/commercial" },
      { label: "Live events", href: "/live" },
      { label: "Education", href: "/education" },
      { label: "News & documentary", href: "/news" },
      { label: "Entertainment", href: "/entertainment" },
      { label: "All categories", href: "/explore" },
    ],
  },
  {
    title: "Publish",
    links: [
      { label: "Creator Studio", href: "/studio/dashboard" },
      { label: "Upload a video", href: "/studio/upload" },
      { label: "Go live", href: "/studio/live" },
      { label: "Playlists & series", href: "/studio/playlists" },
      { label: "Analytics", href: "/studio/analytics" },
      { label: "Revenue & payouts", href: "/studio/revenue" },
    ],
  },
  {
    title: "Business",
    links: [
      { label: "Business Studio", href: "/business/channel" },
      { label: "Advertise", href: "/business/campaigns" },
      { label: "Create a campaign", href: "/business/campaigns/new" },
      { label: "Product links", href: "/business/product-links" },
      { label: "Leads", href: "/business/leads" },
      { label: "Billing", href: "/business/billing" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Profile", href: "/account/profile" },
      { label: "Watchlist", href: "/account/watchlist" },
      { label: "Playlists", href: "/account/playlists" },
      { label: "Billing", href: "/account/billing" },
      { label: "Subscriptions", href: "/account/subscriptions" },
      { label: "Settings", href: "/account/settings" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative mt-28 overflow-hidden rounded-t-xl border-t border-border-strong/40 bg-surface sm:rounded-t-2xl">
      <div aria-hidden className="pointer-events-none absolute -top-64 left-1/2 h-96 w-[70rem] -translate-x-1/2 rounded-full bg-accent/15 blur-[110px]" />
      <div className="relative mx-auto max-w-[110rem] px-4 py-16 sm:px-6 lg:px-10">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-[1.5fr_repeat(4,1fr)]">
          <div className="col-span-2 lg:col-span-1">
            <Link href="/" className="flex items-center gap-2" aria-label="MYHitch Nexus Home">
              <NexusMark className="h-20 w-auto" />
            </Link>
            <p className="mt-5 font-display text-lg font-semibold text-fg">Where Vision Meets Opportunity</p>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-fg-muted">
              Commercial video, film, education, live, news and creator content in
              one ecosystem — with publishing, discovery, monetisation and commerce
              built in.
            </p>
          </div>

          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h2 className="text-base font-semibold text-fg">
                {column.title}
              </h2>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="inline-block text-sm text-fg-muted transition-[color,transform] duration-300 hover:translate-x-1.5 hover:text-accent"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-14 flex flex-col gap-3 border-t border-border pt-6 text-xs text-fg-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 MYHitch Nexus.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/terms" className="hover:text-fg">Terms</Link>
            <Link href="/privacy" className="hover:text-fg">Privacy</Link>
            <Link href="/community-guidelines" className="hover:text-fg">Community guidelines</Link>
            <Link href="/legal" className="hover:text-fg">Legal</Link>
            <span>Accessibility</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

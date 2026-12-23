import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ASK_WHO } from "@/lib/early-data";
import { SITE_URL } from "@/lib/utils";
import { Providers } from "./providers";

// The typeface is self-hosted from ./fonts via globals.css. See the typography
// note in tokens.css for why this build deliberately avoids next/font/google.

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "MYHitch Nexus",
    template: "%s · MYHitch Nexus",
  },
  description:
    "Watch films, brand videos, courses, live events, news and creator channels, or publish your own and earn. Free, with ads, Premium, or rent and buy.",
  openGraph: {
    siteName: "MYHitch Nexus",
    type: "website",
    images: [{ url: "/images/brand/logo.png" }],
  },
  twitter: {
    card: "summary_large_image",
  },
};

export const viewport: Viewport = {
  themeColor: "#050608",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" data-theme="dark" suppressHydrationWarning>
      <head>
        {/* Uploaded pictures and videos live here, and the first of them is needed at once. */}
        {process.env.NEXT_PUBLIC_SUPABASE_URL ? <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} /> : null}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var t = localStorage.getItem('nexus-theme-v3');
                document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark';
              } catch (e) {
                document.documentElement.dataset.theme = 'dark';
              }
            `,
          }}
        />
        <script dangerouslySetInnerHTML={{ __html: ASK_WHO }} />
      </head>
      <body className="min-h-dvh antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-fg"
        >
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";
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
    "One platform for commercial video, films, education, live streams, corporate media, documentaries, news and creator content — with publishing, discovery, monetisation and commerce built in.",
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

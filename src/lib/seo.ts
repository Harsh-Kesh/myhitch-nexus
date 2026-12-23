import type { Metadata } from "next";

// The title and search description of each main page. Titles stay within 60 characters and
// descriptions within 155, so search results show them whole. Open Graph uses the same text.
const PAGES = {
  home: {
    title: "Stream Films, Brand Videos and Courses · MYHitch Nexus",
    description:
      "Watch films, brand videos, courses, live events, news and creator channels, or publish your own and earn. Free, with ads, Premium, or rent and buy.",
  },
  explore: {
    title: "Explore Films, Courses, Music and More · MYHitch Nexus",
    description: "Filter every video on MYHitch Nexus by type, category, price, language, age rating and release year.",
  },
  films: {
    title: "Rent, Buy and Stream Independent Films · MYHitch Nexus",
    description:
      "Rent, buy or stream features, shorts and restored classics from independent studios and distributors. Some titles are included with Premium.",
  },
  music: {
    title: "Music from Independent Artists · MYHitch Nexus",
    description: "Tracks, EPs, albums and live sessions from independent and signed artists. Free with ads, or ad-free with Nexus Premium.",
  },
  live: {
    title: "Live Streams, Premieres and Keynotes · MYHitch Nexus",
    description: "Watch council meetings, keynotes, sessions, premieres and open days live, then catch up on the replays.",
  },
  podcasts: {
    title: "Video and Audio Podcasts · MYHitch Nexus",
    description:
      "Interviews, true crime, comedy and conversation shows from independent creators. Free with ads, or ad-free with Nexus Premium.",
  },
  creators: {
    title: "Creators and Channels · MYHitch Nexus",
    description:
      "Browse every publisher on MYHitch Nexus — independent creators, film studios, businesses, educators and public organisations.",
  },
  entertainment: {
    title: "Series and Recorded Performances · MYHitch Nexus",
    description: "Series, music sessions and recorded performances on MYHitch Nexus, free with ads or included with Nexus Premium.",
  },
  education: {
    title: "Online Courses, Lectures and Training · MYHitch Nexus",
    description:
      "Courses, open lectures, research seminars and workplace training from verified education providers. Watch free or buy individual courses.",
  },
  news: {
    title: "News Bulletins and Investigations · MYHitch Nexus",
    description:
      "Daily bulletins and long-form investigative journalism from verified newsrooms, with transcripts and source material where provided.",
  },
  commercial: {
    title: "Brand Films and Business Videos · MYHitch Nexus",
    description:
      "Brand films, launch videos, product explainers and corporate media published by the businesses that made them. Sponsored content is labelled.",
  },
  communityGuidelines: {
    title: "Community Guidelines · MYHitch Nexus",
    description: "What you can and can’t post on MYHitch Nexus, how to report a video, channel or live stream, and what happens next.",
  },
  legal: {
    title: "Legal · MYHitch Nexus",
    description: "MYHitch Nexus community guidelines, privacy policy and terms of use.",
  },
} as const;

export type SeoPage = keyof typeof PAGES;

/** A page's metadata: its full title (no brand added again), description and sharing text. */
export function pageMetadata(page: SeoPage): Metadata {
  const { title, description } = PAGES[page];
  return {
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      siteName: "MYHitch Nexus",
      type: "website",
      images: [{ url: "/images/brand/logo.png" }],
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** The search description for a video: the first sentence of its synopsis, within 155 characters. */
export function firstSentence(text: string | null | undefined, max = 155): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  const sentence = clean.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? clean;
  return sentence.length <= max ? sentence : `${sentence.slice(0, max - 1).trimEnd()}…`;
}

/** A page's structured data as the text of its <script>, with "<" written the way JSON inside
 * HTML needs it. */
export function jsonLdScript(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

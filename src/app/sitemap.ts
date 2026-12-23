import type { MetadataRoute } from "next";
import { query } from "@/lib/server/db";
import { SITE_URL } from "@/lib/utils";

// Read again every hour, so a new title reaches search engines without a release.
export const revalidate = 3600;

type Entry = MetadataRoute.Sitemap[number];

// Only pages anyone can open. Accounts, studios and admin all lead to sign-in, so listing
// them would only send search engines to a page they can't read.
const PAGES: Array<[path: string, changes: Entry["changeFrequency"], priority: number]> = [
  ["/", "daily", 1],
  ["/explore", "daily", 0.9],
  ["/films", "daily", 0.9],
  ["/live", "hourly", 0.9],
  ["/entertainment", "daily", 0.8],
  ["/creators", "daily", 0.8],
  ["/commercial", "daily", 0.8],
  ["/education", "daily", 0.8],
  ["/news", "daily", 0.8],
  ["/music", "daily", 0.8],
  ["/podcasts", "daily", 0.8],
  ["/plans", "monthly", 0.7],
  ["/community-guidelines", "monthly", 0.3],
  ["/terms", "monthly", 0.3],
  ["/privacy", "monthly", 0.3],
  ["/sitemap", "weekly", 0.3],
];

const url = (path: string) => `${SITE_URL}${path === "/" ? "/" : `${path}/`}`;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const pages: Entry[] = PAGES.map(([path, changeFrequency, priority]) => ({
    url: url(path),
    lastModified: now,
    changeFrequency,
    priority,
  }));

  try {
    const [videos, channels, categories] = await Promise.all([
      query<{ id: string; at: Date | null }>(
        `select id, published_at as at from videos where status = 'published'
         order by published_at desc nulls last limit 20000`,
      ),
      query<{ id: string }>(
        `select distinct channel_id as id from videos where status = 'published' limit 5000`,
      ),
      query<{ slug: string }>(`select slug from categories order by slug limit 1000`),
    ]);
    return [
      ...pages,
      ...categories.map<Entry>((c) => ({ url: url(`/category/${c.slug}`), changeFrequency: "weekly", priority: 0.6 })),
      ...channels.map<Entry>((c) => ({ url: url(`/channel/${c.id}`), changeFrequency: "weekly", priority: 0.6 })),
      ...videos.map<Entry>((v) => ({
        url: url(`/video/${v.id}`),
        lastModified: v.at ?? undefined,
        changeFrequency: "weekly",
        priority: 0.7,
      })),
    ];
  } catch (err) {
    // A build without a database still gets a valid sitemap; the next hour fills it in.
    console.error("sitemap: could not read the catalogue", err);
    return pages;
  }
}

// Every legal document in force on Nexus (the live versions NexBoard sent), linked from sign-up.
import type { Metadata } from "next";
import Link from "next/link";
import { liveVersions } from "@/lib/server/legalDocuments";
import { PAGES, pagePath } from "@/lib/nexboard/legalRules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Legal · MYHitch Nexus" };

export default async function LegalIndexPage() {
  const live = await liveVersions();
  // One entry per page: the fixed pages first, renamed to the live document's title when there is one.
  const byPath = new Map(Object.values(PAGES).map((p) => [p.path, p.title]));
  for (const v of live) byPath.set(pagePath(v)!, v.title);
  const listed = [...byPath].map(([path, title]) => ({ path, title })).sort((a, b) => a.title.localeCompare(b.title));
  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-14 sm:px-6 lg:pt-20">
      <h1 className="nx-wide font-display text-4xl font-bold leading-tight text-fg sm:text-5xl">Legal</h1>
      <ul className="mt-8 divide-y divide-border border-y border-border">
        {listed.map((d) => (
          <li key={d.path}>
            <Link href={d.path} className="block py-4 text-lg font-medium text-fg transition-colors hover:text-accent">
              {d.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

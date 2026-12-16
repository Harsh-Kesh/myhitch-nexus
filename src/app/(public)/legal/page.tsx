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
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-fg">Legal</h1>
      <ul className="mt-6 space-y-2 text-sm">
        {listed.map((d) => (
          <li key={d.path}>
            <Link href={d.path} className="text-accent underline">
              {d.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

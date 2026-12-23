import type { Metadata } from "next";
import { liveEvents } from "@/lib/mock-api/data/live";
import { firstSentence } from "@/lib/seo";
import { getLiveEventById } from "@/lib/server/liveEvents";
import { LiveViewerClient } from "./live-client";

// An event's name can change up to the moment it starts.
export const revalidate = 60;

export function generateStaticParams() {
  return liveEvents.map((e) => ({ id: e.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const real = await getLiveEventById(id).catch(() => null);
  // An event only some people may see doesn't give its name to everyone who has the link.
  if (real && (real.accessType === "private" || real.accessType === "invitation-only")) {
    return { title: "Live event", robots: { index: false, follow: false } };
  }
  const event = real ?? liveEvents.find((e) => e.id === id);
  if (!event) return { title: "Live event" };
  return {
    title: event.title,
    description: firstSentence(event.description) || `Watch ${event.title} live on MYHitch Nexus.`,
  };
}

export default function LiveViewerPage() {
  return <LiveViewerClient />;
}

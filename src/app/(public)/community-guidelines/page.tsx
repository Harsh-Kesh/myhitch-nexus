// The Community Guidelines NexBoard sent (the live version), or "being prepared" until there is one.
import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/legal-document";
import { liveDocument } from "@/lib/server/legalDocuments";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Community Guidelines · MYHitch Nexus" };

export default async function CommunityGuidelinesPage() {
  return <LegalDocument doc={await liveDocument({ type: "community_guidelines" })} fallbackTitle="Community Guidelines" />;
}

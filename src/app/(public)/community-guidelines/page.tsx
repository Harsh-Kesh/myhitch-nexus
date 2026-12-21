// The Community Guidelines NexBoard sent (the live version), or "being prepared" until there is one.
import { LegalDocument } from "@/components/legal/legal-document";
import { pageMetadata } from "@/lib/seo";
import { liveDocument } from "@/lib/server/legalDocuments";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("communityGuidelines");

export default async function CommunityGuidelinesPage() {
  return <LegalDocument doc={await liveDocument({ type: "community_guidelines" })} fallbackTitle="Community guidelines" />;
}

// Any other live legal document NexBoard sent (cookie policy, creator agreement, ...), by its id.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalDocument } from "@/components/legal/legal-document";
import { liveDocument } from "@/lib/server/legalDocuments";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Legal · MYHitch Nexus" };

export default async function LegalDocumentPage({ params }: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(documentId)) notFound();
  const doc = await liveDocument({ documentId: documentId.toLowerCase() });
  if (!doc) notFound();
  return <LegalDocument doc={doc} fallbackTitle={doc.title} />;
}

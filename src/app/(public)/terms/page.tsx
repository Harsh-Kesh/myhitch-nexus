// The Terms of Use NexBoard sent (the live version), or "being prepared" until there is one.
import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/legal-document";
import { liveDocument } from "@/lib/server/legalDocuments";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Terms of Use · MYHitch Nexus" };

export default async function TermsPage() {
  return <LegalDocument doc={await liveDocument({ type: "terms_of_use" })} fallbackTitle="Terms of Use" />;
}

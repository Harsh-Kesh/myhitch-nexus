// The Privacy Policy NexBoard sent (the live version), or "being prepared" until there is one.
import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/legal-document";
import { liveDocument } from "@/lib/server/legalDocuments";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Privacy policy" };

export default async function PrivacyPage() {
  return <LegalDocument doc={await liveDocument({ type: "privacy_policy" })} fallbackTitle="Privacy policy" />;
}

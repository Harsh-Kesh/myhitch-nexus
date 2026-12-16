// POST /api/nexboard/legal/documents (legal_document_v1): one approved version of one legal
// document from NexBoard. GET (legal_documents_v1): every document Nexus holds, which
// version is live, and the pages still without NexBoard's text.
import { answer, jsonBody, nexboardCall, refuse } from "@/lib/server/nexboard";
import { listDocuments, storeDocument } from "@/lib/server/nexboardLegal";
import { parseDocument } from "@/lib/nexboard/legalRules";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return nexboardCall(request, "POST legal/documents", async () => {
    const parsed = parseDocument(await jsonBody(request));
    if ("error" in parsed) return refuse(400, parsed.error);
    const refused = (code: string, reason: string) =>
      answer("legal_document_v1", { ...parsed.head, status: "refused", pageUrl: null, refusal: { code, reason } });
    if ("refusal" in parsed) return refused(parsed.refusal.code, parsed.refusal.reason);
    const stored = await storeDocument(parsed.row);
    if (stored.outcome === "send_id_used") {
      return refuse(400, `sendId ${parsed.head.sendId} was already used for another document. Use a new one.`);
    }
    if (stored.outcome === "version_exists") {
      return refused("version_exists", `Version ${parsed.head.version} of this document is already here with different text. Send it as a new version.`);
    }
    return answer("legal_document_v1", { ...parsed.head, status: stored.status, pageUrl: stored.pageUrl, refusal: null });
  });
}

export async function GET(request: Request) {
  return nexboardCall(request, "GET legal/documents", async () => {
    const data = await listDocuments();
    return answer("legal_documents_v1", data, { total: data.documents.length });
  });
}

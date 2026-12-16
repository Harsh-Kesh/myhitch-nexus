// POST /api/nexboard/legal/notices/run (legal_notices_run_v1): emails the notices of changed
// legal documents that are due. A scheduled job calls it (Nexus has no scheduler of its own);
// storing a document never sends mail. Safe to call as often as wanted.
import { answer, nexboardCall } from "@/lib/server/nexboard";
import { sendLegalNotices } from "@/lib/server/legalNotices";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return nexboardCall(request, "POST legal/notices/run", async () => answer("legal_notices_run_v1", await sendLegalNotices()));
}

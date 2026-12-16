// GET /api/nexboard/legal/acceptances (legal_acceptances_v1): how many accounts accepted each
// version, and how many still have to. Counts only, never who.
import { answer, nexboardCall } from "@/lib/server/nexboard";
import { acceptanceCounts } from "@/lib/server/nexboardLegal";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET legal/acceptances", async () => {
    const items = await acceptanceCounts();
    return answer("legal_acceptances_v1", { items }, { total: items.length });
  });
}

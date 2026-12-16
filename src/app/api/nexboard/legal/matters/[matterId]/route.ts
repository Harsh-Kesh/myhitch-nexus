// GET /api/nexboard/legal/matters/{matterId} (legal_matter_v1): the whole case, read live when
// the lawyer opens it. The one NexBoard endpoint that carries personal details.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { matterById, matterDetail } from "@/lib/server/nexboardLegal";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ matterId: string }> }) {
  return nexboardCall(request, "GET legal/matters/:matterId", async () => {
    const m = await matterById(decodeURIComponent((await params).matterId));
    return m ? answer("legal_matter_v1", await matterDetail(m)) : refuse(404, "Nexus knows no such matter.");
  });
}

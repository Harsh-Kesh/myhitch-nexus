// GET /api/nexboard/legal/matters?status=open|all&since=&limit=&offset= (legal_matters_v1):
// every open legal matter on Nexus, and (status=all) those closed in the last 90 days.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { loadMatters } from "@/lib/server/nexboardLegal";
import { listed, matterItem } from "@/lib/nexboard/legalRules";
import { parsePaging } from "@/lib/nexboard/revenueRows";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET legal/matters", async () => {
    const params = new URL(request.url).searchParams;
    const status = params.get("status") ?? "open";
    if (status !== "open" && status !== "all") return refuse(400, "status must be open or all.");
    const paging = parsePaging(params, true);
    if ("error" in paging) return refuse(400, paging.error);
    const rows = listed(await loadMatters(), status === "all", paging.since);
    return answer("legal_matters_v1", { items: rows.slice(paging.offset, paging.offset + paging.limit).map(matterItem) }, {
      total: rows.length,
      limit: paging.limit,
      offset: paging.offset,
    });
  });
}

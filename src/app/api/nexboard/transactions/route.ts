// GET /api/nexboard/transactions?since=&limit=&offset= (transactions_v1): every movement of
// money on Nexus, oldest first by recordedAt then id. Read only.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { loadTransactions } from "@/lib/server/nexboardRevenue";
import { parsePaging, sinceSorted } from "@/lib/nexboard/revenueRows";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET transactions", async () => {
    const paging = parsePaging(new URL(request.url).searchParams, true);
    if ("error" in paging) return refuse(400, paging.error);
    const rows = sinceSorted(await loadTransactions(), paging.since);
    return answer("transactions_v1", rows.slice(paging.offset, paging.offset + paging.limit), {
      total: rows.length, limit: paging.limit, offset: paging.offset, since: paging.since,
    });
  });
}

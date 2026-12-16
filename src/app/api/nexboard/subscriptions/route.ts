// GET /api/nexboard/subscriptions?limit=&offset= (subscriptions_v1): the current state of
// every subscription Nexus has had, by id. Read only.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { loadSubscriptions } from "@/lib/server/nexboardRevenue";
import { parsePaging } from "@/lib/nexboard/revenueRows";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET subscriptions", async () => {
    const paging = parsePaging(new URL(request.url).searchParams, false);
    if ("error" in paging) return refuse(400, paging.error);
    const rows = await loadSubscriptions();
    return answer("subscriptions_v1", rows.slice(paging.offset, paging.offset + paging.limit), {
      total: rows.length, limit: paging.limit, offset: paging.offset,
    });
  });
}

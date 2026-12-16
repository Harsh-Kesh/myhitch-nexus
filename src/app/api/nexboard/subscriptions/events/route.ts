// GET /api/nexboard/subscriptions/events?since=&limit=&offset= (subscription_events_v1):
// every change to a subscription, written by the database trigger on subscriptions.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { loadSubscriptionEvents } from "@/lib/server/nexboardRevenue";
import { parsePaging } from "@/lib/nexboard/revenueRows";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET subscriptions/events", async () => {
    const paging = parsePaging(new URL(request.url).searchParams, true);
    if ("error" in paging) return refuse(400, paging.error);
    const { data, total } = await loadSubscriptionEvents(paging.since, paging.limit, paging.offset);
    return answer("subscription_events_v1", data, { total, limit: paging.limit, offset: paging.offset, since: paging.since });
  });
}

// GET /api/nexboard/review-queue (nexus_review_queue_v1): everything waiting for an admin
// decision on Nexus, for NexBoard's Approvals.
import { answer, nexboardCall } from "@/lib/server/nexboard";
import { listReviewQueue } from "@/lib/server/nexboardAdmin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET review-queue", async () => {
    const items = await listReviewQueue();
    return answer("nexus_review_queue_v1", { items }, { total: items.length });
  });
}

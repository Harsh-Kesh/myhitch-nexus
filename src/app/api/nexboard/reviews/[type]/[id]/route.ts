// POST /api/nexboard/reviews/{type}/{id} (nexus_review_decision_v1): NexBoard's decision on
// one waiting item. A decision Nexus can't carry out is a 200 with status "refused"; 400 only for
// a body that isn't a decision, 404 for an unknown item.
import { answer, jsonBody, nexboardCall, refuse } from "@/lib/server/nexboard";
import { decideReview } from "@/lib/server/nexboardAdmin";
import { isReviewType, parseReview } from "@/lib/nexboard/adminRules";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ type: string; id: string }> }) {
  return nexboardCall(request, "POST reviews/:type/:id", async () => {
    const { type, id } = await params;
    if (!isReviewType(type)) return refuse(404, "Nexus has no such kind of item to review.");
    const parsed = parseReview(type, await jsonBody(request));
    if ("error" in parsed) return refuse(400, parsed.error);
    const r = await decideReview(type, decodeURIComponent(id), parsed.decision);
    if (r.status === "not_found") return refuse(404, "Nexus knows no such item.");
    return answer("nexus_review_decision_v1", r);
  });
}

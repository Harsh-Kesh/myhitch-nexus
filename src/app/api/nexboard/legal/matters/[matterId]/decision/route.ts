// POST /api/nexboard/legal/matters/{matterId}/decision (legal_decision_v1): the lawyer's
// decision. A refused decision is a 200 with status "refused"; 400 only for a body that is
// not a decision, or a decisionId already used for something else.
import { answer, jsonBody, nexboardCall, refuse } from "@/lib/server/nexboard";
import { decide, matterById } from "@/lib/server/nexboardLegal";
import { parseDecision } from "@/lib/nexboard/legalRules";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ matterId: string }> }) {
  return nexboardCall(request, "POST legal/matters/:matterId/decision", async () => {
    const parsed = parseDecision(await jsonBody(request));
    if ("error" in parsed) return refuse(400, parsed.error);
    const m = await matterById(decodeURIComponent((await params).matterId));
    if (!m) return refuse(404, "Nexus knows no such matter.");
    const r = await decide(m, parsed.decision);
    if ("conflict" in r) return refuse(400, `Decision ${parsed.decision.decisionId} was already sent for something else. Use a new decisionId.`);
    return answer("legal_decision_v1", r.data);
  });
}

// POST /api/nexboard/plans/changes (plan_change_v1): one price change NexBoard has had
// approved. A refused change is a 200 with status "refused"; 400 only for a body that is
// not a change, or a changeId already used for something else.
import { answer, jsonBody, nexboardCall, refuse } from "@/lib/server/nexboard";
import { changeData, submitChange } from "@/lib/server/nexboardPlans";
import { parseChange } from "@/lib/nexboard/planRules";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return nexboardCall(request, "POST plans/changes", async () => {
    const parsed = parseChange(await jsonBody(request));
    if ("error" in parsed) return refuse(400, parsed.error);
    const result = await submitChange(parsed.change);
    if ("different" in result) {
      return refuse(400, `Change ${parsed.change.changeId} was already sent with different details. Use a new changeId.`);
    }
    return answer("plan_change_v1", await changeData(result.row));
  });
}

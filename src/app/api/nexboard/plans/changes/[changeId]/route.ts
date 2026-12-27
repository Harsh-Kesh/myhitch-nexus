// GET /api/nexboard/plans/changes/{changeId} (plan_change_v1): what happened to one change.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { changeData, findChange, runPlanMoves } from "@/lib/server/nexboardPlans";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ changeId: string }> }) {
  return nexboardCall(request, "GET plans/changes/:changeId", async () => {
    await runPlanMoves();
    const row = await findChange((await params).changeId);
    return row ? answer("plan_change_v1", await changeData(row)) : refuse(404, "Nexus knows no change with that id.");
  });
}

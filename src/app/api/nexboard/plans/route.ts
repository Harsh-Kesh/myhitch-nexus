// GET /api/nexboard/plans (plans_v1): every plan, fee and commission Nexus charges, as it is now.
import { answer, nexboardCall } from "@/lib/server/nexboard";
import { readPlans, runPlanMoves } from "@/lib/server/nexboardPlans";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET plans", async () => {
    // Price notices and moves to a new price that are due (Nexus has no scheduler).
    await runPlanMoves();
    return answer("plans_v1", await readPlans(), { stripeChecked: false });
  });
}

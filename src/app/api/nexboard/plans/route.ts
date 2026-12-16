// GET /api/nexboard/plans (plans_v1): every plan, fee and commission Nexus charges, as it is now.
import { answer, nexboardCall } from "@/lib/server/nexboard";
import { readPlans } from "@/lib/server/nexboardPlans";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET plans", async () => answer("plans_v1", await readPlans(), { stripeChecked: false }));
}

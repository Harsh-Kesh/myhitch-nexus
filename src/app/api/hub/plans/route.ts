// GET /api/hub/plans (plans_v1): the same catalogue as GET /api/nexboard/plans, for the
// MYHitch hub (the mobile app's backend), checked with the hub's own key (HUB_API_KEY).
import { answer, nexboardCall } from "@/lib/server/nexboard";
import { readPlans } from "@/lib/server/nexboardPlans";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET hub/plans", async () => answer("plans_v1", await readPlans(), { stripeChecked: false }), {
    env: "HUB_API_KEY",
    value: process.env.HUB_API_KEY,
  });
}

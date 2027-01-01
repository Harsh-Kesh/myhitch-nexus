// GET /api/nexboard/earnings/periods/{period} (earning_period_v1): one month and every title's share.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { getPeriod } from "@/lib/server/earningPool";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ period: string }> }) {
  const { period } = await params;
  return nexboardCall(request, "GET earnings/periods/{period}", async () => {
    const found = await getPeriod(period);
    if (!found) return refuse(404, `No month ${period} has been worked out.`);
    return answer("earning_period_v1", found);
  });
}

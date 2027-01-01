// POST /api/nexboard/earnings/periods/{period}/finalize (earning_period_v1): makes a draft
// final. From then its amounts are in each channel's revenue and balance, and it can't
// change. Finalising a month that is already final answers it as it is.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { finalizePeriod } from "@/lib/server/earningPool";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ period: string }> }) {
  const { period } = await params;
  return nexboardCall(request, "POST earnings/periods/{period}/finalize", async () => {
    const found = await finalizePeriod(period);
    if (!found) return refuse(404, `No month ${period} has been worked out.`);
    return answer("earning_period_v1", found);
  });
}

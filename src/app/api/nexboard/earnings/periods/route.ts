// GET  /api/nexboard/earnings/periods (earning_periods_v1): every month worked out, newest first.
// POST /api/nexboard/earnings/periods (earning_period_v1): { period: "2026-12", income:
//      { amountCents, currency: "AUD" } }. Works out the month as a draft (again, if it is
//      still a draft) from that MYHitch income. Nothing is paid until it is finalised.
import { answer, jsonBody, nexboardCall, refuse } from "@/lib/server/nexboard";
import { calculatePeriod, listPeriods } from "@/lib/server/earningPool";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET earnings/periods", async () => answer("earning_periods_v1", { periods: await listPeriods() }));
}

export async function POST(request: Request) {
  return nexboardCall(request, "POST earnings/periods", async () => {
    const body = await jsonBody(request);
    if (!body) return refuse(400, "Send a JSON object: { period, income: { amountCents, currency } }.");
    const income = (body.income ?? {}) as Record<string, unknown>;
    const result = await calculatePeriod(String(body.period ?? ""), Number(income.amountCents), String(income.currency ?? "AUD"));
    if (result.outcome === "invalid") return refuse(400, result.reason);
    if (result.outcome === "final") return refuse(400, "That month is final and can't be worked out again.");
    return answer("earning_period_v1", { period: result.period, items: result.items });
  });
}

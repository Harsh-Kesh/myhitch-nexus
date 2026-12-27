// GET /api/plans/prices/: the plan prices in effect (NexBoard sets them; server/planPrices.ts),
// for client pages that show a price (lib/planPricesClient.tsx). Public: the pricing page shows
// the same numbers.
import { NextResponse } from "next/server";
import { loadPlanPrices } from "@/lib/server/planPrices";

export const dynamic = "force-dynamic";

export async function GET() {
  const { prices } = await loadPlanPrices();
  return NextResponse.json({ prices }, { headers: { "cache-control": "no-store" } });
}

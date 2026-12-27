import type { Metadata } from "next";
import { loadPlanPrices } from "@/lib/server/planPrices";
import { PlansClient } from "./plans-client";

export const metadata: Metadata = {
  title: "Plans & pricing",
  description: "Compare every MYHitch Nexus plan — Free, Premium, Family, Creator, Business and Enterprise.",
};

// Made for each visit, so a price NexBoard sets shows at once.
export const dynamic = "force-dynamic";

export default async function PlansPage() {
  const { prices } = await loadPlanPrices();
  return <PlansClient prices={prices} />;
}

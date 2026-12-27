"use client";
// The plan prices in effect, for client pages (NexBoard sets them; server/planPrices.ts). Read
// once per page load from /api/plans/prices/ and shared by every component that asks. Until
// that answer arrives, a page shows the prices it was given, else the starting prices in
// lib/planCatalog.ts. Checkout always charges the price in effect, whatever a page showed.
import * as React from "react";
import { CODE_PLAN_PRICES, type PlanPrices } from "@/lib/planCatalog";

let current: PlanPrices | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<(p: PlanPrices) => void>();

function load() {
  loading ??= fetch("/api/plans/prices/", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((body: { prices?: PlanPrices } | null) => {
      if (!body?.prices) return;
      current = body.prices;
      listeners.forEach((l) => l(body.prices!));
    })
    .catch(() => {
      // Try again next time a component asks.
      loading = null;
    });
}

/** The plan prices in effect. `initial`: prices the server already read for this page. */
export function usePlanPrices(initial?: PlanPrices): PlanPrices {
  const [prices, setPrices] = React.useState<PlanPrices>(initial ?? CODE_PLAN_PRICES);
  React.useEffect(() => {
    listeners.add(setPrices);
    if (current) setPrices(current);
    else if (!initial) load();
    return () => {
      listeners.delete(setPrices);
    };
  }, [initial]);
  return prices;
}

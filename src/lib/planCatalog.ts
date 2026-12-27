// Nexus's plans: which intervals each offers, their starting prices and their wording. No
// imports, so it can be shared by server and client code and loaded by
// tests/nexboard.test.mjs as it is.
//
// Prices: NexBoard sets them (POST /api/nexboard/plans/changes, amountCents), kept in the
// plan_prices table. The prices below are the ones in effect until NexBoard sets another.
// Read the price in effect through server/planPrices.ts (server) or usePlanPrices()
// (lib/planPricesClient.tsx, client); never PLAN_CATALOG.*.prices directly for a price
// shown or charged. Prices are billed with inline Stripe price_data (no Stripe Price
// object), so a new price needs nothing in Stripe.

export type PlanId = "premium" | "family" | "business" | "enterprise";
export type BillingInterval = "month" | "year";

export interface PlanDefinition {
  productName: string;
  currency: string;
  /** Only the intervals this plan actually offers — Family is month-only in the
   * pricing model, Premium/Business offer both with the graphic's own "save 17%".
   * Enterprise has none here on purpose: its real price is negotiated per organization
   * (organizations.enterprise_price_minor/enterprise_billing_interval), never a fixed
   * catalog number — see startEnterpriseSubscription() in server/subscriptions.ts, which
   * is the only path that ever creates one. */
  prices: Partial<Record<BillingInterval, number>>;
}

// Minor units (cents), AUD — client decision, 2026-09-25: this is an Australian
// platform (real org verification already uses the Australian Business Register/ABN
// lookup), and every price shown anywhere should be AUD, not the GBP this catalog
// originally shipped with. The numeric amounts (9.99, 99, 29, 290) are unchanged — only
// the currency code, matching the pricing page's own real numbers.
export const PLAN_CATALOG: Record<PlanId, PlanDefinition> = {
  premium: {
    productName: "Nexus Premium",
    currency: "aud",
    prices: { month: 999, year: 9900 },
  },
  family: {
    productName: "Nexus Family",
    currency: "aud",
    prices: { month: 1499 },
  },
  business: {
    productName: "Nexus Business",
    currency: "aud",
    prices: { month: 2900, year: 29000 },
  },
  enterprise: {
    productName: "Nexus Enterprise",
    currency: "aud",
    prices: {},
  },
};

/** The prices of the plans that have a fixed price, by plan and interval (cents). */
export type PlanPrices = Record<"premium" | "family" | "business", Partial<Record<BillingInterval, number>>>;

/** The prices in PLAN_CATALOG, used until NexBoard sets others. */
export const CODE_PLAN_PRICES: PlanPrices = {
  premium: { ...PLAN_CATALOG.premium.prices },
  family: { ...PLAN_CATALOG.family.prices },
  business: { ...PLAN_CATALOG.business.prices },
};

/** A plan price as customers read it: 999 → "$9.99", 2900 → "$29". */
export function formatAud(minor: number): string {
  return `$${(minor / 100).toFixed(minor % 100 === 0 ? 0 : 2)}`;
}

/** Whole-percent saving of the yearly price over 12 monthly payments (0 if the plan has
 * no yearly price), so "save N%" text follows the prices in effect. */
export function yearlySavingPercent(prices: Partial<Record<BillingInterval, number>>): number {
  const { month, year } = prices;
  return month && year ? Math.max(0, Math.round((1 - year / (month * 12)) * 100)) : 0;
}

/** Every plan on the pricing page, as customers read it. Free and Creator cost nothing
 * and so have no PLAN_CATALOG entry. */
export type ShownPlanId = "free" | "premium" | "family" | "creator" | "business" | "enterprise";

export const PLAN_TEXT: Record<ShownPlanId, { name: string; tagline: string; benefits: string[] }> = {
  free: {
    name: "Nexus Free",
    tagline: "Start Exploring",
    benefits: [
      "Watch videos & short clips",
      "Listen to music & audio",
      "Follow creators & channels",
      "Like, comment & share",
      "Create playlists & watchlists",
      "Selected live streams",
      "Content with ads",
      "Basic search & recommendations",
    ],
  },
  premium: {
    name: "Nexus Premium",
    tagline: "More Content. No Limits.",
    benefits: [
      "Ad-free MYHitch content",
      "All videos, music & live streams",
      "Background play (audio)",
      "Premium content bundles",
      "Downloads (where available)",
      "Enhanced video quality",
      "Early access to new features",
      "Priority support",
    ],
  },
  family: {
    name: "Nexus Family",
    tagline: "Entertainment for Everyone",
    benefits: [
      "All Premium benefits",
      "Up to 5 family profiles",
      "Parental controls",
      "Profile-based recommendations",
      "Safe viewing settings",
      "Family watchlists",
      "Ad-free MYHitch content",
      "Priority support",
    ],
  },
  creator: {
    name: "Nexus Creator",
    tagline: "Create. Share. Earn.",
    benefits: [
      "Creator channel & portfolio",
      "Upload videos, audio & live",
      "Analytics & audience insights",
      "Monetisation eligibility",
      "Fan subscriptions & tips",
      "Content management tools",
      "Collaboration opportunities",
      "Access to Nexus creator community",
    ],
  },
  business: {
    name: "Nexus Business",
    tagline: "Promote. Engage. Grow.",
    benefits: [
      "Verified business channel",
      "Commercial video campaigns",
      "Product & service links",
      "Campaign analytics",
      "Lead generation tools",
      "Employee access (up to 5)",
      "Integration with MYHitch platforms",
      "Priority business support",
    ],
  },
  enterprise: {
    name: "Nexus Enterprise",
    tagline: "Custom Solutions",
    benefits: [
      "All Business features",
      "Secure media workspace",
      "Large file transfer & storage",
      "Client review & approval workflow",
      "Version control & audit trail",
      "Multi-user & team permissions",
      "API access & system integration",
      "Dedicated account manager",
      "Custom contracts & support",
    ],
  },
};

/** The platform fee on a creator tip (tipping.ts): 10%, set in code. */
export const TIP_PLATFORM_FEE_BP = 1000;

// When the MYHitch Business Portal counts a business as approved. This mirrors the portal's own
// rule (business_account repo, src/lib/onboarding/effective-status.ts), so Nexus never treats a
// business as approved when the portal wouldn't. Three things have to agree:
//   - onboarding_progress.status: the registration is finished ("submitted", "in_review" or
//     "approved"). Never "in_progress" (unfinished) or "rejected";
//   - business_profiles.review_status: MYHitch's review says "approved";
//   - stripe_accounts: Stripe has fully verified the account (details submitted, card payments
//     on, nothing outstanding).
// A lookup that failed must be passed as undefined, which is never approved.

export interface PortalStripeFlags {
  details_submitted?: boolean | null;
  charges_enabled?: boolean | null;
  requirements_due?: string[] | null;
}

export function isPortalStripeVerified(account: PortalStripeFlags | null | undefined): boolean {
  return (
    account?.details_submitted === true &&
    account?.charges_enabled === true &&
    Array.isArray(account.requirements_due) &&
    account.requirements_due.length === 0
  );
}

const FINISHED = ["submitted", "in_review", "approved"];

export function isPortalBusinessApproved(input: {
  progressStatus: string | null | undefined;
  reviewStatus: string | null | undefined;
  stripe: PortalStripeFlags | null | undefined;
}): boolean {
  return (
    FINISHED.includes(input.progressStatus ?? "") &&
    input.reviewStatus === "approved" &&
    isPortalStripeVerified(input.stripe)
  );
}

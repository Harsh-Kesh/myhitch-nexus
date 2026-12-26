// Pure rules (tested in tests/nexboard-admin.test.mjs): what NexBoard may send to decide the
// things only a Nexus admin could decide before. Fields in NEXBOARD_DATA_CONTRACT.md,
// "Admin decisions".

export const REVIEW_TYPES = ["moderation", "campaign", "organisation", "enterprise"] as const;
export type ReviewType = (typeof REVIEW_TYPES)[number];

/** Moderation decisions NexBoard can make on a queue item, and the status each belongs to. */
export const MODERATION_ACTIONS = {
  approve: "approved",
  reject: "rejected",
  remove: "rejected",
  restrict: "rejected",
  "age-restrict": "rejected",
  "request-changes": "rejected",
} as const;
export type NexboardModerationAction = keyof typeof MODERATION_ACTIONS;

export interface ReviewDecision {
  status: "approved" | "rejected";
  reasons: string[];
  /** moderation only */
  action?: NexboardModerationAction;
  issueStrike?: boolean;
  /** enterprise approval only */
  priceCents?: number;
  interval?: "month" | "year";
}

export function isReviewType(value: string): value is ReviewType {
  return (REVIEW_TYPES as readonly string[]).includes(value);
}

function parseReasons(raw: unknown): string[] | { error: string } {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 10) return { error: "reasons must be a list of up to 10 sentences." };
  const reasons: string[] = [];
  for (const r of raw) {
    if (typeof r !== "string" || !r.trim() || r.length > 500) {
      return { error: "Each reason must be a sentence of up to 500 characters." };
    }
    reasons.push(r.trim());
  }
  return reasons;
}

export function parseReview(
  type: ReviewType,
  body: Record<string, unknown> | null,
): { decision: ReviewDecision } | { error: string } {
  if (!body) return { error: "Send a JSON object." };
  const { status } = body;
  if (status !== "approved" && status !== "rejected") return { error: 'status must be "approved" or "rejected".' };
  const reasons = parseReasons(body.reasons);
  if ("error" in reasons) return reasons;
  if (status === "rejected" && reasons.length === 0) return { error: "Give at least one reason for a rejection." };
  const decision: ReviewDecision = { status, reasons };

  if (type === "moderation") {
    const action = body.action ?? (status === "approved" ? "approve" : "reject");
    if (typeof action !== "string" || !(action in MODERATION_ACTIONS)) {
      return { error: `action must be one of ${Object.keys(MODERATION_ACTIONS).join(", ")}.` };
    }
    if (MODERATION_ACTIONS[action as NexboardModerationAction] !== status) {
      return { error: `action "${action}" doesn't go with status "${status}".` };
    }
    if (body.issueStrike !== undefined && typeof body.issueStrike !== "boolean") {
      return { error: "issueStrike must be true or false." };
    }
    decision.action = action as NexboardModerationAction;
    decision.issueStrike = body.issueStrike === true && status === "rejected";
  } else if (body.action !== undefined || body.issueStrike !== undefined) {
    return { error: "action and issueStrike are only for moderation items." };
  }

  if (type === "enterprise" && status === "approved") {
    const { priceCents, interval } = body;
    if (typeof priceCents !== "number" || !Number.isInteger(priceCents) || priceCents <= 0) {
      return { error: "Approving an Enterprise application needs priceCents, a whole number of cents above 0." };
    }
    if (interval !== "month" && interval !== "year") return { error: 'interval must be "month" or "year".' };
    decision.priceCents = priceCents;
    decision.interval = interval;
  }
  return { decision };
}

export const ACCOUNT_STATUSES = ["active", "suspended"] as const;

export function parseAccountStatus(
  body: Record<string, unknown> | null,
): { status: (typeof ACCOUNT_STATUSES)[number]; reason: string } | { error: string } {
  if (!body) return { error: "Send a JSON object." };
  if (body.status !== "active" && body.status !== "suspended") return { error: 'status must be "active" or "suspended".' };
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 8 || reason.length > 1000) return { error: "Give a reason of 8 to 1000 characters." };
  return { status: body.status, reason };
}

export const LIVE_ACTIONS = ["terminate", "disable-chat", "age-gate", "warn"] as const;

export function parseLiveAction(
  body: Record<string, unknown> | null,
): { action: (typeof LIVE_ACTIONS)[number]; reason: string } | { error: string } {
  if (!body) return { error: "Send a JSON object." };
  const { action } = body;
  if (typeof action !== "string" || !(LIVE_ACTIONS as readonly string[]).includes(action)) {
    return { error: `action must be one of ${LIVE_ACTIONS.join(", ")}.` };
  }
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 8 || reason.length > 1000) return { error: "Give a reason of 8 to 1000 characters." };
  return { action: action as (typeof LIVE_ACTIONS)[number], reason };
}

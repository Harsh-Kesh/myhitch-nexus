// Server-only. The decisions only a Nexus admin could make before, made from NexBoard instead
// (fields in NEXBOARD_DATA_CONTRACT.md, "Admin decisions"). MYHitch runs admin from NexBoard and
// doesn't sign in to Nexus to do it, so NexBoard reads what is waiting and sends a decision, and
// Nexus carries it out with the very functions the admin pages use. Every decision lands in the
// admin audit log as "MYHitch (NexBoard)".
//
// Already through NexBoard elsewhere: reports and copyright claims (nexboardLegal.ts), prices and
// fees (nexboardPlans.ts), business terms (nexboardTerms.ts). Payouts are paid by Stripe on their
// own; the admin pages only show them, so there is nothing to decide.
import "server-only";
import { createHash } from "node:crypto";
import type { NexboardModerationAction, ReviewDecision, ReviewType } from "../nexboard/adminRules";
import { approveEnterpriseApplication, rejectEnterpriseApplication } from "./adminEnterprise";
import { decideOrganisationVerification } from "./adminOrganizations";
import { updateAdminUserStatus } from "./adminUsers";
import { decideCampaign } from "./campaigns";
import { query, queryOne } from "./db";
import { applyLiveIntervention, type LiveIntervention } from "./liveIntervention";
import { actionModerationItem } from "./moderation";

export const NEXBOARD_ADMIN = { id: null, name: "MYHitch (NexBoard)", roles: [] as string[] };
const STAFF_ROLES = ["moderator", "finance-admin", "super-admin", "admin"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

export interface ReviewItem {
  type: ReviewType;
  id: string;
  fingerprint: string;
  title: string;
  channel: { id: string; name: string } | null;
  submittedAt: string | null;
  priority: string;
  decisions: string[];
  fields: Record<string, unknown>;
}

function item(base: Omit<ReviewItem, "fingerprint">): ReviewItem {
  const fingerprint = createHash("md5").update(JSON.stringify([base.type, base.id, base.title, base.fields])).digest("hex");
  return { ...base, fingerprint };
}

/** Everything waiting for an admin decision, oldest first, at most 500 of each type. */
export async function listReviewQueue(): Promise<ReviewItem[]> {
  const [moderation, campaigns, organisations, enterprise] = await Promise.all([
    query<{
      id: string; kind: string; target_id: string; title: string; priority: string; submitted_at: Date;
      channel_id: string | null; channel_name: string | null; comment_body: string | null; held_reason: string | null;
      video_title: string | null;
    }>(
      `select q.id, q.kind, q.target_id, q.title, q.priority, q.submitted_at,
              o.id as channel_id, o.name as channel_name,
              c.body as comment_body, c.held_reason, v.title as video_title
         from moderation_queue q
         left join organizations o on o.id = q.channel_id
         left join video_comments c on q.kind = 'comment' and c.id = q.target_id
         left join videos v on v.id = case when q.kind = 'content' then q.target_id else c.video_id end
        where q.queue = 'pending-review' and q.status = 'open' and q.kind in ('content', 'comment', 'live')
        order by q.submitted_at asc
        limit 500`,
    ),
    query<{
      id: string; name: string; objective: string; budget_minor: number; currency: string; start_date: string;
      end_date: string; created_at: Date; org_id: string; org_name: string; creatives: string; with_asset: string;
    }>(
      `select c.id, c.name, c.objective, c.budget_minor, c.currency, c.start_date::text, c.end_date::text, c.created_at,
              o.id as org_id, o.name as org_name,
              (select count(*) from campaign_creatives cc where cc.campaign_id = c.id) as creatives,
              (select count(*) from campaign_creatives cc where cc.campaign_id = c.id and cc.asset_path is not null) as with_asset
         from campaigns c join organizations o on o.id = c.advertiser_org_id
        where c.status = 'pending'
        order by c.created_at asc
        limit 500`,
    ),
    query<{
      id: string; name: string; type: string; country: string | null; legal_entity_name: string | null;
      trading_name: string | null; entity_type: string | null; country_of_registration: string | null;
      abn_lookup_status: string | null; abn_lookup_entity_name: string | null; submitted_at: Date | null;
    }>(
      `select o.id, o.name, o.type::text as type, o.country, v.legal_entity_name, v.trading_name, v.entity_type,
              v.country_of_registration, v.abn_lookup_status, v.abn_lookup_entity_name, v.submitted_at
         from organizations o left join organization_verification v on v.organization_id = o.id
        where o.verification_status = 'pending'
        order by v.submitted_at asc nulls last
        limit 500`,
    ),
    query<{ id: string; name: string; country: string | null; created_at: Date }>(
      `select id, name, country, created_at from organizations
        where enterprise_status = 'pending'
        order by created_at asc
        limit 500`,
    ),
  ]);

  return [
    ...moderation.map((r) =>
      item({
        type: "moderation",
        id: r.id,
        title: r.title,
        channel: r.channel_id ? { id: r.channel_id, name: r.channel_name ?? "" } : null,
        submittedAt: iso(r.submitted_at),
        priority: r.priority,
        decisions: r.kind === "live" ? ["approve", "remove", "age-restrict"] : r.kind === "comment" ? ["approve", "reject"] : ["approve", "reject", "remove", "restrict", "age-restrict", "request-changes"],
        fields: {
          kind: r.kind === "content" ? "video" : r.kind,
          targetId: r.target_id,
          videoTitle: r.video_title,
          // A held comment is shown so it can be judged; this is the one place free text is sent.
          ...(r.kind === "comment" ? { text: r.comment_body, heldReason: r.held_reason } : {}),
        },
      }),
    ),
    ...campaigns.map((r) =>
      item({
        type: "campaign",
        id: r.id,
        title: r.name,
        channel: { id: r.org_id, name: r.org_name },
        submittedAt: iso(r.created_at),
        priority: "normal",
        decisions: ["approved", "rejected"],
        fields: {
          objective: r.objective,
          budgetCents: r.budget_minor,
          currency: r.currency,
          startDate: r.start_date,
          endDate: r.end_date,
          creatives: Number(r.creatives),
          creativesWithAsset: Number(r.with_asset),
        },
      }),
    ),
    ...organisations.map((r) =>
      item({
        type: "organisation",
        id: r.id,
        title: r.name,
        channel: { id: r.id, name: r.name },
        submittedAt: iso(r.submitted_at),
        priority: "normal",
        decisions: ["approved", "rejected"],
        fields: {
          organisationType: r.type,
          legalName: r.legal_entity_name,
          tradingName: r.trading_name,
          entityType: r.entity_type,
          country: r.country_of_registration ?? r.country,
          abnCheck: r.abn_lookup_status,
          abnRegisteredName: r.abn_lookup_entity_name,
        },
      }),
    ),
    ...enterprise.map((r) =>
      item({
        type: "enterprise",
        id: r.id,
        title: r.name,
        channel: { id: r.id, name: r.name },
        submittedAt: iso(r.created_at),
        priority: "normal",
        decisions: ["approved", "rejected"],
        fields: { country: r.country },
      }),
    ),
  ];
}

export type ReviewOutcome =
  | { status: "carried_out"; type: ReviewType; id: string; decision: string; auditId?: string }
  | { status: "refused"; type: ReviewType; id: string; refusal: "not_waiting" | "no_creative_with_asset" | "not_supported"; message: string }
  | { status: "not_found" };

/** Carries out NexBoard's decision. Only an item still waiting is decided, so a retried call
 * never decides twice. */
export async function decideReview(type: ReviewType, id: string, d: ReviewDecision): Promise<ReviewOutcome> {
  const reason = d.reasons.join(" ");
  const refused = (refusal: "not_waiting" | "no_creative_with_asset" | "not_supported", message: string): ReviewOutcome => ({
    status: "refused", type, id, refusal, message,
  });
  const done = (decision: string, auditId?: string): ReviewOutcome => ({ status: "carried_out", type, id, decision, auditId });
  if (!UUID.test(id)) return { status: "not_found" };

  if (type === "moderation") {
    const row = await queryOne<{ status: string; queue: string }>(`select status, queue from moderation_queue where id = $1`, [id]);
    if (!row || row.queue !== "pending-review") return { status: "not_found" };
    if (row.status !== "open") return refused("not_waiting", "This item was already decided.");
    const action = d.action as NexboardModerationAction;
    const r = await actionModerationItem(NEXBOARD_ADMIN, id, action, reason, { issueStrike: d.issueStrike });
    if (r.outcome === "not_found") return { status: "not_found" };
    if (r.outcome === "unsupported") return refused("not_supported", r.message);
    return done(action, r.auditId);
  }

  if (type === "campaign") {
    const row = await queryOne<{ status: string }>(`select status from campaigns where id = $1`, [id]);
    if (!row) return { status: "not_found" };
    if (row.status !== "pending") return refused("not_waiting", "This campaign isn't waiting for a decision.");
    const r = await decideCampaign(NEXBOARD_ADMIN, id, d.status === "approved" ? "active" : "rejected", reason);
    if (r.outcome === "not_found") return { status: "not_found" };
    if (r.outcome === "no_approved_creatives") {
      return refused("no_creative_with_asset", "The campaign has no ad with an uploaded file, so it can't run. Reject it or wait for the advertiser.");
    }
    return done(d.status);
  }

  if (type === "organisation") {
    const row = await queryOne<{ verification_status: string }>(`select verification_status from organizations where id = $1`, [id]);
    if (!row) return { status: "not_found" };
    if (row.verification_status !== "pending") return refused("not_waiting", "This organisation isn't waiting for verification.");
    await decideOrganisationVerification(NEXBOARD_ADMIN, id, d.status === "approved" ? "verified" : "rejected", reason);
    return done(d.status);
  }

  const row = await queryOne<{ enterprise_status: string | null }>(`select enterprise_status from organizations where id = $1`, [id]);
  if (!row) return { status: "not_found" };
  if (row.enterprise_status !== "pending") return refused("not_waiting", "This Enterprise application isn't waiting for a decision.");
  if (d.status === "approved") {
    await approveEnterpriseApplication(NEXBOARD_ADMIN, id, d.priceCents as number, d.interval as "month" | "year", reason);
  } else {
    await rejectEnterpriseApplication(NEXBOARD_ADMIN, id, reason);
  }
  return done(d.status);
}

export type AccountStatusOutcome =
  | { status: "carried_out"; accountId: string; accountStatus: string }
  | { status: "refused"; accountId: string; refusal: "staff_account" | "closed_account"; message: string }
  | { status: "not_found" };

/** Suspends an account (ending its sessions) or makes it active again. Staff accounts and
 * closed accounts are left to an admin. */
export async function setAccountStatus(
  accountId: string,
  next: "active" | "suspended",
  reason: string,
): Promise<AccountStatusOutcome> {
  if (!UUID.test(accountId)) return { status: "not_found" };
  const row = await queryOne<{ status: string; staff: boolean }>(
    `select a.status,
            exists (select 1 from account_roles r where r.account_id = a.id and r.role::text = any($2::text[])) as staff
       from accounts a where a.id = $1`,
    [accountId, STAFF_ROLES],
  );
  if (!row) return { status: "not_found" };
  if (row.staff) {
    return { status: "refused", accountId, refusal: "staff_account", message: "This is a MYHitch staff account. Change it from Nexus admin." };
  }
  if (row.status === "closed") {
    return { status: "refused", accountId, refusal: "closed_account", message: "This account is closed." };
  }
  if (row.status !== next) await updateAdminUserStatus(NEXBOARD_ADMIN, accountId, next, reason);
  return { status: "carried_out", accountId, accountStatus: next };
}

export interface LiveStreamItem {
  id: string;
  title: string;
  status: string;
  channel: { id: string; name: string };
  scheduledStart: string | null;
  startedAt: string | null;
  chatEnabled: boolean;
  minAgeRating: string | null;
  openIncidents: number;
}

/** Streams that are live now or scheduled, live first. */
export async function listLiveStreams(): Promise<LiveStreamItem[]> {
  const rows = await query<{
    id: string; title: string; status: string; channel_id: string; channel_name: string; scheduled_start: Date | null;
    actual_start: Date | null; chat_enabled: boolean; min_age_rating: string | null; incidents: string;
  }>(
    `select e.id, e.title, e.status, o.id as channel_id, o.name as channel_name, e.scheduled_start, e.actual_start,
            e.chat_enabled, e.min_age_rating,
            (select count(*) from moderation_queue q where q.kind = 'live' and q.target_id = e.id and q.status = 'open') as incidents
       from live_events e join organizations o on o.id = e.channel_id
      where e.status in ('live', 'scheduled')
      order by (e.status = 'live') desc, coalesce(e.actual_start, e.scheduled_start, e.created_at) asc
      limit 500`,
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    channel: { id: r.channel_id, name: r.channel_name },
    scheduledStart: iso(r.scheduled_start),
    startedAt: iso(r.actual_start),
    chatEnabled: r.chat_enabled,
    minAgeRating: r.min_age_rating,
    openIncidents: Number(r.incidents),
  }));
}

export type LiveOutcome =
  | { status: "carried_out"; streamId: string; action: LiveIntervention }
  | { status: "refused"; streamId: string; refusal: "not_live"; message: string }
  | { status: "not_found" };

export async function interveneLive(streamId: string, action: LiveIntervention, reason: string): Promise<LiveOutcome> {
  if (!UUID.test(streamId)) return { status: "not_found" };
  const event = await queryOne<{ id: string; channel_id: string; status: string }>(
    `select id, channel_id, status from live_events where id = $1`,
    [streamId],
  );
  if (!event) return { status: "not_found" };
  if (event.status !== "live" && event.status !== "scheduled") {
    return { status: "refused", streamId, refusal: "not_live", message: "This stream has already ended." };
  }
  await applyLiveIntervention(
    { id: null, name: NEXBOARD_ADMIN.name, role: "nexboard" },
    { id: event.id, channelId: event.channel_id },
    action,
    reason,
  );
  return { status: "carried_out", streamId, action };
}

// Server-only. What an admin can do to a live stream, shared by the admin Live page
// (/api/admin/live/[id]/intervention/) and NexBoard (/api/nexboard/live/[id]/intervention/),
// so both do exactly the same thing and both are written to the audit log.
import "server-only";
import { query } from "./db";
import { recordAudit } from "./moderation";

export const LIVE_INTERVENTIONS = ["terminate", "disable-chat", "age-gate", "warn"] as const;
export type LiveIntervention = (typeof LIVE_INTERVENTIONS)[number];

export function isLiveIntervention(value: unknown): value is LiveIntervention {
  return typeof value === "string" && (LIVE_INTERVENTIONS as readonly string[]).includes(value);
}

export async function applyLiveIntervention(
  actor: { id: string | null; name: string; role: string },
  event: { id: string; channelId: string },
  action: LiveIntervention,
  reason: string,
): Promise<void> {
  if (action === "terminate") {
    await query(`update live_events set status = 'ended', ended_at = now() where id = $1`, [event.id]);
  } else if (action === "disable-chat") {
    await query(`update live_events set chat_enabled = false where id = $1`, [event.id]);
  } else if (action === "age-gate") {
    await query(`update live_events set min_age_rating = '18+' where id = $1`, [event.id]);
  } else {
    await query(
      `insert into notifications (account_id, type, target_url, title, message)
       select m.account_id, 'system', '/studio/live', 'Warning from moderation', $1
       from memberships m
       where m.organization_id = $2`,
      [reason, event.channelId],
    );
  }

  await recordAudit({
    actorAccountId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: `live_event.${action}`,
    targetType: "live_event",
    targetId: event.id,
    reason,
    severity: action === "terminate" ? "critical" : "warning",
  });
}

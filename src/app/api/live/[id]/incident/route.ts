// POST /api/live/[id]/incident: the host asks MYHitch's moderators to look at their stream now.
import { NextResponse, type NextRequest } from "next/server";
import { query, queryOne } from "@/lib/server/db";
import { getLiveEventById, isLiveEventModerator } from "@/lib/server/liveEvents";
import { flagForReview } from "@/lib/server/moderation";
import { getRequestAccount } from "@/lib/server/rbac";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const event = UUID.test(id) ? await getLiveEventById(id) : null;
  if (!event) return NextResponse.json({ error: "Stream not found." }, { status: 404 });
  if (!(await isLiveEventModerator(account.id, id, account.roles))) {
    return NextResponse.json({ error: "Only the host can report an incident." }, { status: 403 });
  }

  // Pressing it twice in the heat of the moment is one incident, not two.
  const open = await queryOne<{ id: string }>(
    `select id from moderation_queue where kind = 'live' and target_id = $1 and status in ('open', 'escalated')`,
    [id],
  );
  if (open) {
    await query(`update moderation_queue set report_count = report_count + 1 where id = $1`, [open.id]);
  } else {
    await flagForReview({
      kind: "live",
      targetId: id,
      title: event.title,
      channelId: event.channelId,
      queue: "live-incident",
      priority: "urgent",
      notes: `Reported by ${account.fullName} from the live page.`,
    });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}

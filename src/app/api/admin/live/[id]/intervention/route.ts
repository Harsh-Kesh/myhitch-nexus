import { NextResponse, type NextRequest } from "next/server";
import { getRequestAccount, hasAnyRole } from "@/lib/server/rbac";
import { getLiveEventById } from "@/lib/server/liveEvents";
import { applyLiveIntervention, isLiveIntervention } from "@/lib/server/liveIntervention";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const account = await getRequestAccount(request);
  if (!account || !hasAnyRole(account, ["super-admin"])) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { id } = await params;
  const event = await getLiveEventById(id);
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  let body: { action: string; reason: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const { action, reason } = body;
  if (!reason || reason.trim().length < 8) {
    return NextResponse.json({ error: "Reason must be at least 8 characters" }, { status: 400 });
  }
  if (!isLiveIntervention(action)) {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  await applyLiveIntervention(
    // Simplified as we will collapse tiers
    { id: account.id, name: account.fullName, role: "super-admin" },
    { id, channelId: event.channelId },
    action,
    reason,
  );

  return NextResponse.json({ success: true });
}

// GET /api/live/events/[id] — real event detail lookup.
// PATCH /api/live/events/[id] { slowMode } — the host's chat controls.
import { NextResponse, type NextRequest } from "next/server";
import { getLiveEventById, isLiveEventModerator, setSlowMode } from "@/lib/server/liveEvents";
import { getRequestAccount } from "@/lib/server/rbac";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = await getLiveEventById(id);
  if (!event) {
    return NextResponse.json({ error: "Event not found." }, { status: 404 });
  }
  return NextResponse.json(event);
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!(await isLiveEventModerator(account.id, id, account.roles))) {
    return NextResponse.json({ error: "You don't moderate this stream." }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { slowMode?: unknown } | null;
  if (typeof body?.slowMode !== "boolean") {
    return NextResponse.json({ error: "slowMode must be true or false." }, { status: 400 });
  }
  const event = await setSlowMode(id, body.slowMode);
  return event ? NextResponse.json(event) : NextResponse.json({ error: "Event not found." }, { status: 404 });
}

// DELETE /api/studio/videos/[id]/subtitles/[trackId]/ — removes a track (and its translations).
import { NextResponse, type NextRequest } from "next/server";
import { getRequestAccount } from "@/lib/server/rbac";
import { channelOfOwnVideo } from "@/lib/server/subtitleAccess";
import { deleteTrack } from "@/lib/server/subtitleFiles";

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string; trackId: string }> }) {
  const { id, trackId } = await params;
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  try {
    const access = await channelOfOwnVideo(account.id, id);
    if (access === "missing") return NextResponse.json({ error: "Video not found." }, { status: 404 });
    if (access === "not_member") return NextResponse.json({ error: "You don't own this video." }, { status: 403 });
    if (!(await deleteTrack(id, trackId))) return NextResponse.json({ error: "Subtitles not found." }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error(`DELETE /api/studio/videos/${id}/subtitles/${trackId} failed`, err);
    return NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });
  }
}

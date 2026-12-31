// GET  /api/studio/videos/[id]/subtitles/ — the video's subtitle tracks, for its channel.
// POST /api/studio/videos/[id]/subtitles/ { language, languageCode, kind, text } — adds an
// .srt or .vtt file (kept as WebVTT). One in the same language and kind is replaced.
import { NextResponse, type NextRequest } from "next/server";
import { getRequestAccount } from "@/lib/server/rbac";
import { channelOfOwnVideo } from "@/lib/server/subtitleAccess";
import { listTracks, prepareTrack, saveTrack } from "@/lib/server/subtitleFiles";

async function own(request: NextRequest, id: string) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const access = await channelOfOwnVideo(account.id, id);
  if (access === "missing") return NextResponse.json({ error: "Video not found." }, { status: 404 });
  if (access === "not_member") return NextResponse.json({ error: "You don't own this video." }, { status: 403 });
  return null;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const refused = await own(request, id);
    if (refused) return refused;
    return NextResponse.json({ tracks: await listTracks(id) });
  } catch (err) {
    console.error(`GET /api/studio/videos/${id}/subtitles failed`, err);
    return NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  try {
    const refused = await own(request, id);
    if (refused) return refused;
    const track = prepareTrack(body);
    if (!track.ok) return NextResponse.json({ error: track.reason }, { status: 400 });
    if (!track.vtt) return NextResponse.json({ error: "Choose an .srt or .vtt file." }, { status: 400 });
    return NextResponse.json({ track: await saveTrack(id, { ...track, vtt: track.vtt }) }, { status: 201 });
  } catch (err) {
    console.error(`POST /api/studio/videos/${id}/subtitles failed`, err);
    return NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });
  }
}

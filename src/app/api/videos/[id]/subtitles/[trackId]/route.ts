// GET /api/videos/[id]/subtitles/[trackId]/ — one subtitle track as WebVTT, for the player.
import { NextResponse, type NextRequest } from "next/server";
import { getRequestAccount } from "@/lib/server/rbac";
import { countryCodeFromHeaders } from "@/lib/server/requestMeta";
import { maySeeSubtitles } from "@/lib/server/subtitleAccess";
import { trackVtt } from "@/lib/server/subtitleFiles";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; trackId: string }> }) {
  const { id, trackId } = await params;
  try {
    const account = await getRequestAccount(request);
    const profileId = request.nextUrl.searchParams.get("profileId");
    if (!(await maySeeSubtitles(account?.id ?? null, id, profileId, countryCodeFromHeaders(request.headers)))) {
      return NextResponse.json({ error: "These subtitles aren't available to you." }, { status: 403 });
    }
    const vtt = await trackVtt(id, trackId);
    if (!vtt) return NextResponse.json({ error: "Subtitles not found." }, { status: 404 });
    return new NextResponse(vtt, {
      headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "private, max-age=300" },
    });
  } catch (err) {
    console.error(`GET /api/videos/${id}/subtitles/${trackId} failed`, err);
    return NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });
  }
}

// POST /api/videos/[id]/subtitles/translate/ { to } — subtitles in another language, made by
// Google Translate from the video's own file the first time anyone asks, then kept. Signed-in
// viewers who may watch the title (or its preview) only, since each new language costs money.
import { NextResponse, type NextRequest } from "next/server";
import { TranslateNotConfiguredError, translateConfigured } from "@/lib/server/googleTranslate";
import { getRequestAccount } from "@/lib/server/rbac";
import { countryCodeFromHeaders } from "@/lib/server/requestMeta";
import { maySeeSubtitles } from "@/lib/server/subtitleAccess";
import { translatedTrack } from "@/lib/server/subtitleFiles";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in to translate subtitles." }, { status: 401 });
  if (!translateConfigured()) {
    return NextResponse.json({ error: "Subtitle translation isn't set up yet.", code: "not_configured" }, { status: 503 });
  }
  let body: { to?: unknown; profileId?: unknown };
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const to = typeof body.to === "string" ? body.to : "";
  const profileId = typeof body.profileId === "string" ? body.profileId : null;
  try {
    if (!(await maySeeSubtitles(account.id, id, profileId, countryCodeFromHeaders(request.headers)))) {
      return NextResponse.json({ error: "These subtitles aren't available to you." }, { status: 403 });
    }
    const result = await translatedTrack(id, to);
    switch (result.outcome) {
      case "unknown_language":
        return NextResponse.json({ error: "That language isn't offered." }, { status: 400 });
      case "no_source":
        return NextResponse.json({ error: "This title has no subtitles to translate." }, { status: 404 });
      case "ready":
        return NextResponse.json({ track: result.track });
    }
  } catch (err) {
    if (err instanceof TranslateNotConfiguredError) {
      return NextResponse.json({ error: "Subtitle translation isn't set up yet.", code: "not_configured" }, { status: 503 });
    }
    console.error(`POST /api/videos/${id}/subtitles/translate failed`, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "The translation didn't work. Try again in a minute." }, { status: 502 });
  }
}

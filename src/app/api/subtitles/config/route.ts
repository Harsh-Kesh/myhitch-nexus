// GET /api/subtitles/config/ — whether subtitles can be translated here, and into what.
import { NextResponse } from "next/server";
import { translateConfigured } from "@/lib/server/googleTranslate";
import { SUBTITLE_LANGUAGES } from "@/lib/subtitle-languages";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    { translate: translateConfigured(), languages: SUBTITLE_LANGUAGES },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}

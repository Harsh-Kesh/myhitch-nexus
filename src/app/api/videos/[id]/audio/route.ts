// GET /api/videos/[id]/audio — a short-lived link the website's music player streams
// from. Audio only: an uploaded track plays in a browser as it is, so it doesn't have to
// wait for the transcoding step that uploaded video does. Same gate as everything else
// that plays (playbackAuthorization.ts's authorizeVideoAccess()).
import { NextResponse, type NextRequest } from "next/server";
import { mintVideoStreamUrl } from "@/lib/server/playbackAuthorization";
import { getRequestAccount } from "@/lib/server/rbac";
import { countryCodeFromHeaders } from "@/lib/server/requestMeta";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getRequestAccount(request);

  try {
    const result = await mintVideoStreamUrl(
      account?.id ?? null,
      id,
      countryCodeFromHeaders(request.headers),
      { profileId: request.nextUrl.searchParams.get("profileId"), kind: "audio" },
    );
    switch (result.outcome) {
      case "not_found":
        return NextResponse.json({ error: "This track isn't available." }, { status: 404 });
      case "not_entitled":
        return NextResponse.json({ error: "This track isn't included with your account." }, { status: 403 });
      case "not_processed":
        return NextResponse.json({ error: "This track has no audio file yet." }, { status: 409 });
      case "success":
        return NextResponse.json(
          { url: result.url, expiresAt: result.expiresAt },
          { headers: { "Cache-Control": "private, no-store" } },
        );
    }
  } catch (err) {
    console.error(`GET /api/videos/${id}/audio failed`, err);
    return NextResponse.json({ error: "Couldn't load this track. Try again." }, { status: 500 });
  }
}

// GET /api/videos/[id]/stream — a short-lived link the website's video player plays from.
// It's the channel's own file, so it plays at the one quality it was uploaded in. Same gate
// as everything else that plays (playbackAuthorization.ts's authorizeVideoAccess()).
import { NextResponse, type NextRequest } from "next/server";
import { mintVideoStreamUrl } from "@/lib/server/playbackAuthorization";
import { getRequestAccount } from "@/lib/server/rbac";
import { countryCodeFromHeaders } from "@/lib/server/requestMeta";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const account = await getRequestAccount(request);
    const result = await mintVideoStreamUrl(
      account?.id ?? null,
      id,
      countryCodeFromHeaders(request.headers),
      { profileId: request.nextUrl.searchParams.get("profileId"), kind: "video" },
    );
    switch (result.outcome) {
      case "not_found":
        return NextResponse.json({ error: "This video isn't available." }, { status: 404 });
      case "not_entitled":
        return NextResponse.json({ error: "This video isn't included with your account." }, { status: 403 });
      case "not_processed":
        return NextResponse.json({ error: "This video has no file yet." }, { status: 409 });
      case "success":
        return NextResponse.json(
          { url: result.url, expiresAt: result.expiresAt },
          { headers: { "Cache-Control": "private, no-store" } },
        );
    }
  } catch (err) {
    console.error(`GET /api/videos/${id}/stream failed`, err);
    return NextResponse.json({ error: "Couldn't load this video. Try again." }, { status: 500 });
  }
}

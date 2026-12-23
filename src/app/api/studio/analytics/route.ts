// GET /api/studio/analytics?channelId=&range= — real counterpart of the mock's
// getCreatorAnalytics(), first slice. See analytics.ts's module header for exactly what
// is and isn't real yet.
import { NextResponse, type NextRequest } from "next/server";
import { getRealCreatorAnalytics, type AnalyticsRange } from "@/lib/server/analytics";
import { belongsToChannel, getRequestAccount } from "@/lib/server/rbac";

const VALID_RANGES: AnalyticsRange[] = ["7d", "28d", "90d", "365d"];

export async function GET(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const channelId = request.nextUrl.searchParams.get("channelId");
  if (!channelId) {
    return NextResponse.json({ error: "channelId is required." }, { status: 400 });
  }
  if (!(await belongsToChannel(account, channelId))) {
    return NextResponse.json({ error: "You aren't a member of that channel." }, { status: 403 });
  }

  const rangeParam = request.nextUrl.searchParams.get("range") ?? "28d";
  const range = VALID_RANGES.includes(rangeParam as AnalyticsRange) ? (rangeParam as AnalyticsRange) : "28d";
  const videoId = request.nextUrl.searchParams.get("videoId");

  try {
    const analytics = await getRealCreatorAnalytics(channelId, range, videoId);
    return NextResponse.json(analytics);
  } catch (err) {
    console.error("GET /api/studio/analytics failed", err);
    return NextResponse.json({ error: "Failed to load analytics." }, { status: 500 });
  }
}

// GET /api/studio/earnings/?channelId= — the channel's MYHitch earnings pool: whether it can
// earn, how the score is worked out, this month's activity so far and its finalised months.
import { NextResponse, type NextRequest } from "next/server";
import { channelEarningsView } from "@/lib/server/earningPool";
import { belongsToChannel, getRequestAccount } from "@/lib/server/rbac";

export async function GET(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const channelId = request.nextUrl.searchParams.get("channelId");
  if (!channelId) return NextResponse.json({ error: "channelId is required." }, { status: 400 });
  if (!(await belongsToChannel(account, channelId))) {
    return NextResponse.json({ error: "You aren't a member of that channel." }, { status: 403 });
  }
  try {
    return NextResponse.json(await channelEarningsView(channelId));
  } catch (err) {
    if ((err as { code?: string })?.code === "42P01") {
      return NextResponse.json({ error: "The earnings pool isn't set up here yet." }, { status: 503 });
    }
    console.error("GET /api/studio/earnings failed", err);
    return NextResponse.json({ error: "Couldn't load your earnings." }, { status: 500 });
  }
}

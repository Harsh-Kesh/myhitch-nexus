// GET /api/admin/summary — real counterpart of the mock's getAdminSummary(). Admin-only.
import { NextResponse, type NextRequest } from "next/server";
import { getOpenQueueCounts, getModerationTrend } from "@/lib/server/moderation";
import { countOpenCopyrightCases } from "@/lib/server/copyright";
import { getPlatformRevenueSummary } from "@/lib/server/commissions";
import { getRequestAccount, hasAnyRole } from "@/lib/server/rbac";
import { query } from "@/lib/server/db";

export async function GET(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (!hasAnyRole(account, ["super-admin"])) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const [queueCounts, copyrightClaims, trend, [totals], revenue] = await Promise.all([
    getOpenQueueCounts(),
    countOpenCopyrightCases(),
    getModerationTrend(30),
    query<{ users: string; campaigns: string; live: string }>(
      `select (select count(*) from accounts) as users,
         (select count(*) from campaigns where status = 'pending') as campaigns,
         (select count(*) from live_events where status = 'live') as live`,
    ),
    getPlatformRevenueSummary(),
  ]);

  return NextResponse.json({
    pendingContent: queueCounts.pendingContent,
    reportedContent: queueCounts.reportedContent,
    copyrightClaims,
    liveIncidents: queueCounts.liveIncidents,
    verificationQueue: queueCounts.verificationQueue,
    campaignsAwaitingApproval: Number(totals?.campaigns ?? 0),
    activeLiveEvents: Number(totals?.live ?? 0),
    totalUsers: Number(totals?.users ?? 0),
    revenue30d: { amount: revenue.commission30dMinor, currency: revenue.currency },
    payoutsDue: { amount: revenue.payoutsDueMinor, currency: revenue.currency },
    trend,
  });
}

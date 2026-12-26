// POST /api/nexboard/accounts/{accountId}/status (account_status_v1): suspend an account or
// make it active again.
import { answer, jsonBody, nexboardCall, refuse } from "@/lib/server/nexboard";
import { setAccountStatus } from "@/lib/server/nexboardAdmin";
import { parseAccountStatus } from "@/lib/nexboard/adminRules";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ accountId: string }> }) {
  return nexboardCall(request, "POST accounts/:accountId/status", async () => {
    const parsed = parseAccountStatus(await jsonBody(request));
    if ("error" in parsed) return refuse(400, parsed.error);
    const r = await setAccountStatus(decodeURIComponent((await params).accountId), parsed.status, parsed.reason);
    if (r.status === "not_found") return refuse(404, "Nexus knows no such account.");
    return answer("account_status_v1", r);
  });
}

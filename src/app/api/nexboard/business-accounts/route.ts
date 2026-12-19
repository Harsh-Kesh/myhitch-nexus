// GET /api/nexboard/business-accounts?limit=&offset= (business_accounts_v1): every business on
// Nexus with what it pays and the fee MYHitch takes on its sales, by accountId. Terms whose
// start or end has come are applied first (server/nexboardTerms.ts runDueTerms).
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { loadBusinessAccounts } from "@/lib/server/nexboardTerms";
import { parsePaging } from "@/lib/nexboard/revenueRows";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET business-accounts", async () => {
    const paging = parsePaging(new URL(request.url).searchParams, false);
    if ("error" in paging) return refuse(400, paging.error);
    const rows = await loadBusinessAccounts();
    return answer("business_accounts_v1", rows.slice(paging.offset, paging.offset + paging.limit), {
      total: rows.length, limit: paging.limit, offset: paging.offset, termsSupported: { fee: true, subscription: true },
    });
  });
}

// GET /api/nexboard/business-accounts/{accountId}/terms/{termsId} (account_terms_v1): what
// happened to one terms request.
import { answer, nexboardCall, refuse } from "@/lib/server/nexboard";
import { findTerms, runDueTerms, termsData } from "@/lib/server/nexboardTerms";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ accountId: string; termsId: string }> }) {
  return nexboardCall(request, "GET business-accounts/:accountId/terms/:termsId", async () => {
    const { accountId, termsId } = await params;
    if (!(await findTerms(termsId))) return refuse(404, "Nexus knows no terms with that id.");
    await runDueTerms(accountId);
    const row = await findTerms(termsId);
    return row && row.account_id === accountId ? answer("account_terms_v1", termsData(row)) : refuse(404, "Nexus knows no terms with that id.");
  });
}

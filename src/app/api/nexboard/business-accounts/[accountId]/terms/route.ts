// POST /api/nexboard/business-accounts/{accountId}/terms (account_terms_v1): one business's own
// fee and subscription price, approved by a Director. A refused request is a 200 with status
// "refused"; 400 only for a body that is not terms, or a termsId already used for something else.
import { answer, jsonBody, nexboardCall, refuse } from "@/lib/server/nexboard";
import { submitTerms, termsData } from "@/lib/server/nexboardTerms";
import { parseTerms } from "@/lib/nexboard/termsRules";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ accountId: string }> }) {
  return nexboardCall(request, "POST business-accounts/:accountId/terms", async () => {
    const parsed = parseTerms((await params).accountId, await jsonBody(request));
    if ("error" in parsed) return refuse(400, parsed.error);
    const result = await submitTerms(parsed.terms);
    if ("different" in result) {
      return refuse(400, `Terms ${parsed.terms.termsId} were already sent with different details. Use a new termsId.`);
    }
    return answer("account_terms_v1", termsData(result.row));
  });
}

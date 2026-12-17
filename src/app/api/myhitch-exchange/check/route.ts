// Is this business ready to post to the Exchange Hub? The page asks before showing the form.
import type { NextRequest } from "next/server";
import { callExchange } from "@/lib/server/myhitch-exchange";
import { exchangeReply, forExchangeOwner } from "@/lib/server/myhitch-exchange-owner";

export async function GET(request: NextRequest) {
  return forExchangeOwner(request, async ({ siteToken }) => {
    const out = await callExchange("check", { siteToken });
    return exchangeReply(out.body, out.status);
  });
}

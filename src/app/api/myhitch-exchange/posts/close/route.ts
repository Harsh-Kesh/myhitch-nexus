// Closes one of the signed-in business's own Exchange Hub posts. The hub checks it's theirs.
import type { NextRequest } from "next/server";
import { callExchange } from "@/lib/server/myhitch-exchange";
import { exchangeReply, forExchangeOwner, readExchangeJson } from "@/lib/server/myhitch-exchange-owner";

export async function POST(request: NextRequest) {
  return forExchangeOwner(request, async ({ siteToken }) => {
    const form = await readExchangeJson(request);
    if ("refusal" in form) return form.refusal;
    const { postId } = form.data;
    if (typeof postId !== "string" || !postId) return exchangeReply({ error: "Choose a post to close." }, 400);
    const out = await callExchange("posts/close", { siteToken, postId });
    return exchangeReply(out.body, out.status);
  });
}

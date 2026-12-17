// The signed-in business's own Exchange Hub posts: GET lists them, POST makes one.
import type { NextRequest } from "next/server";
import { callExchange } from "@/lib/server/myhitch-exchange";
import { exchangeReply, forExchangeOwner, readExchangeJson } from "@/lib/server/myhitch-exchange-owner";

// The hub checks the video and the post before it answers, which can take a while.
export const maxDuration = 120;

// Only these pass through. The session and the channel always come from the server.
const FIELDS = [
  "kind",
  "title",
  "body",
  "needs",
  "lookingFor",
  "budgetCents",
  "packages",
  "closesOn",
  "city",
  "itemId",
];

export async function GET(request: NextRequest) {
  return forExchangeOwner(request, async ({ siteToken }) => {
    const out = await callExchange("posts/list", { siteToken });
    return exchangeReply(out.body, out.status);
  });
}

export async function POST(request: NextRequest) {
  return forExchangeOwner(request, async ({ siteToken, channelId }) => {
    const form = await readExchangeJson(request);
    if ("refusal" in form) return form.refusal;
    const post: Record<string, unknown> = Object.fromEntries(
      FIELDS.filter((field) => form.data[field] !== undefined).map((field) => [field, form.data[field]]),
    );
    if (post.itemId) post.channelId = channelId;
    const out = await callExchange("posts", { ...post, siteToken }, 100_000);
    return exchangeReply(out.body, out.status);
  });
}

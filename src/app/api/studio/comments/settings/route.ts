// GET / PUT /api/studio/comments/settings — what the signed-in account's channel wants held for
// review (see commentRules.ts, which applies them as comments are posted).
import { NextResponse, type NextRequest } from "next/server";
import { getCommentRules, saveCommentRules, type CommentRules } from "@/lib/server/commentRules";
import { getRequestAccount } from "@/lib/server/rbac";

const MAX_WORDS = 200;
const MAX_WORD_LENGTH = 60;

export async function GET(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!account.channelId) return NextResponse.json({ error: "Channel required." }, { status: 403 });
  return NextResponse.json(await getCommentRules(account.channelId));
}

export async function PUT(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!account.channelId) return NextResponse.json({ error: "Channel required." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body" }, { status: 400 });

  const patch: Partial<CommentRules> = {};
  if (typeof body.holdLinks === "boolean") patch.holdLinks = body.holdLinks;
  if (typeof body.holdNewAccounts === "boolean") patch.holdNewAccounts = body.holdNewAccounts;
  if (Array.isArray(body.blockedWords)) {
    const words = body.blockedWords
      .filter((word): word is string => typeof word === "string")
      .map((word) => word.trim().toLowerCase().slice(0, MAX_WORD_LENGTH))
      .filter(Boolean);
    patch.blockedWords = [...new Set(words)].slice(0, MAX_WORDS);
  }

  await saveCommentRules(account.channelId, patch);
  return NextResponse.json({ success: true });
}

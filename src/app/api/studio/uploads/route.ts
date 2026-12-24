// POST /api/studio/uploads — creates a signed Supabase Storage upload URL for a video
// master file. The browser uploads the file directly to that URL; it never passes
// through our own server. See src/lib/server/storage.ts's header for why Supabase
// Storage (not Mux) and why the size cap.
import { NextResponse, type NextRequest } from "next/server";
import { createUploadUrl } from "@/lib/server/videoPublishing";
import { getRequestAccount } from "@/lib/server/rbac";
import { listRealSubscriptions } from "@/lib/server/subscriptions";
import { isPersonalAccount, PERSONAL_MAX_SECONDS, PERSONAL_TOO_LONG } from "@/lib/accountKind";

interface CreateUploadBody {
  channelId?: string;
  fileName?: string;
  fileSizeBytes?: number;
  kind?: "video" | "audio";
  durationSeconds?: number;
}

export async function POST(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  let body: CreateUploadBody;
  try {
    body = (await request.json()) as CreateUploadBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!body.channelId || !body.fileName || !body.fileSizeBytes) {
    return NextResponse.json({ error: "channelId, fileName and fileSizeBytes are required." }, { status: 400 });
  }

  // Duration validation based on plan/role
  // A personal account (viewer only, accountKind.ts) — not every account holding viewer,
  // since roles are additive and a business can hold viewer too.
  const isEndUser = isPersonalAccount(account.roles);
  let maxDuration = PERSONAL_MAX_SECONDS;

  if (!isEndUser) {
    const subs = await listRealSubscriptions(account.id);
    const hasPaidBusinessPlan = subs.some(s => s.status === "active" && (s.plan === "business" || s.plan === "enterprise"));
    maxDuration = hasPaidBusinessPlan ? Infinity : 1200; // Unlimited for Paid Business, 20 mins for Free Creator
  }

  if (isEndUser && body.durationSeconds !== undefined && body.durationSeconds > maxDuration) {
    return NextResponse.json({ error: PERSONAL_TOO_LONG, code: "personal_too_long" }, { status: 400 });
  }
  if (body.durationSeconds !== undefined && body.durationSeconds > maxDuration) {
    return NextResponse.json(
      { error: `Video duration exceeds the maximum allowed limit of ${Math.round(maxDuration / 60)} minutes for your plan.` },
      { status: 400 }
    );
  }

  try {
    const result = await createUploadUrl(
      account.id,
      body.channelId,
      body.fileName,
      body.fileSizeBytes,
      body.kind === "audio" ? "audio" : "video",
    );
    switch (result.outcome) {
      case "not_channel_member":
        return NextResponse.json({ error: "You aren't a member of that channel." }, { status: 403 });
      case "upload_restricted":
        return NextResponse.json(
          {
            error: `Uploads for this channel are temporarily suspended until ${new Date(result.until).toLocaleDateString()} due to a community guidelines strike.`,
          },
          { status: 403 },
        );
      case "too_large":
        return NextResponse.json(
          { error: `File is too large (max ${Math.round(result.maxBytes / (1024 * 1024))}MB).` },
          { status: 400 },
        );
      case "success":
        return NextResponse.json({
          path: result.path,
          signedUrl: result.signedUrl,
          token: result.token,
          maxBytes: result.maxBytes,
        });
    }
  } catch (err) {
    console.error("POST /api/studio/uploads failed", err);
    return NextResponse.json({ error: "Failed to create an upload URL." }, { status: 500 });
  }
}

// POST /api/account/avatar (multipart, "file"): the account's own picture.
// DELETE /api/account/avatar: back to initials.
import { NextResponse, type NextRequest } from "next/server";
import { query } from "@/lib/server/db";
import { PICTURE_TYPES, pictureProblem } from "@/lib/server/pictures";
import { getRequestAccount } from "@/lib/server/rbac";
import { uploadThumbnail } from "@/lib/server/storage";

export async function POST(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a picture first." }, { status: 400 });
  const problem = pictureProblem(file);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  try {
    const name = `avatar.${PICTURE_TYPES[file.type]}`;
    const url = await uploadThumbnail(`accounts/${account.id}`, name, Buffer.from(await file.arrayBuffer()), file.type);
    await query(`update accounts set avatar_url = $2 where id = $1`, [account.id, url]);
    return NextResponse.json({ url });
  } catch (err) {
    console.error("POST /api/account/avatar failed", err);
    return NextResponse.json({ error: "The picture couldn't be uploaded. Try again." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  await query(`update accounts set avatar_url = null where id = $1`, [account.id]);
  return NextResponse.json({ ok: true });
}

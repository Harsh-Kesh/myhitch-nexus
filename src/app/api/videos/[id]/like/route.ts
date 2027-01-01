// GET  /api/videos/[id]/like/ — whether the signed-in account likes this title.
// POST /api/videos/[id]/like/ — likes it, or unlikes it if already liked. Counted in the
// earnings pool (src/lib/server/earningPool.ts).
import { NextResponse, type NextRequest } from "next/server";
import { getRequestAccount } from "@/lib/server/rbac";
import { isVideoLiked, toggleVideoLike } from "@/lib/server/videoLikes";

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getRequestAccount(request);
  if (!account || !isId(id)) return NextResponse.json({ liked: false });
  try {
    return NextResponse.json({ liked: await isVideoLiked(account.id, id) });
  } catch (err) {
    console.error(`GET /api/videos/${id}/like failed`, err);
    return NextResponse.json({ liked: false });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Sign in to like this video." }, { status: 401 });
  if (!isId(id)) return NextResponse.json({ error: "Video not found." }, { status: 404 });
  try {
    const result = await toggleVideoLike(account.id, id);
    if (!result) return NextResponse.json({ error: "Video not found." }, { status: 404 });
    return NextResponse.json(result);
  } catch (err) {
    console.error(`POST /api/videos/${id}/like failed`, err);
    return NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });
  }
}

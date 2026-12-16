// GET /api/nexboard/ping (ping_v1): the key works and Nexus is up.
import { answer, nexboardCall } from "@/lib/server/nexboard";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET ping", async () => answer("ping_v1", { ok: true }));
}

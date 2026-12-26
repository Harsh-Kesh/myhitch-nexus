// GET /api/nexboard/live (live_streams_v1): streams live now or scheduled.
import { answer, nexboardCall } from "@/lib/server/nexboard";
import { listLiveStreams } from "@/lib/server/nexboardAdmin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return nexboardCall(request, "GET live", async () => {
    const items = await listLiveStreams();
    return answer("live_streams_v1", { items }, { total: items.length });
  });
}

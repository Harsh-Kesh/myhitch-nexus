// POST /api/nexboard/live/{id}/intervention (live_intervention_v1): end a stream, switch its
// chat off, age-restrict it, or warn its channel. The same actions as the admin Live page.
import { answer, jsonBody, nexboardCall, refuse } from "@/lib/server/nexboard";
import { interveneLive } from "@/lib/server/nexboardAdmin";
import { parseLiveAction } from "@/lib/nexboard/adminRules";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return nexboardCall(request, "POST live/:id/intervention", async () => {
    const parsed = parseLiveAction(await jsonBody(request));
    if ("error" in parsed) return refuse(400, parsed.error);
    const r = await interveneLive(decodeURIComponent((await params).id), parsed.action, parsed.reason);
    if (r.status === "not_found") return refuse(404, "Nexus knows no such stream.");
    return answer("live_intervention_v1", r);
  });
}

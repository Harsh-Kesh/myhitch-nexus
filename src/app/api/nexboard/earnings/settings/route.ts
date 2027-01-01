// GET  /api/nexboard/earnings/settings (earning_pool_settings_v1): the earnings pool's ratio,
//      weights and content-type multipliers, as they are now.
// POST /api/nexboard/earnings/settings: replaces them. Used for every month worked out from
//      then on; a month already worked out keeps the settings it was worked out with.
import { answer, jsonBody, nexboardCall, refuse } from "@/lib/server/nexboard";
import { readPoolSettings, savePoolSettings } from "@/lib/server/earningPool";
import { parsePoolSettings, type PoolSettings } from "@/lib/earningPool";

export const dynamic = "force-dynamic";

const settingsData = ({ settings, updatedAt }: { settings: PoolSettings; updatedAt: string | null }) => ({
  ratio: settings.ratio,
  weightsBp: settings.weights,
  multipliers: settings.multipliers,
  currency: "AUD",
  updatedAt,
});

export async function GET(request: Request) {
  return nexboardCall(request, "GET earnings/settings", async () =>
    answer("earning_pool_settings_v1", settingsData(await readPoolSettings())),
  );
}

export async function POST(request: Request) {
  return nexboardCall(request, "POST earnings/settings", async () => {
    const parsed = parsePoolSettings(await jsonBody(request));
    if ("error" in parsed) return refuse(400, parsed.error);
    return answer("earning_pool_settings_v1", settingsData(await savePoolSettings(parsed.settings)));
  });
}

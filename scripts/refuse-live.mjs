// Import this first in any script or test that writes data. It stops the run if the settings
// point at the live site's database, storage or address. Development, pre-production and a
// local database are all fine.
//
// Live database changes are the one exception, and have to be asked for by name:
//   node --env-file=<live settings> scripts/apply-migrations.mjs --live

const LIVE_PROJECT = "kdojrmscgtkfxuyaxnwv";
const LIVE_HOSTS = ["myhitchnexus.com.au", "www.myhitchnexus.com.au"];

/** The names of the settings that point at live. Never includes their values. */
export function liveSettings(env = process.env) {
  const found = ["DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"].filter((name) =>
    env[name]?.includes(LIVE_PROJECT),
  );
  for (const name of ["PLAYWRIGHT_BASE_URL", "BASE_URL"]) {
    if (!env[name]) continue;
    const host = URL.canParse(env[name]) ? new URL(env[name]).hostname : "";
    if (LIVE_HOSTS.includes(host)) found.push(name);
  }
  return found;
}

const live = liveSettings();
const allowed = process.argv.includes("--live") && process.argv[1]?.endsWith("apply-migrations.mjs");
if (live.length > 0 && !allowed) {
  throw new Error(
    `Stopped: ${live.join(" and ")} point${live.length === 1 ? "s" : ""} at the live site. ` +
      "Use the development or pre-production settings instead.",
  );
}

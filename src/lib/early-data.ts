// A page's first questions, asked by a few lines in its HTML instead of waiting for its scripts
// to arrive and start. The answer is usually back by the time anything needs it.

/** Who is signed in, with their settings and profiles. Every page needs it. */
export const EARLY_ME = "/api/auth/me/?full=1";
/** The home page's lists, for the family profile chosen in this tab. */
export const EARLY_HOME = "/api/home/";

type EarlyWindow = Window & { __nxEarly?: Record<string, Promise<Response> | undefined> };

// An answer nothing has used by now belongs to a moment that has passed.
const EARLY_FOR_MS = 15_000;

/** Signing in or out changes every answer. A sign-in page asks early but never reads it, so
 * without this the next page would be told nobody is signed in. */
export function forgetEarlyData(): void {
  if (typeof window !== "undefined") delete (window as EarlyWindow).__nxEarly;
}

/** The answer already on its way, once; after that, an ordinary request. */
export function earlyFetch(url: string): Promise<Response> {
  const early = typeof window === "undefined" ? undefined : (window as EarlyWindow).__nxEarly;
  const asked = early?.[url];
  if (!asked) return fetch(url);
  delete early[url];
  if (performance.now() > EARLY_FOR_MS) return fetch(url);
  // Asked too early for the connection, perhaps: ask again before giving up.
  return asked.catch(() => fetch(url));
}

// Runs before anything else on the page, in any browser, so it is written plainly.
// "nx-active-profile" is ACTIVE_PROFILE_STORAGE_KEY in mock-api/store.ts.
const script = (body: string) =>
  `try{(function(){var e=window.__nxEarly=window.__nxEarly||{},p=sessionStorage.getItem("nx-active-profile")||"";` +
  `p=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p)?"?profileId="+encodeURIComponent(p):"";` +
  `function ask(u){e[u]=fetch(u);e[u].catch(function(){})}${body}})()}catch(x){}`;

/** Addresses go into a script, so only a plain id may be put in one. */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const ASK_WHO = script(`ask("${EARLY_ME}")`);
export const ASK_HOME = script(`ask("${EARLY_HOME}"+p)`);
export const askVideo = (id: string) =>
  UUID.test(id) ? script(`ask("/api/videos/${id}/");ask("/api/videos/${id}/entitlement/"+p)`) : null;
export const askChannel = (id: string) => (UUID.test(id) ? script(`ask("/api/channels/${id}/")`) : null);

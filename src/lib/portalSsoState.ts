// Browser-side state for the MYHitch Business Portal SSO round trip
// (/auth/login/ -> portal /api/sso/nexus -> /auth/callback/). Same design as MYHitch Impact's
// lib/portal-sso-state.js:
//  1. `state` (login-CSRF) and the PKCE verifier are kept in sessionStorage AND a first-party
//     cookie (per browser, not per tab), one slot per attempt, so a round trip that ends in
//     another tab (email verification link, restored tab) still matches.
//  2. Single use: reading it deletes it. A ticket whose state this browser did not start is
//     never redeemed.
//  3. When the callback can't complete, restart the login ONCE (the portal session is usually
//     still alive, so it comes straight back with a fresh ticket). A guard cookie caps this at
//     one automatic restart per 90 seconds, so it can never loop.
//
// Client-only: uses document / sessionStorage / WebCrypto.

const STATE_RE = /^[A-Za-z0-9_-]{16,128}$/;
const STATE_TTL_SECONDS = 600;
const COOKIE_PREFIX = "psso_";
const STORE_PREFIX = "psso:";
const RETRY_COOKIE = "psso_retry";
const RETRY_WINDOW_SECONDS = 90;

export interface PortalExtras {
  /** Same-origin path to land on after sign-in. */
  next?: string;
}

// First 12 chars of a 256-bit random state: enough to key the slot, harmless in a cookie name.
const slot = (state: string) => state.slice(0, 12);

function writeCookie(name: string, value: string, maxAge: number) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${value}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
}

function readCookie(name: string): string | null {
  const prefix = `${name}=`;
  for (const part of document.cookie.split("; ")) {
    if (part.startsWith(prefix)) return part.slice(prefix.length);
  }
  return null;
}

function deleteCookie(name: string) {
  document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`;
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** 43-char base64url CSPRNG value; matches the portal's ^[A-Za-z0-9_-]{16,128}$ state check. */
export function newState(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** PKCE S256 challenge: base64url(SHA-256(verifier)), 43 chars. Null without WebCrypto `subtle`
 * (a non-secure origin) — the attempt then goes unbound. */
export async function challengeFor(verifier: string): Promise<string | null> {
  try {
    if (!globalThis.crypto?.subtle) return null;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    return base64url(new Uint8Array(digest));
  } catch {
    return null;
  }
}

/** Starts an attempt: mints a state and a PKCE verifier and remembers both (plus `extras`).
 * Only the verifier's challenge leaves this browser. Null if the browser won't store it. */
export async function beginPortalState(extras: PortalExtras = {}): Promise<{ state: string; challenge: string | null } | null> {
  const state = newState();
  const verifier = newState(); // same shape: 43 chars of base64url from 256 random bits
  const challenge = await challengeFor(verifier);
  const value = encodeURIComponent(JSON.stringify({ s: state, x: extras, v: challenge ? verifier : null }));
  let stored = false;
  try {
    writeCookie(COOKIE_PREFIX + slot(state), value, STATE_TTL_SECONDS);
    stored = readCookie(COOKIE_PREFIX + slot(state)) === value;
  } catch {}
  try {
    sessionStorage.setItem(STORE_PREFIX + slot(state), value);
    stored = true;
  } catch {}
  return stored ? { state, challenge } : null;
}

/** Consumes the stored attempt for the `state` the portal echoed back. Single use.
 * ok only if THIS browser started that exact attempt. `verifier` is "" when it went unbound. */
export function takePortalState(state: string | null): { ok: boolean; extras: PortalExtras; verifier: string } {
  const none = { ok: false, extras: {}, verifier: "" };
  if (typeof state !== "string" || !STATE_RE.test(state)) return none;

  const cookieName = COOKIE_PREFIX + slot(state);
  const storeName = STORE_PREFIX + slot(state);
  const candidates: string[] = [];
  try {
    const c = readCookie(cookieName);
    if (c) candidates.push(c);
  } catch {}
  try {
    const s = sessionStorage.getItem(storeName);
    if (s) candidates.push(s);
  } catch {}
  try {
    deleteCookie(cookieName);
  } catch {}
  try {
    sessionStorage.removeItem(storeName);
  } catch {}

  for (const raw of candidates) {
    try {
      const parsed = JSON.parse(decodeURIComponent(raw)) as { s?: string; x?: unknown; v?: unknown };
      if (parsed && parsed.s === state) {
        return {
          ok: true,
          extras: parsed.x && typeof parsed.x === "object" ? (parsed.x as PortalExtras) : {},
          verifier: typeof parsed.v === "string" ? parsed.v : "",
        };
      }
    } catch {}
  }
  return none;
}

/** Restarts the login once. True if it navigated (caller should stop); false if a restart
 * already happened in the last 90 s — show the error instead of looping. */
export function restartOnce(loginPath: string): boolean {
  try {
    if (readCookie(RETRY_COOKIE)) return false;
    writeCookie(RETRY_COOKIE, "1", RETRY_WINDOW_SECONDS);
  } catch {
    return false;
  }
  window.location.replace(new URL(loginPath, window.location.origin).toString());
  return true;
}

/** Call after a successful sign-in so a later failure may restart again. */
export function clearRestartGuard() {
  try {
    deleteCookie(RETRY_COOKIE);
  } catch {}
}

/** A same-origin path only (no scheme, no //host, no backslash tricks), never an auth page. */
export function safeNextPath(candidate: string | null | undefined): string | null {
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) return null;
  if (candidate.startsWith("/auth/")) return null;
  return candidate.slice(0, 500);
}

/** Where "Sign out" sends the browser after Nexus's own sign-out: the portal's Nexus logout
 * leg, which ends the MYHitch session and returns to Nexus's home page. Null if unconfigured. */
export function portalLogoutUrl(): string | null {
  const portal = process.env.NEXT_PUBLIC_PORTAL_URL; // literal reference so Next.js inlines it
  if (!portal) return null;
  try {
    return new URL("/api/sso/nexus/logout", portal).toString();
  } catch {
    return null;
  }
}

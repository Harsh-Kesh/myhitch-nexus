// Server-only. What every /api/nexboard/* route shares (MYHitch platform data API
// standard; fields in NEXBOARD_DATA_CONTRACT.md): the x-api-key check against
// NEXBOARD_API_KEY (constant time, 401 wrong key, 501 not set), the success envelope
// {contract, platform, asOf, data, meta}, cache-control: no-store, and one log line per
// call (endpoint, outcome, status, time, client address; never a body or the key).
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { clientIpFromHeaders } from "./requestMeta";

const NO_STORE = { "cache-control": "no-store" };

/** `extra` adds top-level fields, such as `range` for an endpoint that takes dates. */
export const answer = (contract: string, data: unknown, meta: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ contract, platform: "nexus", asOf: new Date().toISOString(), ...extra, data, meta }, { headers: NO_STORE });

export const refuse = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** Whether `provided` is `expected`, in constant time whatever their lengths (hashed first,
 * the same way hubAuth.ts compares the hub's key). */
export function keyMatches(provided: string | null, expected: string | undefined): boolean {
  if (!expected || !provided) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Checks the key, runs the handler and logs the call. A handler that throws answers 500,
 * never half an answer. */
export async function nexboardCall(
  request: Request,
  endpoint: string,
  handler: () => Promise<Response>,
  key: { env: string; value: string | undefined } = { env: "NEXBOARD_API_KEY", value: process.env.NEXBOARD_API_KEY },
): Promise<Response> {
  const started = Date.now();
  let response: Response;
  let outcome: "ok" | "refused" | "error";
  if (!key.value) {
    response = refuse(501, `The NexBoard connection is not switched on here (${key.env} is not set).`);
    outcome = "refused";
  } else if (!keyMatches(request.headers.get("x-api-key"), key.value)) {
    response = refuse(401, "Unauthorized");
    outcome = "refused";
  } else {
    try {
      response = await handler();
      outcome = response.status < 400 ? "ok" : response.status < 500 ? "refused" : "error";
    } catch (err) {
      console.error(`[nexboard] ${endpoint} failed:`, err);
      response = refuse(500, "Nexus could not answer just now. Please try again shortly.");
      outcome = "error";
    }
  }
  console.info(
    `[nexboard] ${endpoint} ${outcome} ${response.status} ${Date.now() - started}ms ip=${clientIpFromHeaders(request.headers)}`,
  );
  return response;
}

/** The JSON body of a POST, or null when it isn't a JSON object. */
export async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

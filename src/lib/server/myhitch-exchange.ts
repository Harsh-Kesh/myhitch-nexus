// Server-only. Signed calls to MYHitch's Exchange Hub, the central board where businesses
// find sponsors and partners. MYHitch keeps the posts; Nexus stores nothing. Not related
// to the Studio's own sponsorship drafts (sponsorship.ts).
import "server-only";
import { createHash, createHmac, randomUUID } from "node:crypto";

const SITE = "nexus";
// Our own mistakes (secret, clock, address, request): logged here, never shown to the business.
const OURS = ["bad_signature", "expired", "replayed", "server_only", "too_large"];
const DOWN = {
  status: 502,
  body: { error: "The Exchange Hub isn't answering. Try again in a minute.", code: "hub_down" },
};

export interface ExchangeAnswer {
  status: number;
  body: unknown;
}

export function signExchange(secret: string, t: string, nonce: string, path: string, body: string): string {
  const bodyHash = createHash("sha256").update(body, "utf8").digest("hex");
  return createHmac("sha256", secret).update([SITE, t, nonce, "POST", path, bodyHash].join("\n")).digest("hex");
}

/** One call to the Exchange Hub. Always answers { status, body }, ready to send to our own page. */
export async function callExchange(call: string, data: object, timeoutMs = 30_000): Promise<ExchangeAnswer> {
  const base = (process.env.MYHITCH_HUB_URL ?? "").trim().replace(/\/+$/, "");
  const secret = process.env.MYHITCH_EXCHANGE_SECRET ?? "";
  if (!base || secret.length < 32) {
    return { status: 503, body: { error: "The Exchange Hub isn't open here yet.", code: "not_live" } };
  }

  const path = `/v1/exchange/private/${SITE}/${call}`;
  const body = JSON.stringify(data); // the exact text that is signed AND sent
  const t = String(Math.floor(Date.now() / 1000));
  const nonce = randomUUID();
  try {
    const res = await fetch(base + path, {
      method: "POST",
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "Content-Type": "application/json",
        "X-MYHitch-Timestamp": t,
        "X-MYHitch-Nonce": nonce,
        "X-MYHitch-Signature": signExchange(secret, t, nonce, path, body),
      },
    });
    const out = (await res.json().catch(() => null)) as {
      error?: string;
      code?: string;
      url?: string;
      siteLoginRequired?: boolean;
    } | null;
    if (res.ok && out) return { status: res.status, body: out };

    const code = out?.code ?? null;
    const ourMistake =
      !out?.error ||
      (code !== null && OURS.includes(code)) ||
      // Without a code, these mean a malformed body or a wrong address.
      (code === null && (res.status === 400 || res.status === 404)) ||
      (res.status >= 500 && code !== "not_live" && code !== "site_unavailable");
    if (ourMistake) {
      console.error("[exchange]", call, res.status, code); // never log the body, the token or the headers
      return DOWN;
    }
    if (code === "not_live") {
      return { status: 503, body: { error: "The Exchange Hub isn't open here yet.", code } };
    }
    // 401 here means "sign in again", but our own page would read a 401 as "signed out", so send 409.
    return {
      status: res.status === 401 ? 409 : res.status,
      body: { error: out?.error, code: out?.siteLoginRequired ? "sign_in" : code, url: out?.url ?? null },
    };
  } catch {
    return DOWN;
  }
}

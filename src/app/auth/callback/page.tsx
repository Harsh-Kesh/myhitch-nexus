"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NexusMark } from "@/components/layout/logo";
import { clearRestartGuard, restartOnce, safeNextPath, takePortalState } from "@/lib/portalSsoState";

/**
 * Where the MYHitch Business portal sends the browser back (the portal's fixed
 * NEXUS_SSO_CALLBACK_URL, https://<nexus>/auth/callback/?ticket=…&state=…).
 *
 * 1. Run once. 2. Single-read the stored state for the echoed `state`. 3. Drop the ticket from
 * the address bar. 4. Login-CSRF defence: never redeem a ticket this browser didn't ask for
 * (restart once instead). 5. Redeem server-side with the PKCE verifier. 6. Full navigation so
 * the whole app re-reads the new session cookie.
 */
export default function PortalCallbackPage() {
  const ran = useRef(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    const params = new URLSearchParams(window.location.search);
    const ticket = params.get("ticket");
    const state = params.get("state");
    const taken = takePortalState(state);
    history.replaceState(null, "", "/auth/callback/");

    if (!ticket || !state || !taken.ok) {
      if (restartOnce("/auth/login/")) return;
      setError("This sign-in didn't start here. Please start again.");
      return;
    }

    fetch("/api/auth/portal-consume/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, verifier: taken.verifier }),
    })
      .then(async (res) => ({
        ok: res.ok,
        status: res.status,
        data: (await res.json().catch(() => ({}))) as { error?: string; mustChangePassword?: boolean },
      }))
      .then(({ ok, status, data }) => {
        if (ok) {
          clearRestartGuard();
          const destination = data.mustChangePassword ? "/auth/set-password/" : safeNextPath(taken.extras.next) ?? "/";
          window.location.replace(destination);
          return;
        }
        // 401 = ticket expired or already used. Safe to retry once with a fresh ticket.
        if (status === 401 && restartOnce("/auth/login/")) return;
        setError(data.error || "Sign-in failed. Please try again.");
      })
      .catch(() => setError("Could not reach the server. Please try again."));
  }, []);

  return (
    <div>
      <div className="mb-6">
        <Link href="/" className="inline-block" aria-label="MYHitch Nexus Home">
          <NexusMark className="h-10 w-auto" />
        </Link>
      </div>
      {error ? (
        <>
          <h1 className="font-display text-2xl font-semibold text-fg">Couldn&apos;t sign you in</h1>
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
          <p className="mt-6 text-sm">
            <Link href="/auth/login/" className="font-medium text-accent hover:underline">
              Try again
            </Link>
          </p>
        </>
      ) : (
        <p className="text-sm text-fg-muted">Signing you in…</p>
      )}
    </div>
  );
}

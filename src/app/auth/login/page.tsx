"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NexusMark } from "@/components/layout/logo";
import { beginPortalState, safeNextPath } from "@/lib/portalSsoState";
import PasswordLoginPage from "./password/page";

const PORTAL = process.env.NEXT_PUBLIC_PORTAL_URL; // literal reference so Next.js inlines it

/**
 * "Sign in with MYHitch Business" launcher. Every MYHitch site signs in through the one
 * MYHitch Business portal: mint a login-CSRF `state` and a PKCE verifier (kept in this
 * browser), then send the browser to the portal's /api/sso/nexus with the state and the
 * verifier's S256 challenge. The portal sends it back to /auth/callback/ with a one-time
 * ticket. Forwards no other query parameter to the portal except mode=signup.
 *
 * The old email/password form lives on at /auth/login/password/ for existing Nexus-only
 * accounts. A site with no portal address set shows that form here instead.
 */
export default function LoginPage() {
  return PORTAL ? <PortalLauncher portal={PORTAL} /> : <PasswordLoginPage />;
}

function PortalLauncher({ portal }: { portal: string }) {
  const started = useRef(false); // React Strict Mode runs effects twice in dev
  const [error, setError] = useState("");

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    // Remember where the person was heading (e.g. /auth/login/?callbackUrl=/live/123/).
    const next = safeNextPath(params.get("callbackUrl") ?? params.get("next"));

    void beginPortalState(next ? { next } : {}).then((begun) => {
      if (!begun) {
        setError("Your browser blocked secure sign-in storage. Enable site data and try again.");
        return;
      }
      const target = new URL("/api/sso/nexus", portal);
      target.searchParams.set("state", begun.state);
      if (begun.challenge) target.searchParams.set("code_challenge", begun.challenge);
      if (params.get("mode") === "signup") target.searchParams.set("mode", "signup");
      window.location.replace(target.toString());
    });
  }, [portal]);

  return (
    <div>
      <div className="mb-6">
        <Link href="/" className="inline-block" aria-label="MYHitch Nexus Home">
          <NexusMark className="h-16 w-auto" />
        </Link>
      </div>
      <h1 className="font-display text-3xl font-bold text-fg sm:text-4xl">Sign in with MYHitch Business</h1>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : (
        <p className="mt-3 text-sm text-fg-muted">Redirecting to MYHitch sign-in…</p>
      )}
      <p className="mt-6 text-sm text-fg-muted">
        <Link href="/auth/login/password/" className="font-medium text-accent hover:underline">
          Sign in with a Nexus email and password instead
        </Link>
      </p>
    </div>
  );
}

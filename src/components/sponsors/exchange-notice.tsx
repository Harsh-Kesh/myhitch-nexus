"use client";

import { IconExternalLink } from "@tabler/icons-react";
import * as React from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ExchangeError } from "./exchange";

const SIGN_IN_AGAIN = "/auth/login/?next=/business/sponsors/";

/** A link out to MYHitch, always in its own tab. */
export function MyHitchLink({
  href,
  children,
  variant = "secondary",
}: {
  href: string;
  children: React.ReactNode;
  variant?: "secondary" | "ghost";
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant, size: "sm" })}
    >
      {children}
      <IconExternalLink aria-hidden />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

/** What went wrong, with the one step that fixes it when there is one. */
export function ExchangeProblem({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const problem = error instanceof ExchangeError ? error : null;
  const signIn = problem?.code === "sign_in" || problem?.status === 401;
  const canRetry =
    onRetry && problem?.code !== "not_live" && (!problem || problem.status === 0 || problem.status >= 500);

  return (
    <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3">
      <p className="text-sm leading-relaxed text-fg">
        {problem?.message ?? "Something went wrong. Try again in a minute."}
      </p>
      {signIn || problem?.url || canRetry ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {signIn ? (
            <Button href={SIGN_IN_AGAIN} size="sm" variant="primary">
              Sign in again
            </Button>
          ) : null}
          {problem?.url ? <MyHitchLink href={problem.url}>Open MYHitch</MyHitchLink> : null}
          {canRetry ? (
            <Button size="sm" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

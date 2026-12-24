"use client";

import { IconArrowLeft, IconMail } from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { NexusMark } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState<string>();
  const [sending, setSending] = React.useState(false);
  const [sentTo, setSentTo] = React.useState<string>();

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(undefined);
    setSending(true);
    try {
      const res = await fetch("/api/auth/forgot-password/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.ok) setSentTo(email.trim());
      else setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Something went wrong. Try again.");
    } catch {
      setError("You seem to be offline. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <div className="mb-6">
        <Link href="/" className="inline-block" aria-label="MYHitch Nexus Home">
          <NexusMark className="h-16 w-auto" />
        </Link>
      </div>
      <Link
        href="/auth/login/password/"
        className="group mb-5 inline-flex items-center gap-2 text-sm font-medium text-fg-muted transition-colors hover:text-fg"
      >
        <IconArrowLeft className="size-4 transition-transform group-hover:-translate-x-1" />
        <span>Back to sign in</span>
      </Link>

      {sentTo ? (
        <div role="status">
          <h1 className="font-display text-3xl font-bold text-fg sm:text-4xl">Check your email</h1>
          <p className="mt-3 text-sm text-fg-muted">
            If {sentTo} has a Nexus account, we&apos;ve sent it a link. The link works once, for one hour. If it
            doesn&apos;t arrive in a few minutes, look in your spam folder.
          </p>
          <Button variant="secondary" block className="mt-6" onClick={() => setSentTo(undefined)}>
            Use a different email
          </Button>
        </div>
      ) : (
        <>
          <h1 className="font-display text-3xl font-bold text-fg sm:text-4xl">Forgot your password?</h1>
          <p className="mt-1.5 text-sm text-fg-muted">Enter your email address and we&apos;ll send you a link to choose a new one.</p>
          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            <Field label="Email address" htmlFor="email" error={error} required>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                leading={<IconMail />}
                invalid={Boolean(error)}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Button type="submit" variant="primary" block loading={sending}>
              Send reset link
            </Button>
          </form>
        </>
      )}
    </div>
  );
}

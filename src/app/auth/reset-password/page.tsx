"use client";

import { IconShieldLock } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { NexusMark } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { Field, PasswordInput } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [token, setToken] = React.useState<string | null>(null); // null until the address is read
  const [password, setPassword] = React.useState("");
  const [again, setAgain] = React.useState("");
  const [errors, setErrors] = React.useState<{ password?: string; again?: string; link?: string }>({});
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    const code = window.location.hash.slice(1);
    if (code) {
      setToken(code);
      // Take the code out of the address bar and the browser's history.
      window.history.replaceState(window.history.state, "", window.location.pathname);
    } else {
      setToken((current) => current ?? "");
    }
  }, []);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) return setErrors({ password: "Passwords are at least 8 characters" });
    if (password !== again) return setErrors({ again: "Passwords don't match" });
    setErrors({});
    setSaving(true);
    try {
      const res = await fetch("/api/auth/reset-password/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      if (res.ok) {
        toast({ title: "Password changed", description: "Sign in with your new password." });
        router.replace("/auth/login/password/");
        return;
      }
      const message = ((await res.json().catch(() => ({}))) as { error?: string }).error;
      setErrors({ link: message ?? "Something went wrong. Try again." });
    } catch {
      setErrors({ link: "You seem to be offline. Check your connection and try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="mb-6">
        <Link href="/" className="inline-block" aria-label="MYHitch Nexus Home">
          <NexusMark className="h-16 w-auto" />
        </Link>
      </div>
      <h1 className="font-display text-3xl font-bold text-fg sm:text-4xl">Choose a new password</h1>
      {token === "" ? (
        <>
          <p className="mt-3 text-sm text-fg-muted">Open the link in your reset email to choose a new password.</p>
          <Button variant="primary" block href="/auth/forgot-password/" className="mt-6">
            Get a reset link
          </Button>
        </>
      ) : (
        <>
          <p className="mt-1.5 text-sm text-fg-muted">You&apos;ll be signed out on every device.</p>
          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            {errors.link && (
              <p role="alert" className="text-sm text-danger">
                {errors.link}{" "}
                <Link href="/auth/forgot-password/" className="font-medium underline">
                  Get a new link
                </Link>
              </p>
            )}
            <Field label="New password" htmlFor="newPassword" error={errors.password} required>
              <PasswordInput
                id="newPassword"
                autoComplete="new-password"
                leading={<IconShieldLock />}
                invalid={Boolean(errors.password)}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
            <Field label="Confirm new password" htmlFor="confirmPassword" error={errors.again} required>
              <PasswordInput
                id="confirmPassword"
                autoComplete="new-password"
                leading={<IconShieldLock />}
                invalid={Boolean(errors.again)}
                value={again}
                onChange={(event) => setAgain(event.target.value)}
              />
            </Field>
            <Button type="submit" variant="primary" block loading={saving} disabled={!token}>
              Change password
            </Button>
          </form>
        </>
      )}
    </div>
  );
}

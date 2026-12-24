// Server-only. Sends email through Resend's REST API (https://resend.com/docs/api-reference/emails/send-email),
// the same way the MYHitch Business Portal does: one authenticated POST, no SDK.
//
// RESEND_API_URL points the sender at a local inbox in tests (e2e/password-reset.spec.ts).
//
// Email never decides whether the work itself succeeded, so this never throws: it logs and
// returns false. With no RESEND_API_KEY nothing is sent. MAIL_FROM must be on a domain that is
// verified in Resend. Never log the recipient, the message or the key.
import "server-only";
import { SITE_URL } from "@/lib/utils";

const DEFAULT_FROM = "MYHitch Nexus <no-reply@myhitchnexus.com.au>";
// Reserved names that can never receive mail. Sending to them only produces bounces.
const UNREACHABLE = /@(?:.+\.)?(?:test|example|invalid|localhost|example\.(?:com|net|org))$/i;

export interface EmailMessage {
  subject: string;
  text: string;
  html: string;
}

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export async function sendEmail(to: string, message: EmailMessage): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key || UNREACHABLE.test(to.trim())) return false;
  try {
    const response = await fetch(process.env.RESEND_API_URL || "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM || DEFAULT_FROM, to: [to.trim()], ...message }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return true;
    // Resend's own reason, e.g. "domain is not verified".
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    console.error("[email] Resend did not accept a message", { status: response.status, detail });
  } catch (err) {
    console.error("[email] send failed", { reason: err instanceof Error ? err.name : "unknown" });
  }
  return false;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** One plain layout for every Nexus email: heading, paragraphs, an optional button. `path` is on this site. */
export function nexusEmail(input: {
  subject: string;
  paragraphs: string[];
  action?: { label: string; path: string };
}): EmailMessage {
  const url = input.action ? new URL(input.action.path, SITE_URL).toString() : null;
  const text = [...input.paragraphs, ...(url ? [`${input.action!.label}: ${url}`] : []), "MYHitch Nexus"].join("\n\n");
  const body = input.paragraphs
    .map((p) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#334155">${escapeHtml(p)}</p>`)
    .join("");
  const button = url
    ? `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1159c1;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none">${escapeHtml(input.action!.label)}</a></p>`
    : "";
  const html = `<!doctype html><html lang="en-AU"><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif"><div style="max-width:520px;margin:0 auto;padding:32px;border-radius:12px;background:#ffffff"><h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0f172a">${escapeHtml(input.subject)}</h1>${body}${button}<p style="margin:24px 0 0;font-size:13px;color:#64748b">MYHitch Nexus</p></div></body></html>`;
  return { subject: input.subject, text, html };
}

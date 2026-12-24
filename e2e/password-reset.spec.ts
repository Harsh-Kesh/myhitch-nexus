import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { deleteTestAccount } from "./helpers";

/**
 * "Forgot password?" from the sign-in page to signing in with the new password, against a stand-in
 * for Resend. Runs only when the site under test sends its email to that stand-in, e.g.
 * RESEND_API_KEY=test RESEND_API_URL=http://127.0.0.1:3399/emails for both the site and this run.
 */
const INBOX = process.env.RESEND_API_URL ?? "";
const local = /^http:\/\/127\.0\.0\.1:\d+/.test(INBOX);

interface Mail {
  to: string[];
  subject: string;
  text: string;
  html: string;
}

test.describe.configure({ mode: "serial" });

test.describe("Password reset", () => {
  test.skip(!local, "The site isn't sending its email to a local inbox.");

  const mails: Mail[] = [];
  let inbox: Server;
  const mailFor = async (email: string, subject: RegExp) => {
    await expect.poll(() => mails.filter((m) => m.to[0] === email && subject.test(m.subject)).length).toBeGreaterThan(0);
    return mails.filter((m) => m.to[0] === email && subject.test(m.subject)).at(-1)!;
  };

  test.beforeAll(async () => {
    inbox = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        mails.push(JSON.parse(body) as Mail);
        res.writeHead(200, { "Content-Type": "application/json" }).end('{"id":"local"}');
      });
    });
    await new Promise<void>((done) => inbox.listen(Number(new URL(INBOX).port), "127.0.0.1", done));
  });
  test.afterAll(async () => {
    await new Promise((done) => inbox.close(done));
  });

  test("a new password can be chosen from the emailed link, once", async ({ page, request, playwright, baseURL }) => {
    const email = `pw-reset-${Date.now()}@inbox.local`;
    const login = (password: string) => request.post("/api/auth/login/", { data: { email, password } });
    try {
      const signedInElsewhere = await playwright.request.newContext({ baseURL });
      const registered = await signedInElsewhere.post("/api/auth/register/", {
        data: { name: "Reset Fixture", email, password: "old-password-1", role: "viewer", acceptedTerms: true },
      });
      expect(registered.ok()).toBe(true);
      await mailFor(email, /Welcome/);

      await page.goto("/auth/login/password/");
      await page.getByRole("link", { name: "Forgot password?" }).click();
      await page.getByLabel(/Email address/).fill(email);
      await page.getByRole("button", { name: "Send reset link" }).click();
      await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

      const link = (await mailFor(email, /Reset your/)).text.match(/https?:\/\/\S+/)![0];
      const path = new URL(link).pathname + new URL(link).hash;
      expect(path).toMatch(/^\/auth\/reset-password\/#[A-Za-z0-9_-]{43}$/);

      await page.goto(path);
      await expect(page).toHaveURL(/\/auth\/reset-password\/$/); // the code leaves the address bar
      await page.getByLabel(/^New password/).fill("new-password-2");
      await page.getByLabel(/^Confirm new password/).fill("new-password-3");
      await page.getByRole("button", { name: "Change password" }).click();
      await expect(page.getByText("Passwords don't match")).toBeVisible();
      await page.getByLabel(/^Confirm new password/).fill("new-password-2");
      await page.getByRole("button", { name: "Change password" }).click();
      await page.waitForURL(/\/auth\/login\/password\//);
      await mailFor(email, /was changed/);

      expect((await login("old-password-1")).status()).toBe(401);
      expect((await login("new-password-2")).ok()).toBe(true);
      // The device that was signed in with the old password is signed out.
      expect(((await (await signedInElsewhere.get("/api/auth/me/")).json()) as { account: unknown }).account).toBeNull();
      await signedInElsewhere.dispose();

      const again = await request.post("/api/auth/reset-password/", {
        data: { token: new URL(link).hash.slice(1), newPassword: "third-password-4" },
      });
      expect(again.status()).toBe(400);
      expect((await login("third-password-4")).status()).toBe(401);
    } finally {
      await deleteTestAccount(email);
    }
  });

  test("an unknown address gets the same answer and no email", async ({ request }) => {
    const email = `pw-nobody-${Date.now()}@inbox.local`;
    const res = await request.post("/api/auth/forgot-password/", { data: { email } });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    await new Promise((done) => setTimeout(done, 1500));
    expect(mails.some((m) => m.to[0] === email)).toBe(false);
  });

  test("a made-up link is refused", async ({ page }) => {
    await page.goto(`/auth/reset-password/#${"a".repeat(43)}`);
    await page.getByLabel(/^New password/).fill("new-password-2");
    await page.getByLabel(/^Confirm new password/).fill("new-password-2");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText(/expired or was already used/)).toBeVisible();
  });
});

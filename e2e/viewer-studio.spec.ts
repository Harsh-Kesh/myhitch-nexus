import { expect, request, test } from "@playwright/test";
import { deleteTestAccount } from "./helpers";

/**
 * A viewer gets a channel for short clips, so the header shows them Upload. The Studio used to
 * send every viewer straight back to the home page, so Upload looked like a dead button, and so
 * did every Studio page they tried. MYHitch Business sign-in opens a viewer account, so this was
 * the first thing a Business user saw.
 */

const STUDIO_PAGES = [
  "/studio/dashboard/",
  "/studio/content/",
  "/studio/upload/",
  "/studio/live/",
  "/studio/playlists/",
  "/studio/comments/",
  "/studio/community/",
  "/studio/magazine/",
  "/studio/sponsorship/",
  "/studio/channel-settings/",
];

test("a viewer's Upload button opens the Studio, and every Studio page opens", async ({ page }, info) => {
  test.setTimeout(120_000);
  const email = `viewer-studio-${info.project.name}-${Date.now()}@nexus.test`;
  try {
    const made = await page.request.post("/api/auth/register/", {
      data: { name: "Viewer Studio", email, password: "ViewerStudio123!", role: "viewer", country: "AU", acceptedTerms: true },
    });
    expect(made.ok(), await made.text()).toBe(true);

    await page.goto("/");
    if (info.project.name === "mobile") {
      await page.goto("/studio/upload/");
    } else {
      await page.locator('header a[href^="/studio/upload"]').first().click();
    }
    await page.waitForURL("**/studio/upload/**");
    await expect(page.getByText("Something broke on this page")).toHaveCount(0);

    for (const path of STUDIO_PAGES) {
      await page.goto(path);
      expect(new URL(page.url()).pathname, `${path} kept the viewer`).toBe(path);
      await expect(page.getByText("Something broke on this page"), path).toHaveCount(0);
    }

    // The footer's Business links show to everyone: without a business account they lead to
    // Plans, where Nexus Business is, not back to the home page.
    await page.goto("/business/campaigns/");
    expect(new URL(page.url()).pathname).toBe("/plans/");
  } finally {
    await deleteTestAccount(email);
  }
});

test("a personal account finds the Studio in its menu, posts up to 10 minutes and never earns", async ({ page, baseURL }, info) => {
  test.setTimeout(120_000);
  const email = `personal-${info.project.name}-${Date.now()}@nexus.test`;
  try {
    const made = await page.request.post("/api/auth/register/", {
      data: { name: "Personal Poster", email, password: "PersonalPost123!", role: "viewer", country: "AU", acceptedTerms: true },
    });
    expect(made.ok(), await made.text()).toBe(true);
    const me = (await (await page.request.get("/api/auth/me/")).json()) as { account: { channelId: string } };
    const channelId = me.account.channelId;
    expect(channelId).toBeTruthy();

    // Creator Studio is in the account menu.
    await page.goto("/");
    await page.getByRole("button", { name: /^Account,/ }).click();
    await page.getByRole("menuitem", { name: "Creator Studio" }).click();
    await page.waitForURL("**/studio/dashboard/**");

    // The upload page says what a personal account can do.
    await page.goto("/studio/upload/");
    await expect(page.getByText("Posts from a personal account can be up to 10 minutes")).toBeVisible();
    await expect(page.getByRole("link", { name: "See the Business plan" })).toHaveAttribute("href", /\/plans/);

    // Over 10 minutes is refused, with the way to post longer.
    const long = await page.request.post("/api/studio/uploads/", {
      data: { channelId, fileName: "long.mp4", fileSizeBytes: 1_000_000, durationSeconds: 11 * 60 },
    });
    expect(long.status()).toBe(400);
    expect(((await long.json()) as { code?: string }).code).toBe("personal_too_long");

    // Its channel can't earn: no Tip button, tips and payouts refused.
    const channel = (await (await page.request.get(`/api/channels/${channelId}/`)).json()) as { canEarn: boolean };
    expect(channel.canEarn).toBe(false);
    const payouts = await page.request.post("/api/studio/payouts/onboard/", { data: { channelId } });
    expect(payouts.status()).toBe(403);
    const visitor = await request.newContext({ baseURL });
    const tip = await visitor.post(`/api/creators/${channelId}/tip/`, { data: { supporterName: "Someone", amountCents: 500 } });
    expect(tip.status()).toBe(403);
    await visitor.dispose();
  } finally {
    await deleteTestAccount(email);
  }
});

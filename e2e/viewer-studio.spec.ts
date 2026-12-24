import { expect, test } from "@playwright/test";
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

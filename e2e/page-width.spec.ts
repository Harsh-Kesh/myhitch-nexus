import { expect, test } from "@playwright/test";
import { login } from "./helpers";

/**
 * Tests normally run with scrollbars hidden, but on most Windows computers they take up
 * room, so anything as wide as the window ends up wider than the page.
 */
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

test("no page scrolls sideways when the scrollbar takes up room", async ({ page }) => {
  await login(page);
  const { items } = await (await page.request.get("/api/videos/?limit=1")).json();

  for (const path of ["/", "/explore/", "/music/", "/live/", "/creators/", "/plans/", `/video/${items[0].id}/`]) {
    await page.goto(path);
    await expect(page.locator("#main h1").first()).toBeVisible();
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra, `${path} is wider than the window`).toBeLessThanOrEqual(0);
  }
});

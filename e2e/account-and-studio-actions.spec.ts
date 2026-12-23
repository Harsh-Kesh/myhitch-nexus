import { expect, request, test, type APIRequestContext } from "@playwright/test";
import { deleteTestAccount, login, runSql } from "./helpers";

/**
 * Buttons that change something, checked by what they left behind rather than by the message they
 * showed: each one here used to say it had worked and do nothing.
 */

const DEMO = { email: "mara@marasolace.example", password: "prototype" };
const ADMIN = { email: "authz.admin@nexus.test", password: "AuthzTest123!" };
const VIEWER = { email: "authz.viewer@nexus.test", password: "AuthzTest123!" };

async function signedIn(baseURL: string | undefined, who: { email: string; password: string }): Promise<APIRequestContext> {
  const context = await request.newContext({ baseURL });
  const res = await context.post("/api/auth/login/", { data: who });
  expect(res.ok(), `sign-in for ${who.email}`).toBe(true);
  return context;
}

async function demoChannel(): Promise<string> {
  const [row] = await runSql<{ id: string }>(
    `select m.organization_id as id from memberships m join accounts a on a.id = m.account_id where a.email = $1 limit 1`,
    [DEMO.email],
  );
  return row!.id;
}

async function addVideo(channelId: string, title: string): Promise<string> {
  const [row] = await runSql<{ id: string }>(
    `insert into videos (channel_id, slug, title, synopsis, content_type, kind, status, duration_seconds, poster_gradient)
     values ($1, $2, $3, 'Made by a test.', 'documentary', 'video', 'private', 120, '{#123456,#654321}') returning id`,
    [channelId, `test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title],
  );
  return row!.id;
}

test("Settings lists the devices that are really signed in, and signs one out", async ({ page, baseURL }) => {
  await login(page);
  const elsewhere = await signedIn(baseURL, DEMO);
  await page.goto("/account/settings/");
  await expect(page.getByText("This device", { exact: true })).toHaveCount(1);
  await expect(page.getByText(/London|LG OLED/)).toHaveCount(0);

  const { devices } = (await (await page.request.get("/api/account/sessions/")).json()) as {
    devices: Array<{ id: string; current: boolean }>;
  };
  const other = devices.find((device) => !device.current)!;
  expect((await page.request.delete(`/api/account/sessions/?id=${other.id}`)).ok()).toBe(true);
  // The newest session is listed first after this one, which is the one opened above.
  expect((await elsewhere.get("/api/account/sessions/")).status()).toBe(401);
  expect((await page.request.get("/api/account/sessions/")).status()).toBe(200);
});

test("nobody can sign out someone else's device", async ({ baseURL }) => {
  const [mine, theirs] = await Promise.all([signedIn(baseURL, VIEWER), signedIn(baseURL, DEMO)]);
  const { devices } = (await (await theirs.get("/api/account/sessions/")).json()) as {
    devices: Array<{ id: string; current: boolean }>;
  };
  await mine.delete(`/api/account/sessions/?id=${devices.find((device) => device.current)!.id}`);
  expect((await theirs.get("/api/account/sessions/")).status()).toBe(200);
});

test("closing an account signs it out and keeps it out", async ({ page, baseURL }, info) => {
  const email = `closing-${info.project.name}-${Date.now()}@nexus.test`;
  const password = "ClosingTest123!";
  try {
    const made = await page.request.post("/api/auth/register/", {
      data: { name: "Closing Test", email, password, role: "viewer", country: "AU", acceptedTerms: true },
    });
    expect(made.ok(), await made.text()).toBe(true);

    await page.goto("/account/settings/");
    await page.getByRole("button", { name: /Close account/ }).click();
    await page.getByRole("button", { name: "Yes, close it" }).click();
    await page.waitForURL((url) => !url.pathname.includes("/account"));
    expect((await page.request.get("/api/account/sessions/")).status()).toBe(401);

    const again = await request.newContext({ baseURL });
    expect((await again.post("/api/auth/login/", { data: { email, password } })).ok()).toBe(false);
  } finally {
    await deleteTestAccount(email);
  }
});

test("an account that is still being charged can't be closed", async ({ baseURL }) => {
  const viewer = await signedIn(baseURL, VIEWER);
  const [account] = await runSql<{ id: string }>(`select id from accounts where email = $1`, [VIEWER.email]);
  const reference = `test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await runSql(
    `insert into subscriptions (account_id, plan, billing_interval, stripe_customer_id, stripe_subscription_id, status, price_minor, currency, current_period_end)
     values ($1, 'premium', 'month', $2, $2, 'active', 999, 'AUD', now() + interval '20 days')`,
    [account!.id, reference],
  );
  try {
    expect((await viewer.post("/api/account/close/")).status()).toBe(409);
    expect((await viewer.get("/api/account/sessions/")).status()).toBe(200);
  } finally {
    await runSql(`delete from subscriptions where stripe_subscription_id = $1`, [reference]);
  }
});

test("clearing watch history clears it", async ({ page }) => {
  await login(page);
  const [video] = await runSql<{ id: string }>(
    `select id from videos where status = 'published' and kind = 'video' and duration_seconds > 200 order by id desc limit 1`,
  );
  // Other tests need this account to have watched something, so it is put back afterwards.
  const before = await runSql(
    `select p.* from watch_progress p join accounts a on a.id = p.account_id where a.email = $1`,
    [DEMO.email],
  );
  try {
    await page.request.put(`/api/videos/${video!.id}/progress/`, { data: { positionSeconds: 80 } });
    await page.goto("/account/history/");
    await page.getByRole("button", { name: /Clear/ }).first().click();
    await page.getByRole("button", { name: "Clear history" }).click();
    await expect(page.getByText("History cleared")).toBeVisible();
    const left = (await (await page.request.get("/api/continue-watching/")).json()) as { items: unknown[] };
    expect(left.items).toEqual([]);
  } finally {
    await runSql(
      `insert into watch_progress select * from json_populate_recordset(null::watch_progress, $1::json) on conflict do nothing`,
      [JSON.stringify(before)],
    );
  }
});

test("Studio deletes a video for good, but not someone else's or one with a sale", async ({ page, baseURL }) => {
  await login(page);
  const channel = await demoChannel();
  const title = `Delete me ${Date.now()}`;
  const [doomed, sold] = [await addVideo(channel, title), await addVideo(channel, `Sold ${Date.now()}`)];
  const [viewer] = await runSql<{ id: string }>(`select id from accounts where email = $1`, [VIEWER.email]);
  await runSql(`insert into entitlements (account_id, video_id, kind, amount_minor, currency, invoice_number, stripe_checkout_session_id)
     values ($1, $2::uuid, 'buy', 500, 'AUD', $2::text, $2::text)`, [viewer!.id, sold]);
  try {
    const stranger = await signedIn(baseURL, VIEWER);
    expect((await stranger.delete(`/api/studio/videos/${doomed}/`)).status()).toBe(403);
    expect((await page.request.delete(`/api/studio/videos/${sold}/`)).status()).toBe(409);

    await page.goto(`/studio/content/?q=${encodeURIComponent(title)}`);
    await page.getByRole("button", { name: `Actions for ${title}` }).first().click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete video" }).click();
    await expect(page.getByText("Video deleted")).toBeVisible();
    expect(await runSql(`select id from videos where id = $1`, [doomed])).toEqual([]);
    expect(await runSql(`select id from videos where id = $1`, [sold])).toHaveLength(1);
  } finally {
    await runSql(`delete from entitlements where video_id = $1`, [sold]);
    await runSql(`delete from videos where id = any($1)`, [[doomed, sold]]);
  }
});

test("slow mode holds viewers back, and an incident reaches the moderators once", async ({ baseURL }) => {
  const channel = await demoChannel();
  const [event] = await runSql<{ id: string }>(
    `insert into live_events (channel_id, title, status, access_type, actual_start) values ($1, 'Slow mode test', 'live', 'public', now()) returning id`,
    [channel],
  );
  const id = event!.id;
  try {
    const [host, viewer, visitor] = await Promise.all([
      signedIn(baseURL, DEMO),
      signedIn(baseURL, VIEWER),
      request.newContext({ baseURL }),
    ]);
    const say = (who: APIRequestContext, body: string) =>
      who.post(`/api/live/${id}/chat/`, { data: { message: body, authorName: "Anyone" } });

    expect((await say(visitor, "hello")).status()).toBe(401);
    expect((await viewer.patch(`/api/live/events/${id}/`, { data: { slowMode: true } })).status()).toBe(403);
    expect((await host.patch(`/api/live/events/${id}/`, { data: { slowMode: true } })).ok()).toBe(true);
    expect((await say(viewer, "first")).ok()).toBe(true);
    expect((await say(viewer, "second")).status()).toBe(429);
    expect((await say(host, "one")).ok()).toBe(true);
    expect((await say(host, "two")).ok()).toBe(true);

    expect((await viewer.post(`/api/live/${id}/incident/`)).status()).toBe(403);
    expect((await host.post(`/api/live/${id}/incident/`)).status()).toBe(201);
    expect((await host.post(`/api/live/${id}/incident/`)).status()).toBe(201);
    const raised = await runSql<{ id: string }>(`select id from moderation_queue where kind = 'live' and target_id = $1`, [id]);
    expect(raised).toHaveLength(1);

    const admin = await signedIn(baseURL, ADMIN);
    const decided = await admin.post(`/api/admin/moderation/${raised[0]!.id}/action/`, { data: { action: "remove", reason: "Test" } });
    expect(decided.ok(), await decided.text()).toBe(true);
    const [after] = await runSql<{ status: string }>(`select status from live_events where id = $1`, [id]);
    expect(after!.status).toBe("ended");
  } finally {
    await runSql(`delete from moderation_queue where kind = 'live' and target_id = $1`, [id]);
    await runSql(`delete from live_events where id = $1`, [id]);
  }
});

test("a channel's picture can only be one it uploaded here", async ({ baseURL }) => {
  const channel = await demoChannel();
  const host = await signedIn(baseURL, DEMO);
  const [before] = await runSql<{ avatar_url: string | null }>(`select avatar_url from organizations where id = $1`, [channel]);
  await host.patch(`/api/channels/${channel}/`, { data: { avatarUrl: "https://example.com/tracker.png" } });
  const [after] = await runSql<{ avatar_url: string | null }>(`select avatar_url from organizations where id = $1`, [channel]);
  expect(after).toEqual(before);
});

test("the next episode follows on, and can be turned down", async ({ page }) => {
  const channel = await demoChannel();
  const [series] = await runSql<{ id: string }>(
    `insert into series (channel_id, title, poster_gradient) values ($1, 'Follow-on test', '{#123456,#654321}') returning id`,
    [channel],
  );
  const first = await addVideo(channel, "Follow-on one");
  const second = await addVideo(channel, "Follow-on two");
  await runSql(
    `update videos set status = 'published', published_at = now(), series_id = $2, season_number = 1,
       episode_number = case when id = $1 then 1 else 2 end, duration_seconds = 6 where id = any($3)`,
    [first, series!.id, [first, second]],
  );
  await runSql(`insert into video_pricing (video_id, access_models) values ($1, '{free}'), ($2, '{free}') on conflict (video_id) do update set access_models = '{free}'`, [first, second]);
  try {
    await login(page);
    await page.goto(`/video/${first}/`);
    // The large button over the picture; the one before it is the picture itself.
    await page.getByRole("button", { name: "Play", exact: true }).nth(1).click();
    await expect(page.getByText(/Next episode in/)).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Play now" }).click();
    await page.waitForURL(`**/video/${second}/**`);
    await expect(page.getByRole("heading", { level: 1, name: "Follow-on two" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pause" }).first()).toBeVisible({ timeout: 15_000 });
  } finally {
    await runSql(`delete from videos where id = any($1)`, [[first, second]]);
    await runSql(`delete from series where id = $1`, [series!.id]);
  }
});

test("an uploaded video plays from its own file, and says so when it can't", async ({ page, baseURL }) => {
  const id = await addVideo(await demoChannel(), "Uploaded for a test");
  await runSql(
    `update videos set status = 'published', published_at = now(), master_asset_path = 'test/none.mp4',
       processing_status = 'awaiting_transcode', duration_seconds = 3 where id = $1`,
    [id],
  );
  await runSql(`insert into video_pricing (video_id, access_models, rent_price_minor, rent_price_currency) values ($1, '{rent}', 399, 'GBP')`, [id]);
  const visitor = await request.newContext({ baseURL });
  try {
    expect((await visitor.get(`/api/videos/${id}/stream/`)).status(), "a paid file isn't handed out").toBe(403);
    await runSql(`update video_pricing set access_models = '{free}', rent_price_minor = null, rent_price_currency = null where video_id = $1`, [id]);

    let file = "/robots.txt";
    await page.route(`**/api/videos/${id}/stream/**`, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      await route.fulfill({ json: { url: file, expiresAt: new Date(Date.now() + 3_600_000).toISOString() } });
    });
    await page.goto(`/video/${id}/`);
    await expect(page.getByText("This video won’t play")).toBeVisible({ timeout: 15_000 });
    file = "/media/sample-1.mp4";
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("This video won’t play")).toBeHidden();

    // Pressed before the link has come back: it waits for the file rather than imitating it.
    await page.reload();
    await page.getByRole("button", { name: "Play", exact: true }).nth(1).click();
    await expect(page.getByText(/no video file|Still processing/)).toHaveCount(0);
    const player = page.locator("video").first();
    await expect.poll(() => player.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.5);
    await expect(player).toHaveAttribute("src", file);
  } finally {
    await runSql(`delete from videos where id = $1`, [id]);
    await visitor.dispose();
  }
});

test("an upload is finished when the file has arrived, wherever you have gone", async ({ page }) => {
  await login(page);
  let arrive: () => void = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/api/studio/uploads/", (route) =>
    route.fulfill({ json: { path: "test/file.mp4", signedUrl: "/upload-test", token: "", maxBytes: 1_000_000 } }),
  );
  await page.route("**/upload-test", async (route) => {
    await arrived;
    await route.fulfill({ status: 200, body: "" });
  });

  await page.goto("/studio/upload/");
  await page.getByLabel("Upload video file").setInputFiles("public/media/sample-1.mp4");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  // Long enough for a bar that only counts to have filled.
  await page.waitForTimeout(9_000);
  await expect(page.getByText("Transfer finished.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

  await page.evaluate(() => (document.querySelector('a[href^="/studio/content"]') as HTMLElement).click());
  await page.waitForURL("**/studio/content/**");
  arrive();
  await expect(page.getByText("Uploaded, not published yet")).toBeVisible();
  await page.getByRole("button", { name: "Open Studio Upload" }).click();
  await page.waitForURL("**/studio/upload/**");
  await expect(page.getByText("Transfer finished.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
});

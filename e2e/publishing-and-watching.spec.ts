import { expect, request, test, type APIRequestContext } from "@playwright/test";
import { login, runSql } from "./helpers";

/**
 * What happens to a video and its comments once people use them: each test here is a fault that
 * reached a real site, where every page looked right and the wrong thing was saved or missing.
 */

const DEMO = { email: "mara@marasolace.example", password: "prototype" };
const VIEWER = { email: "authz.viewer@nexus.test", password: "AuthzTest123!" };
const ADMIN = { email: "authz.admin@nexus.test", password: "AuthzTest123!" };

async function signedIn(baseURL: string | undefined, who: { email: string; password: string }): Promise<APIRequestContext> {
  const context = await request.newContext({ baseURL });
  const res = await context.post("/api/auth/login/", { data: who });
  expect(res.ok(), `sign-in for ${who.email}`).toBe(true);
  return context;
}

/** A published video on a channel other than the demo account's, unless asked for that one. */
async function publishedVideo(ownedByDemo = false) {
  const [video] = await runSql<{ id: string; title: string; channel_id: string }>(
    `select v.id, v.title, v.channel_id from videos v
     where v.status = 'published' and v.kind = 'video' and v.duration_seconds > 200
       and $2 = exists (select 1 from memberships m join accounts a on a.id = m.account_id
                        where m.organization_id = v.channel_id and a.email = $1)
     order by v.id limit 1`,
    [DEMO.email, ownedByDemo],
  );
  expect(video, "a published video in the test database").toBeTruthy();
  return video!;
}

test("opening a video doesn't count as watching it, or lose your place", async ({ page }) => {
  await login(page);
  const video = await publishedVideo();
  const progress = `/api/videos/${video.id}/progress/`;
  await page.request.put(progress, { data: { positionSeconds: 95 } });

  await page.goto(`/video/${video.id}/`);
  await expect(page.getByRole("heading", { level: 1, name: video.title })).toBeVisible();
  await page.waitForTimeout(2_000);

  const saved = (await (await page.request.get(progress)).json()) as { progress: { positionSeconds: number } };
  expect(saved.progress.positionSeconds).toBe(95);
});

test("a visitor's pages ask for nothing that needs an account", async ({ page }) => {
  const refused: string[] = [];
  page.on("response", (res) => {
    if (res.status() === 401) refused.push(new URL(res.url()).pathname);
  });
  const video = await publishedVideo();
  for (const path of ["/", "/explore/", `/video/${video.id}/`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.waitForTimeout(1_000);
  }
  expect(refused).toEqual([]);
});

test("an approved video can be found straight away, and a restricted one can't", async ({ baseURL }) => {
  const admin = await signedIn(baseURL, ADMIN);
  const visitor = await request.newContext({ baseURL });
  const video = await publishedVideo();
  const decide = async (action: string) => {
    const [item] = await runSql<{ id: string }>(
      `insert into moderation_queue (kind, target_id, title, channel_id, queue, priority, notes)
       values ('content', $1, $2, $3, 'pending-review', 'normal', 'e2e') returning id`,
      [video.id, video.title, video.channel_id],
    );
    const res = await admin.post(`/api/admin/moderation/${item!.id}/action/`, { data: { action, reason: "e2e check" } });
    expect(res.ok(), `${action}: ${await res.text()}`).toBe(true);
    await runSql(`delete from moderation_queue where id = $1`, [item!.id]);
  };
  const found = async () => {
    const res = await visitor.get(`/api/videos/?limit=100&query=${encodeURIComponent(video.title)}`);
    return ((await res.json()) as { items: Array<{ id: string }> }).items.some((entry) => entry.id === video.id);
  };

  try {
    await expect.poll(found).toBe(true);
    await decide("restrict");
    await expect.poll(found).toBe(false);
    await decide("approve");
    await expect.poll(found).toBe(true);
  } finally {
    await runSql(`update videos set status = 'published' where id = $1`, [video.id]);
    await Promise.all([admin.dispose(), visitor.dispose()]);
  }
});

test("a channel's comment rules are kept, and decide what is held", async ({ baseURL }) => {
  const creator = await signedIn(baseURL, DEMO);
  const viewer = await signedIn(baseURL, VIEWER);
  const video = await publishedVideo(true);
  const settings = "/api/studio/comments/settings/";
  const before = await (await creator.get(settings)).json();
  const posted: string[] = [];
  const comment = async (who: APIRequestContext, body: string) => {
    const res = await who.post(`/api/videos/${video.id}/comments/`, { data: { body } });
    expect(res.ok(), await res.text()).toBe(true);
    const made = (await res.json()) as { id: string; status: string };
    posted.push(made.id);
    return made;
  };

  try {
    await creator.put(settings, { data: { holdLinks: false, holdNewAccounts: false, blockedWords: ["Zebra"] } });
    expect(await (await creator.get(settings)).json()).toEqual({
      holdLinks: false,
      holdNewAccounts: false,
      blockedWords: ["zebra"],
    });

    expect((await comment(viewer, "See https://example.com")).status).toBe("published");
    expect((await comment(viewer, "Buy a ZEBRA today")).status).toBe("held");
    const plural = await comment(viewer, "I counted nine zebras");
    expect(plural.status).toBe("published");
    expect((await comment(creator, "My own zebra")).status).toBe("published");

    const reply = await viewer.post(`/api/comments/${plural.id}/replies/`, { data: { body: "zebra again" } });
    const answer = (await reply.json()) as { heldReply?: string; replies: unknown[] };
    expect(answer.heldReply).toBeTruthy();
    expect(answer.replies).toEqual([]);

    await creator.put(settings, { data: { holdLinks: true } });
    expect((await comment(viewer, "See https://example.com")).status).toBe("held");
  } finally {
    await creator.put(settings, { data: before });
    await runSql(
      `delete from moderation_queue where kind = 'comment' and target_id in
         (select id from video_comments where id = any($1::uuid[]) or parent_comment_id = any($1::uuid[]))`,
      [posted],
    );
    await runSql(`delete from video_comments where parent_comment_id = any($1::uuid[])`, [posted]);
    await runSql(`delete from video_comments where id = any($1::uuid[])`, [posted]);
    await runSql(`update videos set comment_count = greatest(0, comment_count - $2) where id = $1`, [video.id, posted.length]);
    await Promise.all([creator.dispose(), viewer.dispose()]);
  }
});

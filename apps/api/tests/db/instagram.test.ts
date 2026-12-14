import { randomUUID } from "node:crypto";

import { InstagramDraft, type InstagramSlide } from "@app/core";
import postgres from "postgres";
import sharp from "sharp";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { postPicture } from "@/lib/instagram/picture";
import { instagramAccount } from "@/lib/instagram/token";
import { postToInstagram } from "@/lib/moves/instagram";
import { adminClient, signedInUser, type Actor } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { pretendInstagram } from "@/tests/support/instagram";
import { passSecondFactor } from "@/tests/support/mfa";

/**
 * Jonz's weekly Instagram post (supabase/migrations/20270304090000_instagram_posts.sql,
 * docs/specs/instagram.md): only the owner drafts, changes, deletes or
 * posts one, made from a published article, each in the audit log; support
 * only reads. Posting sends it to (a pretend) Instagram and keeps how it
 * went; one that's out can't be changed or deleted. The token renews
 * itself, and the pictures are drawn at their public address.
 */

const db = adminClient();
const sql = postgres(process.env.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54342/postgres", { max: 1, onnotice: () => {} });
const NOW = new Date("2026-12-21T15:00:00Z");
let owner: Actor;
let support: Actor;
let housemate: Actor;
const pages: string[] = [];

const SLIDES: InstagramSlide[] = [
  { kind: "cover", line: "Share by points, not by job." },
  { kind: "diagram", kicker: "Weigh each job by effort", heading: "How much is a point", diagram: "effort-scale" },
  { kind: "jonz", kicker: "Doing it in Jonz", heading: "Let Jonz do the dealing", lead: "Jonz deals out the Johns each week by points.", phone: "today" },
];

async function appPerson(name: string, role: "owner" | "support" | null): Promise<Actor> {
  const who = await signedInUser(name);
  if (role) expectOk(await db.from("app_owners").insert({ user_id: who.userId, role }));
  if (role) await passSecondFactor(who);
  return who;
}

/** An article, published or not, saved as the owner. */
async function article(state: "published" | "draft"): Promise<string> {
  const saved = await owner.db.rpc("save_page", {
    p_id: null,
    p_slug: `test-${randomUUID().slice(0, 8)}`,
    p_title: "How to split chores fairly with housemates",
    p_name: "Splitting chores fairly",
    p_meta: "Share by points",
    p_about: "A plain answer for a shared house.",
    p_topic: "sharing",
    p_body: "## The short answer\n\nShare by points.",
    p_state: state,
    p_written_on: "2026-12-12",
    p_shows_updated: false,
  });
  expectOk(saved);
  pages.push(saved.data as string);
  return saved.data as string;
}

const draft = (pageId: string, more: Partial<InstagramDraft> = {}) => ({ p_id: more.postId ?? null, p_page: pageId, p_slides: more.slides ?? SLIDES, p_caption: more.caption ?? "How to split the jobs fairly. Link in bio." });

async function saved(who: Actor, args: ReturnType<typeof draft>): Promise<string> {
  const out = await who.db.rpc("save_instagram_post", args as never);
  expectOk(out);
  return out.data as string;
}

beforeEach(async () => {
  owner = await appPerson("Owner", "owner");
  support = await appPerson("Support", "support");
  housemate = await appPerson("Housemate", null);
  await sql`delete from public.instagram_tokens`;
});

afterEach(async () => {
  vi.unstubAllEnvs();
  if (pages.length) {
    await sql`delete from public.instagram_posts where page_id = any(${pages.splice(0)}::uuid[]) returning page_id`.then(async (rows) => {
      const ids = [...new Set(rows.map((r) => r.page_id as string))];
      if (ids.length) await sql`delete from public.pages where id = any(${ids}::uuid[])`;
    });
  }
});

afterAll(async () => {
  await sql`delete from public.instagram_tokens`;
  await sql.end();
});

describe("drafting a post", () => {
  it("lets the owner draft one from a published article, in the audit log, for support to read but not change", async () => {
    const page = await article("published");
    const id = await saved(owner, draft(page));
    const opened = await support.db.rpc("owner_instagram_post", { p_id: id });
    expect(opened.data).toMatchObject({ id, page_id: page, state: "draft", slides: SLIDES, page: { state: "published" } });
    const listed = await support.db.rpc("owner_instagram_posts_page", { p_state: "draft" });
    expect(listed.data?.find((p) => p.id === id)).toMatchObject({ page_id: page, picture_count: 3, permalink: null });
    const audit = await sql`select action, actor from public.admin_audit where target_id = ${id} order by id`;
    expect(audit).toEqual([{ action: "instagram.save", actor: owner.userId }]);

    expectDenied(await support.db.rpc("save_instagram_post", draft(page, { postId: id, caption: "Changed" }) as never));
    expectDenied(await housemate.db.rpc("delete_instagram_post", { p_id: id }));
    expectDenied(await housemate.db.rpc("owner_instagram_post", { p_id: id }));
  });

  it("refuses an article that isn't out, or a guide page, since the link in bio leads to the article", async () => {
    expectRule(await owner.db.rpc("save_instagram_post", draft(await article("draft")) as never), "page_not_published");
    const [guide] = await sql<{ id: string }[]>`select id from public.pages where kind = 'guide' and state = 'published' limit 1`;
    expectRule(await owner.db.rpc("save_instagram_post", draft(guide.id) as never), "page_not_published");
  });

  it("makes a changed post a draft again, so it waits for the owner's OK again", async () => {
    const page = await article("published");
    const id = await saved(owner, draft(page));
    await sql`update public.instagram_posts set state = 'failed', failure = 'Instagram was down' where id = ${id}`;
    await saved(owner, draft(page, { postId: id, caption: "A better caption." }));
    const [row] = await sql`select state, failure, caption from public.instagram_posts where id = ${id}`;
    expect(row).toEqual({ state: "draft", failure: null, caption: "A better caption." });
  });

  it("keeps a post that's out as it went: it can't be changed, deleted or posted again", async () => {
    const page = await article("published");
    const id = await saved(owner, draft(page));
    expectOk(await db.rpc("instagram_post_sent", { p_id: id, p_media_id: "media-1", p_permalink: "https://www.instagram.com/p/Jonz123/", p_failure: null }));
    expectRule(await owner.db.rpc("save_instagram_post", draft(page, { postId: id }) as never), "instagram_post_out");
    expectRule(await owner.db.rpc("delete_instagram_post", { p_id: id }), "instagram_post_out");
    expectRule(await owner.db.rpc("post_to_instagram", { p_id: id }), "instagram_post_out");
  });

  it("deletes a draft for the owner, in the audit log", async () => {
    const id = await saved(owner, draft(await article("published")));
    expectOk(await owner.db.rpc("delete_instagram_post", { p_id: id }));
    expect((await owner.db.rpc("owner_instagram_post", { p_id: id })).data).toBeNull();
    const audit = await sql`select action from public.admin_audit where target_id = ${id} order by id`;
    expect(audit.map((a) => a.action)).toEqual(["instagram.save", "instagram.delete"]);
  });
});

describe("posting it", () => {
  it("sends the post's pictures and caption, and keeps it as out with its link", async () => {
    vi.stubEnv("INSTAGRAM_TOKEN", "first-token-from-the-dashboard");
    const id = await saved(owner, draft(await article("published")));
    const pretend = pretendInstagram();
    const out = await postToInstagram({ db: owner.db, userId: owner.userId }, { postId: id, now: NOW }, pretend.io);

    expect(out).toEqual({ state: "posted", permalink: "https://www.instagram.com/p/Jonz123/", failure: null });
    const pictures = pretend.calls.filter((c) => c.fields.is_carousel_item).map((c) => c.fields.image_url);
    expect(pictures).toEqual([1, 2, 3].map((n) => expect.stringMatching(new RegExp(`^https://jonz\\.app/api/instagram/${id}/${n}\\?v=`))));
    expect(pretend.calls.find((c) => c.fields.media_type === "CAROUSEL")?.fields.caption).toBe("How to split the jobs fairly. Link in bio.");
    const [row] = await sql`select state, media_id, permalink, posted_at is not null as dated from public.instagram_posts where id = ${id}`;
    expect(row).toEqual({ state: "posted", media_id: "media-1", permalink: "https://www.instagram.com/p/Jonz123/", dated: true });
    const audit = await sql`select action from public.admin_audit where target_id = ${id} order by id`;
    expect(audit.map((a) => a.action)).toEqual(["instagram.save", "instagram.post"]);
  });

  it("keeps a post Instagram refuses as failed, with why, to try again", async () => {
    vi.stubEnv("INSTAGRAM_TOKEN", "first-token-from-the-dashboard");
    const id = await saved(owner, draft(await article("published")));
    const out = await postToInstagram({ db: owner.db, userId: owner.userId }, { postId: id, now: NOW }, pretendInstagram({ refusePublish: "The caption is too long" }).io);
    expect(out).toEqual({ state: "failed", permalink: null, failure: "The caption is too long" });
    const [row] = await sql`select state, failure from public.instagram_posts where id = ${id}`;
    expect(row).toEqual({ state: "failed", failure: "The caption is too long" });
  });

  it("says Instagram isn't set up when there's no token, and sends nothing", async () => {
    vi.stubEnv("INSTAGRAM_TOKEN", "");
    const id = await saved(owner, draft(await article("published")));
    const pretend = pretendInstagram();
    const out = await postToInstagram({ db: owner.db, userId: owner.userId }, { postId: id, now: NOW }, pretend.io);
    expect(out).toMatchObject({ state: "failed", failure: expect.stringContaining("isn't set up") });
    expect(pretend.calls).toEqual([]);
  });

  it("refuses anyone but the owner before anything is sent", async () => {
    vi.stubEnv("INSTAGRAM_TOKEN", "first-token-from-the-dashboard");
    const id = await saved(owner, draft(await article("published")));
    const pretend = pretendInstagram();
    const out = await postToInstagram({ db: support.db, userId: support.userId }, { postId: id, now: NOW }, pretend.io);
    expect(out).toMatchObject({ refusal: { code: "42501" } });
    expect(pretend.calls).toEqual([]);
  });
});

describe("the account's token", () => {
  const server = () => adminClient();
  const kept = async () => (await sql`select token, issued_at from public.instagram_tokens order by issued_at`).map((t) => ({ token: t.token, issuedAt: (t.issued_at as Date).toISOString() }));

  it("renews the dashboard's token on first use and keeps the new one", async () => {
    vi.stubEnv("INSTAGRAM_TOKEN", "first-token-from-the-dashboard");
    const pretend = pretendInstagram();
    await instagramAccount(server(), { now: NOW, io: pretend.io });
    expect(await kept()).toEqual([{ token: "renewed-first-token-from-the-dashboard", issuedAt: NOW.toISOString() }]);
  });

  it("uses a kept token under a week old as it is, and renews one a week old", async () => {
    vi.stubEnv("INSTAGRAM_TOKEN", "first-token-from-the-dashboard");
    await sql`insert into public.instagram_tokens (token, issued_at) values ('kept-token-from-last-week-xx', ${new Date(NOW.getTime() - 6 * 86_400_000)})`;
    const pretend = pretendInstagram();
    await instagramAccount(server(), { now: NOW, io: pretend.io });
    expect(pretend.calls.map((c) => c.path)).toEqual(["me"]);

    const week = pretendInstagram();
    await instagramAccount(server(), { now: new Date(NOW.getTime() + 86_400_000), io: week.io });
    expect(week.calls.map((c) => c.path)).toEqual(["me", "refresh_access_token"]);
    expect((await kept()).map((t) => t.token)).toEqual(["renewed-kept-token-from-last-week-xx"]);
  });

  it("goes back to the dashboard's token when the kept one stops working", async () => {
    vi.stubEnv("INSTAGRAM_TOKEN", "new-token-from-the-dashboard");
    await sql`insert into public.instagram_tokens (token, issued_at) values ('revoked-token-xxxxxxxxxxxx', ${NOW})`;
    const pretend = pretendInstagram({ refuseToken: "revoked-token-xxxxxxxxxxxx" });
    const account = await instagramAccount(server(), { now: NOW, io: pretend.io });
    expect(account.user).toBe("17841400000000000");
    expect((await kept()).map((t) => t.token)).toEqual(["renewed-new-token-from-the-dashboard"]);
  });

  it("keeps the token it has when Instagram won't renew it yet", async () => {
    vi.stubEnv("INSTAGRAM_TOKEN", "token-made-an-hour-ago-xx");
    const pretend = pretendInstagram();
    const io = { ...pretend.io, fetch: (async (input, init) => (String(input).includes("refresh_access_token") ? new Response("{}", { status: 400 }) : pretend.io.fetch(input, init))) as typeof fetch };
    await instagramAccount(server(), { now: NOW, io });
    expect(await kept()).toEqual([]);
  });
});

describe("a post's pictures", () => {
  it("draws each as a 1080 by 1350 JPEG, and none past the last", async () => {
    const id = await saved(owner, draft(await article("published")));
    const phone = await sharp({ create: { width: 400, height: 813, channels: 3, background: "#16181a" } }).png().toBuffer();
    for (const n of [1, 2, 3]) {
      const jpeg = await postPicture(db, { postId: id, n }, async () => phone);
      expect(await sharp(jpeg!).metadata(), `picture ${n}`).toMatchObject({ format: "jpeg", width: 1080, height: 1350 });
    }
    expect(await postPicture(db, { postId: id, n: 4 }, async () => phone)).toBeNull();
    expect(await postPicture(db, { postId: randomUUID(), n: 1 }, async () => phone)).toBeNull();
  });
});

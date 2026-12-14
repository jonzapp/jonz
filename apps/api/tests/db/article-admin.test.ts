import { randomUUID } from "node:crypto";

import { articlePath, ARTICLES_PATH, publicUrl, type ArticleDraft } from "@app/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { saveArticle } from "@/lib/moves/save-article";
import { adminClient, signedInUser, visitor, type Actor } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { passSecondFactor } from "@/tests/support/mfa";

/**
 * The owner writes the site's articles on the admin pages
 * (supabase/migrations/20270220090000_article_admin.sql): only the owner
 * saves, publishes or deletes one, support only reads, every change is in
 * the audit log, a new address keeps the old one leading to it, and a
 * published article can't be deleted before it's archived. A preview is
 * kept for the site, read only by the server.
 */

const db = adminClient();
let owner: Actor;
let support: Actor;
let housemate: Actor;
const made: string[] = [];

async function appPerson(name: string, role: "owner" | "support" | null): Promise<Actor> {
  const who = await signedInUser(name);
  if (role) expectOk(await db.from("app_owners").insert({ user_id: who.userId, role }));
  if (role) await passSecondFactor(who);
  return who;
}

// Each test's people are removed after it (tests/db/setup.ts), so each gets its own.
beforeEach(async () => {
  owner = await appPerson("Owner", "owner");
  support = await appPerson("Support", "support");
  housemate = await appPerson("Housemate", null);
});

afterEach(async () => {
  if (made.length) await db.from("articles").delete().in("id", made.splice(0));
});

/** A new article as the editor saves it, with a slug of its own. */
function draft(more: Record<string, unknown> = {}) {
  return {
    p_id: null,
    p_slug: `test-${randomUUID().slice(0, 8)}`,
    p_title: "How do we share the hoovering?",
    p_name: "Sharing the hoovering",
    p_meta: "Who does it, and when",
    p_about: "A plain answer for a shared house.",
    p_topic: "sharing",
    p_body: "## The short answer\n\nTake turns.",
    p_state: "draft",
    p_written_on: "2026-12-12",
    p_shows_updated: false,
    ...more,
  };
}

async function save(args: Record<string, unknown>): Promise<string> {
  const saved = await owner.db.rpc("save_article", args as never);
  expectOk(saved);
  made.push(saved.data as string);
  return saved.data as string;
}

describe("writing the site's articles", () => {
  it("saves a draft only the owner sees, then publishes it for everyone, in the audit log without its words", async () => {
    const args = draft();
    const id = await save(args);
    expect((await visitor().from("articles").select("id").eq("id", id)).data).toEqual([]);
    const opened = await owner.db.rpc("owner_article", { p_id: id });
    expect(opened.data).toMatchObject({ id, slug: args.p_slug, state: "draft", body: args.p_body, old_slugs: [] });

    await save({ ...args, p_id: id, p_state: "published" });
    expect((await visitor().from("articles").select("id").eq("id", id)).data).toEqual([{ id }]);

    const { data: audit } = await db.from("admin_audit").select("action, actor, before, after").eq("target_id", id).order("id");
    expect(audit!.map((a) => a.action)).toEqual(["article.save", "article.save"]);
    expect(audit![0]).toMatchObject({ actor: owner.userId, before: null });
    expect(audit![1].after).toMatchObject({ state: "published" });
    expect(audit![1].after).not.toHaveProperty("body");
  });

  it("keeps an old address leading to the article, and takes it off when the article goes back to it", async () => {
    const args = draft();
    const id = await save(args);
    const moved = `${args.p_slug}-moved`;
    await save({ ...args, p_id: id, p_slug: moved });
    expect((await owner.db.rpc("owner_article", { p_id: id })).data).toMatchObject({ slug: moved, old_slugs: [args.p_slug] });
    await save({ ...args, p_id: id });
    expect((await owner.db.rpc("owner_article", { p_id: id })).data).toMatchObject({ slug: args.p_slug, old_slugs: [moved] });
  });

  it("refuses an address another article has now or had before", async () => {
    const first = draft();
    const id = await save(first);
    await save({ ...first, p_id: id, p_slug: `${first.p_slug}-new` });
    expectRule(await owner.db.rpc("save_article", draft({ p_slug: `${first.p_slug}-new` })), "article_slug_taken");
    expectRule(await owner.db.rpc("save_article", draft({ p_slug: first.p_slug })), "article_slug_taken");
  });

  it("deletes a draft, but never a published article before it's archived", async () => {
    const args = draft({ p_state: "published" });
    const id = await save(args);
    expectRule(await owner.db.rpc("delete_article", { p_id: id }), "article_published");
    await save({ ...args, p_id: id, p_state: "archived" });
    expectOk(await owner.db.rpc("delete_article", { p_id: id }));
    expect((await db.from("articles").select("id").eq("id", id)).data).toEqual([]);
    const { data: audit } = await db.from("admin_audit").select("before").eq("target_id", id).eq("action", "article.delete");
    expect(audit![0].before).toMatchObject({ body: args.p_body });
  });

  it("lets support read the list but write nothing, and refuses everyone else", async () => {
    const id = await save(draft());
    expectOk(await support.db.rpc("owner_articles_page", {}));
    expectDenied(await support.db.rpc("save_article", draft()));
    expectDenied(await support.db.rpc("delete_article", { p_id: id }));
    expectDenied(await housemate.db.rpc("owner_articles_page", {}));
    expectDenied(await housemate.db.rpc("save_article", draft()));
    expectDenied(await housemate.db.rpc("owner_article", { p_id: id }));
    expectDenied(await visitor().rpc("save_article", draft()));
  });
});

describe("the admin pages' list of articles", () => {
  it("pages through every article, drafts too, the last changed first, and counts by search, topic and state", async () => {
    const id = await save(draft({ p_title: "Hoovering in a shared house" }));
    const first = await owner.db.rpc("owner_articles_page", { p_limit: 1 });
    expect(first.data!.map((a) => a.id)).toEqual([id]);
    const next = await owner.db.rpc("owner_articles_page", { p_limit: 50, p_cursor_at: first.data![0].updated_at, p_cursor_id: id });
    // The 9 written for the launch (the chore charts one since 13 December 2026) and the cleaning rota draft.
    expect(next.data).toHaveLength(10);
    expect((await owner.db.rpc("owner_articles_count", {})).data).toBe(11);
    expect((await owner.db.rpc("owner_articles_count", { p_topic: "charts" })).data).toBe(1);
    expect((await owner.db.rpc("owner_articles_count", { p_state: "draft" })).data).toBe(2);
    expect((await owner.db.rpc("owner_articles_count", { p_q: "hoovering" })).data).toBe(1);
  });
});

describe("previews for the site", () => {
  it("are kept by the owner and read only by the server", async () => {
    const article = { slug: "a-preview", title: "A preview", name: "Preview", meta: "Not saved", about: "As the editor has it.", topic: "sharing", writtenOn: "2026-12-12", updatedOn: null, body: "Words." };
    const kept = await owner.db.rpc("save_article_preview", { p_article: article });
    expectOk(kept);
    const { data } = await db.from("article_previews").select("article, created_by, created_at, expires_at").eq("id", kept.data!).single();
    expect(data).toMatchObject({ article, created_by: owner.userId });
    expect(new Date(data!.expires_at).getTime() - new Date(data!.created_at).getTime()).toBe(60 * 60 * 1000);
    expectDenied(await support.db.rpc("save_article_preview", { p_article: article }));
    expectDenied(await owner.db.from("article_previews").select("id"));
    expectDenied(await visitor().from("article_previews").select("id"));
    await db.from("article_previews").delete().eq("id", kept.data!);
  });
});

describe("telling search engines what a save changed", () => {
  /** The draft as the editor sends it to save_article, with the address and state given. */
  const editorDraft = (slug: string, more: Partial<ArticleDraft> = {}): ArticleDraft => ({
    articleId: null,
    slug,
    title: "How do we share the hoovering?",
    name: "Sharing the hoovering",
    meta: "Who does it, and when",
    about: "A plain answer for a shared house.",
    topic: "sharing",
    body: "## The short answer\n\nTake turns.",
    state: "draft",
    writtenOn: "2026-12-12",
    showsUpdated: false,
    ...more,
  });
  const page = (slug: string) => publicUrl(articlePath(slug));
  const LIST = publicUrl(ARTICLES_PATH);

  async function saved(draft: ArticleDraft) {
    const answer = await saveArticle({ db: owner.db, userId: owner.userId }, draft);
    if ("refusal" in answer) throw new Error(answer.refusal.message);
    made.push(answer.id);
    return answer;
  }

  it("names the article and the list once it shows, and its old address too when it moves", async () => {
    const slug = `test-${randomUUID().slice(0, 8)}`;
    const draft = await saved(editorDraft(slug));
    expect(draft.pages).toEqual([]);
    const live = await saved(editorDraft(slug, { articleId: draft.id, state: "published" }));
    expect(live).toEqual({ id: draft.id, pages: [page(slug), LIST] });
    const moved = await saved(editorDraft(`${slug}-moved`, { articleId: draft.id, state: "published" }));
    expect(moved.pages).toEqual([page(`${slug}-moved`), page(slug), LIST]);
  });

  it("names it when it's taken off, and never again while it stays off", async () => {
    const slug = `test-${randomUUID().slice(0, 8)}`;
    const { id } = await saved(editorDraft(slug, { state: "published" }));
    expect((await saved(editorDraft(slug, { articleId: id, state: "archived" }))).pages).toEqual([page(slug), LIST]);
    expect((await saved(editorDraft(slug, { articleId: id, state: "draft" }))).pages).toEqual([]);
  });

  it("gives the database's refusal, and names nothing", async () => {
    const slug = `test-${randomUUID().slice(0, 8)}`;
    await saved(editorDraft(slug));
    const answer = await saveArticle({ db: owner.db, userId: owner.userId }, editorDraft(slug, { state: "published" }));
    expect(answer).toMatchObject({ refusal: { message: "article_slug_taken" } });
  });
});

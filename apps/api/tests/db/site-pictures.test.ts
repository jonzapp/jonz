import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { adminClient, signedInUser, visitor, type Actor } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { passSecondFactor } from "@/tests/support/mfa";

/**
 * The site's pictures and settings
 * (supabase/migrations/20270221090000_site_pictures_settings.sql): only the
 * owner uploads a picture, keeps it, replaces or deletes it, and saves the
 * settings; support reads them; a picture an article or the front door
 * shows can't be deleted; every change is in the audit log.
 */

const db = adminClient();
const BUCKET = "site-pictures";
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6364f8cf00000301010018dd8db40000000049454e44ae426082", "hex");
let owner: Actor;
let support: Actor;
let housemate: Actor;
const files: string[] = [];
const pictures: string[] = [];
const articles: string[] = [];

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
  if (articles.length) await db.from("articles").delete().in("id", articles.splice(0));
  if (pictures.length) await db.from("site_pictures").delete().in("id", pictures.splice(0));
  if (files.length) await db.storage.from(BUCKET).remove(files.splice(0));
  await db.from("site_settings").update({ settings: {} }).eq("id", true);
});

/** Puts a file in the site's bucket as someone; answers its path. */
async function upload(who: Actor): Promise<{ path: string; error: unknown }> {
  const path = `${randomUUID()}.png`;
  const { error } = await who.db.storage.from(BUCKET).upload(path, PNG, { contentType: "image/png" });
  if (!error) files.push(path);
  return { path, error };
}

/** Uploads a file as the owner and keeps it as a picture; answers its id and path. */
async function newPicture(name = "today on a phone"): Promise<{ id: string; path: string }> {
  const { path } = await upload(owner);
  const saved = await owner.db.rpc("save_site_picture", { p_id: null, p_path: path, p_name: name, p_alt: "", p_width: 1, p_height: 1 });
  expectOk(saved);
  const id = (saved.data as { id: string }).id;
  pictures.push(id);
  return { id, path };
}

describe("the site's pictures", () => {
  it("lets only the owner upload one, and keeps it once its file is there, with its size, in the audit log", async () => {
    expect((await upload(support)).error).not.toBeNull();
    expect((await upload(housemate)).error).not.toBeNull();
    const never = `${randomUUID()}.png`;
    expectRule(await owner.db.rpc("save_site_picture", { p_id: null, p_path: never, p_name: "x", p_alt: "", p_width: 1, p_height: 1 }), "picture_not_uploaded");

    const { id, path } = await newPicture();
    const { data: row } = await db.from("site_pictures").select("path, name, bytes, created_by").eq("id", id).single();
    expect(row).toEqual({ path, name: "today on a phone", bytes: PNG.byteLength, created_by: owner.userId });
    const { data: audit } = await db.from("admin_audit").select("action, actor").eq("target_id", id);
    expect(audit).toEqual([{ action: "picture.save", actor: owner.userId }]);
  });

  it("says which file a replacement put away, so the API can delete it", async () => {
    const { id, path } = await newPicture();
    const renamed = await owner.db.rpc("save_site_picture", { p_id: id, p_path: path, p_name: "Today", p_alt: "Today on a phone", p_width: 1, p_height: 1 });
    expect(renamed.data).toEqual({ id, replaced: null });
    const next = await upload(owner);
    const replaced = await owner.db.rpc("save_site_picture", { p_id: id, p_path: next.path, p_name: "Today", p_alt: "Today on a phone", p_width: 1, p_height: 1 });
    expect(replaced.data).toEqual({ id, replaced: path });
  });

  it("lists where each is used, and won't delete one an article or the front door shows", async () => {
    const used = await newPicture("used");
    const spare = await newPicture("spare");
    expectOk(await owner.db.rpc("save_site_settings", { p_settings: { doorPictures: { hero: used.id } } }));
    const slug = `test-${randomUUID().slice(0, 8)}`;
    const article = await owner.db.rpc("save_article", {
      p_id: null,
      p_slug: slug,
      p_title: "How do we share the hoovering?",
      p_name: "Sharing the hoovering",
      p_meta: "Who does it, and when",
      p_about: "A plain answer for a shared house.",
      p_topic: "sharing",
      p_body: `## The short answer\n\n<Figure picture="${used.id}" caption="" />`,
      p_state: "draft",
      p_written_on: "2026-12-12",
      p_shows_updated: false,
    });
    expectOk(article);
    articles.push(article.data as string);

    const page = await support.db.rpc("owner_pictures_page", { p_used: "yes" });
    expectOk(page);
    const mine = (page.data as { id: string; uses: unknown[] }[]).filter((p) => pictures.includes(p.id));
    expect(mine.map((p) => p.id)).toEqual([used.id]);
    expect(mine[0].uses).toEqual(expect.arrayContaining([{ kind: "door", slot: "hero" }, expect.objectContaining({ kind: "article", slug, state: "draft" })]));

    expectRule(await owner.db.rpc("delete_site_picture", { p_id: used.id }), "picture_in_use");
    const gone = await owner.db.rpc("delete_site_picture", { p_id: spare.id });
    expect(gone.data).toBe(spare.path);
    expect((await db.from("site_pictures").select("id").eq("id", spare.id)).data).toEqual([]);
  });

  it("gives support and everyone else nothing to change, and visitors nothing at all", async () => {
    const { id, path } = await newPicture();
    expectDenied(await support.db.rpc("save_site_picture", { p_id: id, p_path: path, p_name: "x", p_alt: "", p_width: 1, p_height: 1 }));
    expectDenied(await support.db.rpc("delete_site_picture", { p_id: id }));
    expectDenied(await housemate.db.rpc("owner_pictures_page", {}));
    expect((await housemate.db.from("site_pictures").select("id")).data).toEqual([]);
    expect((await visitor().from("site_pictures").select("id")).data ?? []).toEqual([]);
  });
});

describe("the site's settings", () => {
  it("are saved by the owner as one record, in the audit log, and read by support", async () => {
    const settings = { door: { en: { headline: "Fair shares, every week." } }, articlesLead: "Plain answers." };
    expectOk(await owner.db.rpc("save_site_settings", { p_settings: settings }));
    const read = await support.db.rpc("owner_site_settings");
    expect(read.data).toMatchObject({ settings });
    const { data: audit } = await db.from("admin_audit").select("action, after").eq("action", "site.settings").eq("actor", owner.userId);
    expect(audit).toHaveLength(1);

    expectDenied(await support.db.rpc("save_site_settings", { p_settings: {} }));
    expectDenied(await housemate.db.rpc("owner_site_settings"));
    expect((await visitor().from("site_settings").select("settings")).data ?? []).toEqual([]);
  });
});

import { randomUUID } from "node:crypto";

import { articleProblems } from "@app/core";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { adminClient, signedInUser, visitor, type Actor } from "@/tests/support/clients";
import { expectDenied, expectOk } from "@/tests/support/expect";
import { passSecondFactor } from "@/tests/support/mfa";

/**
 * The site's articles (docs/specs/articles.md): anyone reads the published
 * ones, the owner reads every one (for the admin pages), and nobody but the
 * server writes. The 13 written for the launch are in from the start, the
 * five chore charts one article since 13 December 2026 (so 9), and the
 * cleaning rota for UK readers waits as a draft for the owner. The guide's
 * pages share the table (guide.test.ts).
 */

const db = adminClient();
const draftSlug = `draft-${randomUUID().slice(0, 8)}`;
let owner: Actor;
let housemate: Actor;

const slugsOf = (rows: { slug: string }[] | null) => (rows ?? []).map((r) => r.slug);

// Each test's people are removed after it (tests/db/setup.ts), so each gets its own.
beforeEach(async () => {
  owner = await signedInUser("Owner");
  housemate = await signedInUser("Housemate");
  expectOk(await db.from("app_owners").insert({ user_id: owner.userId }));
  await passSecondFactor(owner);
});

beforeAll(async () => {
  expectOk(
    await db.from("pages").insert({
      slug: draftSlug,
      title: "A draft no one should read yet",
      name: "A draft",
      meta: "Not ready",
      about: "Still being written.",
      topic: "sharing",
      body: "Words.",
      written_on: "2026-12-12",
    }),
  );
});

afterAll(async () => {
  await db.from("pages").delete().eq("slug", draftSlug);
});

describe("the articles", () => {
  it("start with the 9 written for the launch, all published, and the cleaning rota waiting as a draft", async () => {
    const { data } = await db.from("pages").select("slug, state").eq("kind", "article").neq("slug", draftSlug);
    const published = data!.filter((r) => r.state === "published");
    expect(published).toHaveLength(9);
    expect(data!.filter((r) => r.state !== "published")).toEqual([{ slug: "cleaning-rota-for-a-shared-house", state: "draft" }]);
  });

  it("keep to the house's words, each heading a phone's line and each table a phone's width, so the draft can be published as it is", async () => {
    const { data } = await db.from("pages").select("slug, title, name, meta, about, body").eq("kind", "article").neq("slug", draftSlug);
    for (const article of data!) expect(articleProblems(article), article.slug).toEqual([]);
  });

  it("lead each chore chart's old address, one a size, to the one chore chart", async () => {
    for (const size of [2, 3, 4, 5, 6]) {
      const { data } = await visitor().from("pages").select("slug").contains("old_slugs", [`chore-chart-for-${size}-housemates`]);
      expect(data).toEqual([{ slug: "chore-chart-for-housemates" }]);
    }
  });

  it("show anyone, signed in or not, only what's published", async () => {
    for (const reader of [visitor(), housemate.db]) {
      const { data, error } = await reader.from("pages").select("slug").eq("kind", "article");
      expect(error).toBeNull();
      expect(slugsOf(data)).toHaveLength(9);
      expect(slugsOf(data)).not.toContain(draftSlug);
    }
  });

  it("show the owner every article, drafts too", async () => {
    const { data } = await owner.db.from("pages").select("slug");
    expect(slugsOf(data)).toContain(draftSlug);
  });

  it("can't be written by anyone but the server", async () => {
    for (const writer of [visitor(), housemate.db, owner.db]) {
      expectDenied(await writer.from("pages").update({ title: "Changed" }).eq("slug", "who-takes-the-bins-out"));
      expectDenied(await writer.from("pages").insert({ slug: `x-${randomUUID().slice(0, 6)}`, title: "x", name: "x", meta: "x", about: "x", topic: "sharing", body: "x", written_on: "2026-12-12" }));
    }
    const { data } = await db.from("pages").select("title").eq("slug", "who-takes-the-bins-out").single();
    expect(data!.title).not.toBe("Changed");
  });

  it("keep an address to its rules: small letters, numbers and hyphens", async () => {
    const res = await db.from("pages").insert({ slug: "Not An Address", title: "x", name: "x", meta: "x", about: "x", topic: "sharing", body: "x", written_on: "2026-12-12" });
    expect(res.error?.message).toMatch(/pages_slug_check/);
  });
});

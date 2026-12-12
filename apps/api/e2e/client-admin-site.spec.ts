import { expect, test, type Page } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, ownerInClient } from "./auth";
import { wordsFor } from "@app/core";

const words = wordsFor("en", "housemates");

// The owner's Site page in the Expo app's web build (docs/specs/owner-admin.md,
// "Site"): every article listed, a new one written on its three tabs, saved
// as a draft, published, taken off the site and deleted, each through the
// page's own calls. Who may do each, the audit log and old addresses are
// tests/db/article-admin.test.ts; the editor's states are the app's Jest.
//
// The laptop draws the site's own page beside the editor, from the same
// address. Here the site isn't served on the app's address, so the test
// checks the preview was kept; with SITE=1 (the site behind the same address,
// as jonz.app has it) it waits for the article in the frame too.
//
// With SHOTS=<folder> it also takes the PR's pictures there, Day and Night.
test.use({ baseURL: CLIENT_URL });

const TITLE = "How to share a fridge with housemates";
const SLUG = "how-to-share-a-fridge-with-housemates";

const made: string[] = [];
test.afterAll(async () => {
  await admin().from("articles").delete().eq("slug", SLUG);
  await cleanUp(made);
});

async function shoot(page: Page, name: string) {
  const folder = process.env.SHOTS;
  if (!folder) return;
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${folder}/${name}-${test.info().project.name}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

async function stateOf(): Promise<string | undefined> {
  const { data } = await admin().from("articles").select("state").eq("slug", SLUG).maybeSingle();
  return data?.state;
}

test("writes an article, publishes it, takes it off the site and deletes it", async ({ browser }) => {
  const context = await browser.newContext();
  const owner = await ownerInClient(context, "Glyn Owner");
  made.push(owner.id);
  const page = await context.newPage();
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;

  // Every article, the 13 the site began with among them.
  await page.goto("/admin/site");
  await expect(page.getByTestId("admin-site")).toBeVisible();
  await expect(page.getByTestId("articles-every").getByTestId("article-row-split-chores-fairly-with-housemates")).toBeVisible();
  await shoot(page, "site");

  // A new one: its address follows the title.
  await page.getByTestId("article-new").click();
  await expect(page.getByTestId("admin-article-new")).toBeVisible();
  await page.getByTestId("article-title").fill(TITLE);
  await page.getByTestId("article-body").fill("Give each person a shelf, and keep one for what's shared.\n\n## Labels\n\nPut a name on what's yours, and a day on what's open.");
  if (wide) {
    // The site's page beside it, made a moment after the typing stops.
    await expect.poll(async () => (await admin().from("article_previews").select("id").eq("created_by", owner.id)).data?.length ?? 0).toBeGreaterThan(0);
    if (process.env.SITE) {
      await expect(page.frameLocator('[data-testid="site-frame"] iframe').getByRole("heading", { name: TITLE })).toBeVisible();
    }
  }
  await shoot(page, "article-write");

  await page.getByTestId("article-tabs").getByRole("radio", { name: words("admin.article.tab.sharing") }).click();
  await page.getByTestId("article-name").fill("Sharing a fridge");
  await page.getByTestId("article-meta").fill("A shelf each, and labels.");
  await page.getByTestId("article-about").fill("A shelf each, one for what's shared, and a name and a day on everything: how housemates share a fridge without arguments.");
  await expect(page.getByTestId("article-search-result")).toContainText(`jonz.app › articles › ${SLUG}`);
  await shoot(page, "article-sharing");

  await page.getByTestId("article-tabs").getByRole("radio", { name: words("admin.article.tab.settings") }).click();
  await expect(page.getByTestId("article-slug")).toHaveValue(SLUG);
  await shoot(page, "article-settings");

  // Saved as a draft: it gets its own page, and isn't on the site.
  await page.getByTestId("article-save").click();
  await expect(page.getByTestId("admin-article")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/site\/articles\/[0-9a-f-]{36}$/);
  expect(await stateOf()).toBe("draft");

  // Published, then taken off the site.
  await page.getByTestId("article-publish").click();
  await expect.poll(stateOf).toBe("published");
  await expect(page.getByTestId("article-publish")).toHaveText(words("admin.article.publishChanges"));
  await page.getByTestId("article-tabs").getByRole("radio", { name: words("admin.article.tab.settings") }).click();
  await page.getByTestId("article-take-off").click();
  await expect.poll(stateOf).toBe("archived");

  // Off the site, it can go: after a second tap, back to the list without it.
  await page.getByTestId("article-delete").click();
  await page.getByTestId("article-delete-sheet").getByTestId("confirm").click();
  await expect(page.getByTestId("admin-site")).toBeVisible();
  await expect.poll(stateOf).toBeUndefined();
  await expect(page.getByTestId(`article-row-${SLUG}`)).toHaveCount(0);
  await context.close();
});

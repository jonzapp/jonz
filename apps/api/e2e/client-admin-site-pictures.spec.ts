import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, ownerInClient } from "./auth";

// The owner's Pictures and Site settings pages in the Expo app's web build
// (docs/specs/owner-admin.md, "Site"): a picture uploaded from a file, named
// and described, its line to copy, then put beside the front door's
// headline from Site settings with new words; and back as it was. Who may
// do each, what's in use and the audit log are tests/db/site-pictures.test.ts;
// the pages' states are the app's Jest.
//
// With SITE=1 (the site behind the same address, as jonz.app has it) the
// laptop also waits for the new headline and picture in the front door's
// frame. With SHOTS=<folder> it takes the PR's pictures there, Day and Night.
test.use({ baseURL: CLIENT_URL });

const FILE = path.resolve(__dirname, "../../site/public/site-assets/phones/today.webp");
const HEADLINE = "Fair shares, every week.";

const made: string[] = [];
let owner: string | null = null;
test.afterAll(async () => {
  const db = admin();
  if (owner) {
    const { data } = await db.from("site_pictures").select("id, path").eq("created_by", owner);
    if (data?.length) {
      await db.from("site_pictures").delete().in("id", data.map((p) => p.id));
      await db.storage.from("site-pictures").remove(data.map((p) => p.path));
    }
  }
  await db.from("site_settings").update({ settings: {} }).eq("id", true);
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

/** The owner's one picture, as saved. */
async function picture() {
  const { data } = await admin().from("site_pictures").select("id, name, alt").eq("created_by", owner!).maybeSingle();
  return data;
}

test("uploads a picture, describes it, and puts it and new words on the front door", async ({ browser }) => {
  const context = await browser.newContext();
  const signedIn = await ownerInClient(context, "Glyn Owner");
  owner = signedIn.id;
  made.push(signedIn.id);
  const page = await context.newPage();
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;

  // Pictures, from the Site page.
  await page.goto("/admin/site");
  await page.getByTestId("site-pictures").click();
  await expect(page.getByTestId("admin-pictures")).toBeVisible();

  // Uploaded from a file, named after it.
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("pictures-upload").click();
  await (await chooser).setFiles(FILE);
  await expect.poll(async () => (await picture())?.name).toBe("today");
  const { id } = (await picture())!;
  const row = page.getByTestId(`picture-row-${id}`);
  await expect(row).toBeVisible();

  // Opened (beside the list on a laptop, its own page on a phone), described and saved.
  await row.click();
  await expect(page.getByTestId("picture-figure")).toContainText(`<Figure picture="${id}" caption="" />`);
  await page.getByTestId("picture-alt").fill("Today on a phone: this week's Johns, two done");
  await shoot(page, "pictures");
  await page.getByTestId("picture-save").click();
  await expect.poll(async () => (await picture())?.alt).toBe("Today on a phone: this week's Johns, two done");

  // Site settings: a new headline, and the picture beside it.
  await page.goto("/admin/site/settings");
  await expect(page.getByTestId("admin-site-settings")).toBeVisible();
  await page.getByTestId("site-door-headline").fill(HEADLINE);
  await page.getByTestId("site-picture-hero").click();
  await page.getByTestId(`site-picture-hero-${id}`).click();
  await page.getByTestId("site-settings-save").click();
  await expect
    .poll(async () => (await admin().from("site_settings").select("settings").eq("id", true).single()).data?.settings)
    .toMatchObject({ door: { en: { headline: HEADLINE } }, doorPictures: { hero: id } });
  if (wide && process.env.SITE) {
    const door = page.frameLocator('[data-testid="site-frame"] iframe');
    await expect(door.getByRole("heading", { name: HEADLINE })).toBeVisible();
  }
  await shoot(page, "site-settings");

  // Used on the front door now, so it can't be deleted.
  await page.goto("/admin/site/pictures");
  await page.getByTestId(`picture-row-${id}`).click();
  await expect(page.getByTestId("picture-uses")).toContainText("Beside the headline");
  await expect(page.getByTestId("picture-delete")).toHaveCount(0);
  await context.close();
});

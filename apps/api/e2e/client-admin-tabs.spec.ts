import { expect, test, type Page } from "@playwright/test";

import { CLIENT_URL, cleanUp, ownerInClient } from "./auth";

// The owner's four tabs (docs/specs/owner-admin.md, "Four tabs by job"):
// Overview with the Audit log, Inbox with Deletions, Houses, and Send. On a
// phone a tab's other pages are a switch at the top; on a laptop the open
// tab unfolds its pages in the side list.
//
// With SHOTS=<folder> it also takes the PR's pictures there, Day and Night.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => {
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

test("four tabs, each with its pages inside", async ({ browser }) => {
  const context = await browser.newContext();
  const owner = await ownerInClient(context, "Glyn Owner");
  made.push(owner.id);
  const page = await context.newPage();
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;

  await page.goto("/admin/overview");
  await expect(page.getByTestId("admin-overview")).toBeVisible();
  if (wide) {
    for (const key of ["overview", "inbox", "houses", "send"]) await expect(page.getByTestId(`admin-group-${key}`)).toBeVisible();
    await expect(page.getByTestId("admin-group-records")).toHaveCount(0);
    // Every page shows under its tab, open or not; a tab named as a page is that page, not repeated.
    for (const key of ["audit", "deletions", "messages", "notices", "promotions"]) await expect(page.getByTestId(`admin-nav-${key}`)).toBeVisible();
    for (const key of ["overview", "inbox"]) await expect(page.getByTestId(`admin-nav-${key}`)).toHaveCount(0);
    // The fold button on its own line between the sign and the first tab, with its word, from the first frame.
    const rail = page.getByTestId("admin-rail");
    const fold = rail.getByRole("button", { name: "Fold the side bar" });
    await expect(fold).toBeVisible();
    // Drawn once the rail knows where it goes (its holder is clear until then).
    expect(await fold.evaluate((el) => getComputedStyle(el.parentElement!).opacity)).toBe("1");
    await expect(fold).toContainText("Fold");
    const brand = (await rail.getByText("Owner", { exact: true }).boundingBox())!;
    const first = (await page.getByTestId("admin-group-overview").boundingBox())!;
    const box = (await fold.boundingBox())!;
    expect(box.y).toBeGreaterThan(brand.y + brand.height - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(first.y + 1);
  } else {
    for (const key of ["overview", "inbox", "houses", "send"]) await expect(page.getByTestId(`admin-tab-${key}`)).toBeVisible();
    await expect(page.getByTestId("admin-tab-records")).toHaveCount(0);
    await expect(page.getByTestId("admin-switch").getByText("Audit log")).toBeVisible();
  }
  await shoot(page, "tabs-overview");

  // Deletions lives in the Inbox now.
  if (wide) await page.getByTestId("admin-group-inbox").click();
  else await page.getByTestId("admin-tab-inbox").click();
  await expect(page.getByTestId("admin-inbox")).toBeVisible();
  if (wide) await page.getByTestId("admin-nav-deletions").click();
  else await page.getByTestId("admin-switch").getByText("Deletions").click();
  await expect(page).toHaveURL(/\/admin\/deletions/);
  await shoot(page, "tabs-deletions");

  await page.goto("/admin/messages");
  if (wide) await expect(page.getByTestId("admin-nav-notices")).toBeVisible();
  else await expect(page.getByTestId("admin-switch").getByText("Notices")).toBeVisible();
  await shoot(page, "tabs-send");
  await context.close();
});

test("the owner's Ask Jonz stays open beside the page from page to page on a laptop", async ({ browser }, info) => {
  test.skip(info.project.name !== "laptop-chrome", "The chat docks beside the page from laptop width");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const owner = await ownerInClient(context, "Glyn Asks");
  made.push(owner.id);
  const page = await context.newPage();
  await page.goto("/admin/overview");
  await expect(page.getByTestId("admin-overview")).toBeVisible();
  const chat = page.getByTestId("owner-ask-panel");
  await page.getByTestId("owner-ask-open").filter({ visible: true }).last().click();
  await expect(chat).toBeVisible();
  // Each tab, and a page inside one: the chat stays beside whichever page is open (on a phone it covers the
  // page, and a chip that opens a page puts it away).
  await page.getByTestId("admin-group-houses").click();
  await expect(page).toHaveURL(/\/admin\/houses/);
  await expect(chat).toBeVisible();
  await shoot(page, "ask-stays-houses");
  await page.getByTestId("admin-nav-messages").click();
  await expect(page).toHaveURL(/\/admin\/messages/);
  await expect(chat).toBeVisible();
  await page.getByTestId("admin-group-overview").click();
  await expect(page).toHaveURL(/\/admin\/overview/);
  await expect(chat).toBeVisible();
  // Its own sparkles still close it.
  await page.getByTestId("owner-ask-open").filter({ visible: true }).last().click();
  await expect(chat).toBeHidden();
  await context.close();
});

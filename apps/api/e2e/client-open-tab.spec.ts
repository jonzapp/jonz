import { expect, test, type Locator, type Page } from "@playwright/test";

import { CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

// The open tab's icon sits in the hi-vis pill, which wraps the icon only, so nothing comes near its name: on a
// phone's tabs and on the laptop's rail, open or folded (docs/style/layout.md, "Navigation"). Folded, each place
// spans the rail: the 3pt line it replaced sat against "Settings", since the places were only as wide as that name.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

const RAIL_SLIM = 88;
/** A phone's tab and a folded place: the pill, then the name under it. */
const TAB = 64;
/** The least room between the pill and its name. */
const CLEAR = 4;

async function signedIn(page: Page, who: string) {
  const { userId, housemateIds } = await dealtHouseInClient(page.context(), who, "Flat 9", [
    { name: "Wipe the hob", preset: "kitchen" },
    { name: "Bins out", preset: "bins" },
  ]);
  made.push(userId, ...housemateIds);
}

/** Settings' tab: its pill (only the open tab has one) and its name. */
async function settings(where: Locator) {
  const tab = where.getByTestId("tab-you");
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(where.getByTestId("place-pill")).toHaveCount(1);
  const pill = (await tab.getByTestId("place-pill").boundingBox())!;
  const name = (await tab.getByText("Settings", { exact: true }).boundingBox())!;
  return { tab: (await tab.boundingBox())!, pill, name };
}

test("a phone's open tab has its icon in the pill, over its name and clear of it", async ({ page }, info) => {
  test.skip(info.project.name === "laptop-chrome" || info.project.name === "desktop-firefox", "A phone's tabs");
  await signedIn(page, "Ava Tabs");
  await page.goto("/you");
  const { tab, pill, name } = await settings(page.locator("body"));
  expect(tab.height).toBeGreaterThanOrEqual(TAB - 0.5);
  expect(name.y - (pill.y + pill.height)).toBeGreaterThanOrEqual(CLEAR - 0.5);
  // The pill is the tab's own: it starts inside the bar, under its top edge.
  expect(pill.y).toBeGreaterThan(tab.y);
});

test("the rail's open place has its icon in the pill, beside its name or over it folded, never touching it", async ({ page }, info) => {
  test.skip(info.project.name !== "laptop-chrome" && info.project.name !== "desktop-firefox", "The laptop's rail");
  await signedIn(page, "Ava Rail");
  await page.goto("/you");
  const rail = page.getByTestId("house-rail");

  // Open: the name starts past the pill.
  const open = await settings(rail);
  expect(open.name.x - (open.pill.x + open.pill.width)).toBeGreaterThanOrEqual(CLEAR - 0.5);

  // Folded: each place spans the rail, and the pill sits over its name.
  await page.keyboard.press("Control+b");
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeCloseTo(RAIL_SLIM, 0);
  for (const place of ["today", "week", "house", "you"]) {
    expect((await rail.getByTestId(`tab-${place}`).boundingBox())!.width).toBeGreaterThan(RAIL_SLIM - 2);
  }
  const folded = await settings(rail);
  expect(folded.name.y - (folded.pill.y + folded.pill.height)).toBeGreaterThanOrEqual(CLEAR - 0.5);
  await page.keyboard.press("Control+b");
});

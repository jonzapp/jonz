import { expect, test, type Page } from "@playwright/test";

import { CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

// The side bar down a laptop's left folds to its places' icons with their
// names under them, and unfolds again: the button on its own line under the
// house's name, or Ctrl B. It stays as it was left on this laptop, and the
// room it gives back goes to the page, so Today keeps two columns beside the
// chat on a 1280 laptop (docs/style/layout.md, "Navigation").
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

const RAIL = 232;
const RAIL_SLIM = 88;

/** The rail's width as drawn. */
async function railWidth(page: Page): Promise<number> {
  return (await page.getByTestId("house-rail").boundingBox())!.width;
}

test("the side bar folds and unfolds, by its button or Ctrl B, and stays as it was left", async ({ browser }, info) => {
  test.skip(info.project.name !== "laptop-chrome", "The side bar is the laptop's");
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const { userId } = await dealtHouseInClient(context, "Glyn Folds", "Glyn's folding house", [
    { name: "Bins and recycling out", preset: "bins" },
    { name: "Kitchen deep clean", preset: "kitchen" },
  ]);
  made.push(userId);
  const page = await context.newPage();
  await page.goto("/today");
  const rail = page.getByTestId("house-rail");
  await expect(rail.getByText("Glyn's folding house")).toBeVisible();
  expect(await railWidth(page)).toBeCloseTo(RAIL, 0);

  // Open, the button is on its own line between the house's name and Search, as wide as Search, its word and keys showing.
  const fold = rail.getByRole("button", { name: "Fold the side bar" });
  const name = (await rail.getByText("Glyn's folding house").boundingBox())!;
  const search = (await rail.getByTestId("rail-search").boundingBox())!;
  const open = (await fold.boundingBox())!;
  expect(open.y).toBeGreaterThan(name.y + name.height);
  expect(open.y + open.height).toBeLessThanOrEqual(search.y);
  expect(open.x).toBeCloseTo(search.x, 0);
  expect(open.width).toBeCloseTo(search.width, 0);
  await expect(fold).toContainText(/Fold\s*Ctrl B/);

  // Folded: the four places by icon and name, Search as its magnifier, the page in the room it gave back.
  await fold.click();
  await expect.poll(() => railWidth(page)).toBeCloseTo(RAIL_SLIM, 0);
  await expect(rail.getByText("Glyn's folding house")).toHaveCount(0);
  await expect(rail.getByRole("tab")).toHaveCount(4);
  await expect(rail.getByRole("tab", { name: "Today" })).toHaveAttribute("aria-selected", "true");
  await expect(rail.getByRole("button", { name: "Search" })).toBeVisible();
  const today = page.getByTestId("today-screen");
  expect((await today.boundingBox())!.x).toBeCloseTo(RAIL_SLIM, 0);

  // The same button, now the icon alone over the places' icons, its word gone.
  const unfold = rail.getByRole("button", { name: "Unfold the side bar" });
  const shut = (await unfold.boundingBox())!;
  const icon = (await rail.getByTestId("place-pill").boundingBox())!;
  expect(shut.width).toBeCloseTo(48, 0);
  expect(shut.x + shut.width / 2).toBeCloseTo(icon.x + icon.width / 2, 0);
  expect(shut.y + shut.height).toBeLessThan(icon.y);

  // Its name, and its keys, show under it for the mouse, over the page rather than cut off at the rail's edge
  // (once the mouse has moved since the click, as a tooltip waits for).
  await page.mouse.move(700, 400);
  await unfold.hover();
  const tip = rail.getByTestId("tooltip");
  // The name, then its keys beside it (two words side by side, so no space between them in the text).
  await expect(tip).toHaveText(/^Unfold the side bar\s*Ctrl B$/);
  const box = (await tip.boundingBox())!;
  // The tip lets the mouse through (pointer-events none); for this one look, it takes it, so the browser says what's on top.
  await tip.evaluate((el) => (el as HTMLElement).style.setProperty("pointer-events", "auto", "important"));
  const onTop = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid="tooltip"]') !== null,
    [box.x + box.width - 4, box.y + box.height / 2],
  );
  expect(onTop).toBe(true);
  await page.mouse.move(700, 400);

  // Room for both of Today's columns beside the chat on a 1280 laptop, which the open rail leaves no room for.
  await today.getByTestId("ask-jonz").click();
  await expect(page.getByTestId("ask-panel")).toBeVisible();
  await expect(today.getByTestId("column-side")).toBeVisible();
  await page.keyboard.press("Control+b");
  await expect.poll(() => railWidth(page)).toBeCloseTo(RAIL, 0);
  await expect(today.getByTestId("column-side")).toHaveCount(0);
  await page.keyboard.press("Control+b");
  await expect.poll(() => railWidth(page)).toBeCloseTo(RAIL_SLIM, 0);
  await today.getByTestId("ask-jonz").click();

  // Remembered on this laptop: folded after a reload, from the first frame.
  await page.reload();
  await expect(page.getByTestId("today-screen")).toBeVisible();
  expect(await railWidth(page)).toBeCloseTo(RAIL_SLIM, 0);

  // Ctrl B unfolds it; the button does too.
  await page.keyboard.press("Control+b");
  await expect.poll(() => railWidth(page)).toBeCloseTo(RAIL, 0);
  await expect(rail.getByText("Glyn's folding house")).toBeVisible();
  await rail.getByRole("button", { name: "Fold the side bar" }).click();
  await rail.getByRole("button", { name: "Unfold the side bar" }).click();
  await expect.poll(() => railWidth(page)).toBeCloseTo(RAIL, 0);

  // One button, open or folded, so the keyboard stays on it as the rail folds and unfolds.
  const button = rail.getByTestId("rail-fold");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => railWidth(page)).toBeCloseTo(RAIL_SLIM, 0);
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => railWidth(page)).toBeCloseTo(RAIL, 0);
  await expect(button).toBeFocused();
  await context.close();
});

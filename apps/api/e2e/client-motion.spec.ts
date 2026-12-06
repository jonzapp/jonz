import { expect, test, type Page } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";
import { rightNow } from "../tests/support/clock";

// How the app moves, with the device letting things move (every other spec
// asks for reduced motion, playwright.config.ts): the chat with Jonz slides
// in from the window's edge and pushes the page over, never covering it or
// drawing it laid out for the wrong room, and slides back off; the week's bar
// grows in from the left the first time it shows (docs/style/states.md, "Motion").
test.use({ baseURL: CLIENT_URL, reducedMotion: "no-preference" });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

/** One frame as the page drew it: the chat's room, the chat's leading edge, and the page's panel beside it. */
type Frame = { room: number | null; chat: number | null; side: number | null; sides: number };

/**
 * Every frame the page draws for `ms`, from now: where the chat and Today's
 * panel are. Started before the click, so the first frames are from before
 * anything moves.
 */
function watchTheChat(page: Page, ms: number): Promise<Frame[]> {
  return page.evaluate(
    (ms) =>
      new Promise<Frame[]>((resolve) => {
        const frames: Frame[] = [];
        const start = performance.now();
        const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? null;
        const frame = () => {
          const room = box('[data-testid="ask-panel-room"]');
          const side = box('[data-testid="today-screen"] [data-testid="column-side"]');
          frames.push({
            room: room?.width ?? null,
            chat: room?.left ?? null,
            side: side ? side.right : null,
            sides: document.querySelectorAll('[data-testid="today-screen"] [data-testid="column-side"]').length,
          });
          if (performance.now() - start < ms) requestAnimationFrame(frame);
          else resolve(frames);
        };
        requestAnimationFrame(frame);
      }),
    ms,
  );
}

/** The week's bar's width as drawn on each frame (its scale, 0 to 1) for `ms`, from when it's first drawn. */
function watchTheBar(page: Page, ms: number): Promise<number[]> {
  return page.evaluate(
    (ms) =>
      new Promise<number[]>((resolve) => {
        const scales: number[] = [];
        let first: number | null = null;
        const begun = performance.now();
        const frame = () => {
          const bar = document.querySelector('[data-testid="week-screen"] [data-testid="week-bar-grows"]');
          const now = performance.now();
          if (bar) {
            first ??= now;
            const transform = getComputedStyle(bar).transform;
            scales.push(transform === "none" ? 1 : new DOMMatrixReadOnly(transform).a);
          }
          // Up to 5s for the page to draw it, then `ms` of it.
          if ((first === null && now - begun < 5000) || (first !== null && now - first < ms)) requestAnimationFrame(frame);
          else resolve(scales);
        };
        requestAnimationFrame(frame);
      }),
    ms,
  );
}

const rising = (values: number[]) => values.every((value, i) => i === 0 || value >= values[i - 1] - 0.5);

test("the chat slides in and pushes the page over, and the week's bar grows in", async ({ browser }, info) => {
  test.skip(info.project.name !== "laptop-chrome", "The chat docks beside the page from laptop width");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  const { userId, houseId } = await dealtHouseInClient(context, "Glyn Moves", "Glyn's moving house", [
    { name: "Bins and recycling out", preset: "bins" },
    { name: "Kitchen deep clean", preset: "kitchen" },
    { name: "Wipe the hob", preset: "kitchen" },
  ]);
  made.push(userId);
  // One John done, so the week's bar has a part to grow.
  const { data: one } = await admin().from("assignments").select("id").eq("house_id", houseId).limit(1).single();
  await admin().from("assignments").update({ done_at: rightNow().toISOString() }).eq("id", one!.id);

  const page = await context.newPage();
  await page.goto("/today");
  const today = page.getByTestId("today-screen");
  await expect(today.getByTestId("column-side")).toBeVisible();

  // Opening: the chat's room grows from nothing to its width, and on every frame Today's panel sits right against
  // it, still in its two columns: pushed over, never covered, never laid out for the room it had a frame before.
  const opening = watchTheChat(page, 700);
  await today.getByTestId("ask-jonz").click();
  const opened = (await opening).filter((f) => f.room !== null);
  expect(opened.length).toBeGreaterThan(2);
  expect(opened.some((f) => f.room! > 0 && f.room! < 400)).toBe(true);
  expect(opened.at(-1)?.room).toBeCloseTo(400, 0);
  expect(rising(opened.map((f) => f.room!))).toBe(true);
  for (const f of opened) {
    expect(f.sides).toBe(1);
    expect(Math.abs((f.side ?? 0) - (f.chat ?? 0))).toBeLessThan(2);
  }

  // Closing: it slides back off the way it came, the page following it out, and is gone.
  const closing = watchTheChat(page, 700);
  await today.getByTestId("ask-jonz").click();
  const closed = await closing;
  const going = closed.filter((f) => f.room !== null);
  expect(going.some((f) => f.room! > 0 && f.room! < 400)).toBe(true);
  expect(rising(going.map((f) => -f.room!))).toBe(true);
  for (const f of going) expect(Math.abs((f.side ?? 0) - (f.chat ?? 0))).toBeLessThan(2);
  expect(closed.at(-1)?.room).toBeNull();
  await expect(page.getByTestId("ask-panel")).toHaveCount(0);

  // The week's bar, the first time Week shows: from nothing, growing to its full length.
  const growing = watchTheBar(page, 900);
  await page.getByTestId("tab-week").click();
  const scales = await growing;
  expect(scales.length).toBeGreaterThan(2);
  expect(scales[0]).toBeLessThan(0.5);
  expect(scales.at(-1)).toBeCloseTo(1, 2);
  expect(rising(scales.map((s) => s * 100))).toBe(true);
  await context.close();
});

import { wordsFor } from "@app/core";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { CLIENT_URL, cleanUp, dealtHouseInClient } from "./auth";

const words = wordsFor("en", "housemates");

// The icons at each end of every bar sit on the words' line (docs/style/layout.md, "The title bar"): back's chevron,
// the chat's clock, the sparkles, Help and every Close, on a page's bar, the chat's beside it, a sheet's top and the
// John panel's, so no bar's ends differ from another's.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

/** The words' line, GUTTER + INSET in from a bar's edge, where a card's words start. */
const WORDS_LINE = 32;

/** How far an icon's drawn line is from its strip's edge at that end, its stroke included. */
async function fromEdge(strip: Locator, icon: Locator, end: "start" | "end"): Promise<number> {
  const edge = (await strip.boundingBox())!;
  const line = await icon.locator("svg").first().evaluate((svg) => {
    const half = (Number(svg.getAttribute("stroke-width") ?? 2) * svg.getBoundingClientRect().width) / 24 / 2;
    const shapes = [...svg.querySelectorAll("path, circle, line, rect, polyline, polygon")].map((s) => s.getBoundingClientRect());
    return { left: Math.min(...shapes.map((r) => r.left)) - half, right: Math.max(...shapes.map((r) => r.right)) + half };
  });
  return end === "start" ? line.left - edge.x : edge.x + edge.width - line.right;
}

async function onWordsLine(strip: Locator, icon: Locator, end: "start" | "end") {
  expect(Math.abs((await fromEdge(strip, icon, end)) - WORDS_LINE)).toBeLessThan(2.5);
}

async function signedIn(page: Page, who: string) {
  const { userId, housemateIds } = await dealtHouseInClient(page.context(), who, "Flat 31", [
    { name: "Wipe the hob", preset: "kitchen" },
    { name: "Bins out", preset: "bins" },
  ]);
  made.push(userId, ...housemateIds);
}

test("a phone's bars and sheets have their end icons on the words' line", async ({ page }, info) => {
  test.skip(info.project.name === "laptop-chrome" || info.project.name === "desktop-firefox", "A phone's bars");
  await signedIn(page, "Ava Ends");
  await page.goto("/today");
  const today = page.getByTestId("today-screen").getByTestId("title-bar");
  await onWordsLine(today, today.getByTestId("ask-jonz"), "end");

  // A page with back: the chevron at one end, the sparkles at the other, each on the words' line.
  await page.goto("/house/wall");
  const wall = page.getByTestId("wall-screen").getByTestId("title-bar");
  await onWordsLine(wall, wall.getByTestId("back"), "start");
  await onWordsLine(wall, wall.getByTestId("ask-jonz"), "end");

  // A sheet's Close, on the same edge.
  await wall.getByTestId("help-button").click();
  const sheet = page.getByTestId("sheet-scroll").locator("xpath=..");
  await onWordsLine(sheet, sheet.getByTestId("sheet-close"), "end");
});

test("a laptop's bars, the chat's beside the page and the John panel have their end icons on the words' line", async ({ page }, info) => {
  test.skip(info.project.name !== "laptop-chrome", "The laptop's layout");
  await page.setViewportSize({ width: 1440, height: 900 });
  await signedIn(page, "Ben Ends");
  await page.goto("/you");
  const settings = page.getByTestId("you-screen").getByTestId("title-bar");
  await settings.getByTestId("ask-jonz").click();

  // The page's bar ends at the chat, its sparkles on the words' line there; the chat's bar runs clock to Close.
  const chat = page.getByTestId("ask-panel").getByTestId("title-bar");
  await onWordsLine(settings, settings.getByTestId("ask-jonz"), "end");
  await onWordsLine(chat, chat.getByTestId("chats-open"), "start");
  await onWordsLine(chat, chat.getByTestId("ask-close"), "end");

  // Your chats' back takes the clock's place, on the same edge, so nothing at the end moves.
  await chat.getByTestId("chats-open").click();
  await expect(chat.getByTestId("back")).toBeVisible();
  await onWordsLine(chat, chat.getByTestId("back"), "start");
  await chat.getByTestId("ask-close").click();

  // A John beside the John list: its panel's Close too.
  await page.goto("/house/johns");
  await page.getByRole("button", { name: /^Edit Wipe the hob, / }).click();
  const panel = page.getByTestId("john-panel");
  await expect(panel.getByRole("heading", { name: words("house.johns.edit", { name: "Wipe the hob" }) })).toBeVisible();
  await onWordsLine(panel, panel.getByTestId("side-panel-close"), "end");
});

import { ASSISTANTS, GOOGLE_LIMITED_USE, HELP_PAGE, LEGAL_COPY, MCP_ADDRESS, PRIVACY_POLICY, publicPages, publicUrl, TERMS, wordsFor } from "@app/core";
import { type BrowserContext, expect, test } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, dealtHouseInClient, undealtHouseInClient } from "./auth";

const words = wordsFor("en", "housemates");

// What the web app has beyond its screens, on the Expo app's web build: the
// pages anyone can open, the tab titles, the look, reminders, and the files a
// browser asks for to install it.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

test("privacy, the terms, help, and a link to nowhere, open for anyone", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("link", { name: words('door.signIn.privacy') }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByText(GOOGLE_LIMITED_USE)).toBeVisible();
  await expect(page).toHaveTitle("Privacy · Jonz");

  // Opened cold, as Google's, Microsoft's and the stores' reviewers will.
  await page.goto("/terms");
  await expect(page.getByText(TERMS.lead)).toBeVisible();
  await expect(page).toHaveTitle("Terms · Jonz");

  // Where the README and CONTRIBUTING send people with a problem or an idea.
  await page.goto("/help");
  await expect(page.getByText(HELP_PAGE.lead)).toBeVisible();
  await expect(page.getByRole("link", { name: HELP_PAGE.sections[1].links![0].label })).toHaveAttribute("href", "mailto:support@jonz.app");
  await expect(page).toHaveTitle("Help · Jonz");

  for (const path of ["/nowhere/at-all", "/_sitemap"]) {
    await page.goto(path);
    await expect(page.getByText(words('door.notFound.body'))).toBeVisible();
  }
  // Signed out there are no Johns to go back to, so it's the front door.
  await page.getByRole("link", { name: words('door.notFound.backToDoor') }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: words('door.signIn.privacy') })).toBeVisible();
});

test("the public pages read without JavaScript, each its own page with its words, as search engines and AI assistants read them", async ({ browser }) => {
  const reader = await browser.newContext({ baseURL: CLIENT_URL, javaScriptEnabled: false });
  const page = await reader.newPage();
  const pages = publicPages(words);
  for (const path of ["/", "/help", "/guide", "/guide/deal", "/articles", "/articles/split-chores-fairly-with-housemates"]) {
    const { title, markdown } = pages.find((p) => p.path === path)!;
    await page.goto(path);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(markdown.split("\n")[0].slice(2));
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", publicUrl(path));
    await expect(page.getByRole("link", { name: words("door.guide.helpLabel") })).toHaveAttribute("href", "/guide");
  }
  await page.goto("/guide/stake");
  await expect(page.getByText(/stakes \$20 a month/)).toBeVisible();
  // The app's own pages say what they need, and stay out of search results.
  await page.goto("/today");
  expect(await page.locator("body").innerText()).toContain("Jonz needs JavaScript.");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  // And the list for search engines to find them all.
  const sitemap = await page.request.get("/sitemap.xml");
  for (const { path } of pages) expect(await sitemap.text()).toContain(`<loc>${publicUrl(path)}</loc>`);
  expect(await (await page.request.get("/robots.txt")).text()).toContain("Sitemap: https://jonz.app/sitemap.xml");
  await reader.close();
});

test("with JavaScript the app draws a public page as ever, the written words never showing", async ({ page }) => {
  await page.goto("/guide");
  await expect(page.getByTestId("open-guide")).toBeVisible();
  await expect(page.getByText(words("door.guide.openLead"))).toBeVisible();
  await expect(page.locator("main.words")).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByTestId("front-door")).toBeVisible();
  await expect(page.locator("main.words")).toHaveCount(0);
});

test("a page to read lists its sections beside the words on a laptop, each jumping to its own", async ({ page }, info) => {
  test.skip(info.project.name !== "laptop-chrome", "The laptop's layout");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/privacy");
  const contents = page.getByTestId("legal-contents");
  await expect(contents.getByRole("heading", { name: LEGAL_COPY.contents })).toBeVisible();
  await expect(contents.getByRole("button")).toHaveCount(PRIVACY_POLICY.sections.length);
  // The list beside the words, the two sharing a top edge.
  const start = await page.getByTestId("legal-pair-start").boundingBox();
  const end = await page.getByTestId("legal-pair-end").boundingBox();
  expect(start?.y ?? 0).toBeCloseTo(end?.y ?? 1, 0);
  expect(end?.x ?? 0).toBeGreaterThan((start?.x ?? 0) + (start?.width ?? 0));
  const shots = process.env.SHOTS;
  for (const colorScheme of shots ? (["light", "dark"] as const) : []) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `${shots}/privacy-laptop-${colorScheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
  // The last heading is off the bottom until its row in the list jumps to it.
  const last = PRIVACY_POLICY.sections.at(-1)!.heading;
  const heading = page.getByTestId("legal-pair-end").getByRole("heading", { name: last, exact: true });
  await expect(heading).not.toBeInViewport();
  await contents.getByRole("button", { name: last, exact: true }).click();
  await expect(heading).toBeInViewport();
  await expect(page).toHaveURL(/\/privacy$/);
  // The list stays in view as the words scroll past it, its last row within reach though it's taller than the window.
  await expect(contents.getByRole("button", { name: last, exact: true })).toBeInViewport();
  const scrolled = await page.getByTestId("legal-pair-start").boundingBox();
  expect(scrolled?.y ?? 0).toBeGreaterThan(0);
  expect((scrolled?.y ?? 0) + (scrolled?.height ?? 0)).toBeLessThanOrEqual(900);

  for (const [path, sections] of [["/terms", TERMS.sections], ["/help", HELP_PAGE.sections]] as const) {
    await page.goto(path);
    await expect(page.getByTestId("legal-contents").getByRole("button")).toHaveCount(sections.length);
  }
  for (const colorScheme of shots ? (["light", "dark"] as const) : []) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `${shots}/help-laptop-${colorScheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });

  // A phone's width keeps the words alone.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText(HELP_PAGE.lead)).toBeVisible();
  await expect(page.getByTestId("legal-contents")).toHaveCount(0);

  // Help's Markdown: the steps to Claude numbered, the address with Copy, an email address as a link.
  const claude = page.getByRole("heading", { name: "ChatGPT", exact: true });
  await claude.scrollIntoViewIfNeeded();
  // One address to copy under each assistant's steps.
  await expect(page.getByTestId("reply-copy-value")).toHaveCount(ASSISTANTS.length);
  for (const copy of await page.getByTestId("reply-copy-value").all()) await expect(copy).toHaveText(MCP_ADDRESS);
  await expect(page.getByRole("link", { name: "support@jonz.app" }).first()).toHaveAttribute("href", "mailto:support@jonz.app");
  for (const colorScheme of shots ? (["light", "dark"] as const) : []) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `${shots}/help-phone-top-${colorScheme}.png` });
    await claude.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -80));
    await page.screenshot({ path: `${shots}/help-phone-claude-${colorScheme}.png` });
    await page.goto("/privacy");
    await page.getByRole("heading", { name: "What we keep", exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${shots}/privacy-phone-${colorScheme}.png` });
    await page.goto("/help");
  }
  await page.emulateMedia({ colorScheme: "light" });
});

test("installable: the manifest, its icons and the service worker are served", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const body = await manifest.json();
  expect(body.start_url).toBe("/today");
  for (const icon of body.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  const worker = await request.get("/sw.js");
  expect(worker.ok()).toBe(true);
  expect(await worker.text()).toContain("showNotification");
});

/** Someone who hasn't answered Today's offer of reminders on any device: their account's settings say so. */
async function notAnsweredReminders(userId: string) {
  const { error } = await admin().from("account_settings").update({ settings: { tourOfferAnswered: true } }).eq("user_id", userId);
  if (error) throw error;
}

/**
 * The browser's push service stood in for: subscribing hands back a made-up
 * endpoint, as a real one would, and the app saves it as the user's own.
 */
async function fakePush(context: BrowserContext) {
  await context.addInitScript(() => {
    let current: unknown = null;
    const subscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/e2e-device",
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/e2e-device", keys: { p256dh: "e2e-p256dh", auth: "e2e-auth" } }),
      unsubscribe: async () => {
        current = null;
        return true;
      },
    };
    const pushManager = {
      subscribe: async () => (current = subscription),
      getSubscription: async () => current,
    };
    const registration = { pushManager };
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register: async () => registration, getRegistration: async () => registration, ready: Promise.resolve(registration) },
      configurable: true,
    });
    Object.assign(window, { PushManager: function PushManager() {}, Notification: { requestPermission: async () => "granted" } });
  });
}

test("tab titles, the look, and reminders on this device", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "light" });
  await fakePush(context);
  const { userId } = await dealtHouseInClient(context, "Ava Web", "Flat 80", [{ name: "Bins out", preset: "bins" }]);
  made.push(userId);

  const page = await context.newPage();
  await page.goto("/today");
  await expect(page).toHaveTitle("Today · Jonz");
  await page.getByRole("tab", { name: words('common.section.week') }).click();
  await expect(page).toHaveTitle("This week · Jonz");
  await page.getByRole("tab", { name: words('common.section.house') }).click();
  await expect(page).toHaveTitle("House · Jonz");

  // Night, chosen on You, stays chosen on this device.
  await page.goto("/you");
  await expect(page).toHaveTitle("Settings · Jonz");
  const house = page.getByTestId("you-screen");
  const ground = () => house.evaluate((el) => getComputedStyle(el).backgroundColor);
  const day = await ground();
  await house.getByRole("radio", { name: words('common.look.dark') }).click();
  await expect(house.getByRole("radio", { name: words('common.look.dark') })).toBeChecked();
  await expect.poll(ground).not.toBe(day);
  const night = await ground();
  await page.reload();
  await expect(house.getByRole("radio", { name: words('common.look.dark') })).toBeChecked();
  expect(await ground()).toBe(night);
  await house.getByRole("radio", { name: words('common.look.system') }).click();
  await expect.poll(ground).toBe(day);

  // Reminders, from their row on You: on, saved as Ava's, then off again.
  const db = admin();
  const rows = async () => (await db.from("push_subscriptions").select("user_id, endpoint, p256dh, auth").eq("user_id", userId)).data;
  const remindersRow = house.getByTestId("to-reminders");
  await expect(remindersRow).toContainText(words('house.lower.off'));
  await remindersRow.click();
  // The sheet is a modal, outside the page.
  const reminders = page.getByTestId("reminders-sheet");
  await reminders.getByTestId("enable-push").click();
  await expect(reminders.getByText(words('house.reminders.turnedOn'))).toBeVisible();
  // What to send: each kind is a switch, on to start with, saved as soon as it's flipped.
  const deal = reminders.getByRole("switch", { name: words('house.notify.kind.deal') });
  await expect(deal).toBeChecked();
  await deal.click();
  await expect(deal).not.toBeChecked();
  await expect(reminders.getByText(words('house.notify.saved'))).toBeVisible();
  expect(await rows()).toEqual([
    { user_id: userId, endpoint: "https://fcm.googleapis.com/fcm/send/e2e-device", p256dh: "e2e-p256dh", auth: "e2e-auth" },
  ]);
  await reminders.getByTestId("sheet-close").click();
  await expect(reminders).toBeHidden();
  await expect(remindersRow).toContainText(words('house.lower.on'));
  await remindersRow.click();
  await reminders.getByRole("button", { name: words('house.reminders.off') }).click();
  await expect(reminders.getByTestId("enable-push")).toBeVisible();
  expect(await rows()).toEqual([]);

  await context.close();
});

test("Today offers reminders once, and a new house has them as a setup step", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "light" });
  await fakePush(context);
  const { userId } = await dealtHouseInClient(context, "Ava Offer", "Flat 81", [{ name: "Bins out", preset: "bins" }]);
  made.push(userId);
  const page = await context.newPage();
  // Someone who hasn't answered it yet (the sign-in says they have).
  await notAnsweredReminders(userId);
  await page.goto("/today");
  const offer = page.getByTestId("reminder-offer");
  await expect(offer).toContainText(words('house.reminders.offerTitle'));
  await offer.getByTestId("reminder-offer-yes").click();
  await expect(offer).toHaveCount(0);
  const db = admin();
  await expect.poll(async () => (await db.from("push_subscriptions").select("user_id").eq("user_id", userId)).data?.length).toBe(1);
  // Answered, it never comes back on this device, even with reminders off again.
  await db.from("push_subscriptions").delete().eq("user_id", userId);
  await page.reload();
  await expect(page.getByTestId("today-screen").getByTestId("next-up")).toBeVisible();
  await expect(page.getByTestId("reminder-offer")).toHaveCount(0);
  await context.close();

  // A new house: reminders are a step of its setup, not an offer beside it.
  const fresh = await browser.newContext({ colorScheme: "light" });
  await fakePush(fresh);
  const { userId: newId } = await undealtHouseInClient(fresh, "Fin Setup", "Flat 82", ["Bins out"]);
  made.push(newId);
  const setup = await fresh.newPage();
  await notAnsweredReminders(newId);
  await setup.goto("/today");
  const step = setup.getByTestId("setup-reminders");
  await expect(step).toContainText(words('today.nextUp.remindersMeta'));
  await expect(setup.getByTestId("reminder-offer")).toHaveCount(0);
  await step.click();
  await expect(step).toContainText(words('house.reminders.turnedOn'));
  await fresh.close();
});

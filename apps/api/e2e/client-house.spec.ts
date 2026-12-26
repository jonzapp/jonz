import { playsFor, wordsFor } from "@app/core";
import { expect, test, type Page } from "@playwright/test";

import { admin, CLIENT_URL, cleanUp, houseOf, signInToClient } from "./auth";
import { rightNow } from "../tests/support/clock";

const words = wordsFor("en", "housemates");

// The Expo app's web build: starting a house, joining one by its link or its
// code, and the house being caught up by the API as it comes into view.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

/**
 * The house you're in, by name: on a phone Today names no house, so ask
 * House, whose title bar does.
 */
async function expectHouseNamed(page: Page, name: string) {
  await page.getByRole("tab", { name: words('common.section.house') }).click();
  await expect(page).toHaveURL(/\/house$/);
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

/** Today asks /v1 to catch the house up as it opens; this is that call's answer. */
function caughtUp(page: Page) {
  return page.waitForResponse((r) => r.url().endsWith("/catch-up") && r.request().method() === "POST");
}

test("start a house, and land on it caught up", async ({ context, page }) => {
  made.push(await signInToClient(context, "Ava Client"));
  const name = `Flat ${rightNow().getTime() % 10_000}`;

  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole("link", { name: words('door.welcome.startInstead') }).click();
  await expect(page).toHaveURL(/\/house\/new$/);
  await expect(page.getByRole("heading", { name: words('door.newHouse.heading') })).toBeVisible();

  // Create with no name says so, rather than sitting pale.
  await page.getByTestId("create-house").click();
  await expect(page.getByText(words('door.newHouse.nameFirst'))).toBeVisible();
  // The name; the defaults are a line under it, and Change opens them.
  await page.getByLabel(words('door.welcome.name')).fill(name);
  await page.getByTestId("change-defaults").click();
  await page.getByTestId("house-week-starts").click();
  await page.getByRole("radio", { name: "Sunday" }).click();
  // Play for money? is its own yes or no, yes picked: this house keeps score in points.
  await expect(page.getByTestId("house-money-yes")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("house-money-no").click();
  const fresh = caughtUp(page);
  await page.getByTestId("create-house").click();

  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: words('common.title.today') })).toBeVisible();
  const answer = await fresh;
  expect(answer.status()).toBe(201);
  expect(await answer.json()).toEqual({ ticked: true });
  await expectHouseNamed(page, name);
  const { data: house } = await admin().from("houses").select("stake_minor, late_forfeit_minor, missed_forfeit_minor").eq("name", name).single();
  expect(house).toEqual({ stake_minor: 0, late_forfeit_minor: 0, missed_forfeit_minor: 0 });
});

test("a new house keeps the link that brought its starter, and how they said they found Jonz", async ({ context, page }) => {
  made.push(await signInToClient(context, "Fin Found"));
  const name = `Found ${rightNow().getTime() % 10_000}`;

  // The visit's first link is the one kept, however the starter goes on from it.
  await page.goto("/?ref=Poster&utm_source=Reddit&utm_campaign=move-in&code=secret");
  await expect(page).toHaveURL(/\/welcome/);
  await page.goto("/house/new");
  await page.getByLabel(words('door.welcome.name')).fill(name);
  // Optional, and starts unanswered.
  await expect(page.getByTestId("house-found")).toContainText(words('door.newHouse.foundPick'));
  await page.getByTestId("house-found").click();
  await page.getByRole("radio", { name: words('door.newHouse.found.reddit') }).click();
  await page.getByTestId("create-house").click();
  await expect(page).toHaveURL(/\/today$/);

  const { data: house } = await admin().from("houses").select("id").eq("name", name).single();
  const { data: source } = await admin().from("house_sources").select("*").eq("house_id", house!.id).single();
  expect(source).toMatchObject({
    ref: "poster",
    utm_source: "reddit",
    utm_medium: null,
    utm_campaign: "move-in",
    referrer_host: null,
    landing_path: "/",
    found_by: "reddit",
  });
});

test("a join link opens on the invite, signs you in on the spot, then joins", async ({ context, page }) => {
  const { ownerId, code } = await houseOf("Ben Owner", "Number 9");
  made.push(ownerId);

  // Signed out, the link opens on the invite: the house, what Jonz is, how many live there and what it plays for.
  await page.goto(`/join/${code}`);
  const invite = page.getByTestId("invite-first");
  await expect(invite.getByRole("heading", { name: "Number 9" })).toBeVisible();
  await expect(invite.getByText(words('door.join.what'))).toBeVisible();
  await expect(invite.getByText(words('door.join.livesHere', { people: 1 }))).toBeVisible();
  await expect(invite.getByTestId("join-stake")).toHaveText(
    playsFor({ currency: "GBP", stakeMinor: 2000, lateMinor: 100, missedMinor: 300 }, words),
  );
  // Its one button leads to signing in, right there, the house still named and the code kept.
  await invite.getByRole("button", { name: words('door.welcome.join') }).click();
  await expect(page.getByText(words('door.join.signInFor', { house: "Number 9" }))).toBeVisible();
  await page.route(/\/auth\/v1\/authorize/, (route) => route.fulfill({ status: 200, body: "Google" }));
  const authorize = page.waitForRequest(/\/auth\/v1\/authorize/);
  await page.getByRole("button", { name: words('door.signIn.google') }).click();
  expect(new URL((await authorize).url()).searchParams.get("redirect_to")).toBe(`${CLIENT_URL}/join/${code}`);

  // Back from Google (minted here), signed in on the same link.
  made.push(await signInToClient(context, "Cal Client"));
  const joiner = await context.newPage();
  await joiner.goto(`/join/${code}`);
  await expect(joiner.getByRole("heading", { name: "Number 9" })).toBeVisible();
  await expect(joiner.getByText(words('door.join.livesHere', { people: 1 }))).toBeVisible();
  const catching = caughtUp(joiner);
  await joiner.getByRole("button", { name: words('door.welcome.join') }).click();
  await expect(joiner).toHaveURL(/\/today$/);
  await expect(joiner.getByRole("heading", { name: words('common.title.today') })).toBeVisible();
  expect((await catching).status()).toBe(201);
  // Nothing is dealt yet: Today says who deals their first Johns.
  await expect(joiner.getByTestId("next-up")).toContainText(words('today.first.waiting', { admin: "Ben" }));
  await expectHouseNamed(joiner, "Number 9");
});

test("a join link that opens nothing says so before anyone signs in", async ({ page }) => {
  await page.goto("/join/ZZZZ2222");
  await expect(page.getByRole("heading", { name: words('door.join.badLink') })).toBeVisible();
  await expect(page.getByRole("button", { name: words('door.signIn.google') })).toHaveCount(0);
});

test("a code typed in joins too, however it's spelt", async ({ context, page }) => {
  const { ownerId, code } = await houseOf("Dee Owner", "The Loft");
  made.push(ownerId, await signInToClient(context, "Eli Client"));

  await page.goto("/welcome");
  await page.getByLabel(words('door.welcome.paste')).fill("NOPE");
  await page.getByRole("button", { name: words('door.welcome.open') }).click();
  await expect(page.getByText(words('door.welcome.badInvite'))).toBeVisible();

  await page.getByLabel(words('door.welcome.paste')).fill(`${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`);
  await page.getByRole("button", { name: words('door.welcome.open') }).click();
  await expect(page).toHaveURL(new RegExp(`/join/${code}$`));
  await expect(page.getByRole("heading", { name: "The Loft" })).toBeVisible();
});

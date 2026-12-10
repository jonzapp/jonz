import { sampleAgreement, wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { CLIENT_URL, cleanUp, signInToClient } from "./auth";
import { rightNow } from "../tests/support/clock";

const words = wordsFor("en", "housemates");

// The Expo app's web build: the free house rules maker at /tools/house-rules,
// open to anyone. Signed out, it writes the example house's rules and
// rewrites them as a choice changes; "Start this house" goes to sign-in, and
// once signed in, the new house starts with the rules' chores as its Johns.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

test("make house rules signed out, then start a house with their chores as its Johns", async ({ context, page }) => {
  const { chores } = sampleAgreement();
  await page.goto("/tools/house-rules");
  await expect(page.getByRole("heading", { name: words("door.rules.heading") })).toBeVisible();
  const rules = page.getByTestId("rules-doc");
  await expect(rules.getByText("Agreed by Alex, Sam and Jo.")).toBeVisible();

  await page.getByTestId("guest-nights").click();
  await page.getByRole("radio", { name: words("door.rules.guestNight.ask") }).click();
  await expect(rules.getByText("Ask everyone before a guest stays the night.")).toBeVisible();

  await page.getByTestId("start-split").click();
  await expect(page).toHaveURL(/\/signin\?next=%2Fhouse%2Fnew$/);

  made.push(await signInToClient(context, "Ada Rules"));
  await page.goto("/house/new");
  await expect(page.getByText(words("door.newHouse.fromRules", { n: chores.length }))).toBeVisible();
  await page.getByLabel(words("door.welcome.name")).fill(`Rules ${rightNow().getTime() % 10_000}`);
  await page.getByTestId("create-house").click();
  await expect(page).toHaveURL(/\/today$/);

  await page.goto("/house/johns");
  await expect(page.getByTestId("john-def")).toHaveCount(chores.length);
});

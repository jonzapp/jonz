import { sampleSplit, wordsFor } from "@app/core";
import { expect, test } from "@playwright/test";

import { CLIENT_URL, cleanUp, signInToClient } from "./auth";
import { rightNow } from "../tests/support/clock";

const words = wordsFor("en", "housemates");

// The Expo app's web build: the free chore split at /tools/chore-split, open
// to anyone. Signed out, it splits the example house; "Start this house" goes
// to sign-in, and once signed in, the new house starts with those chores as
// its John list.
test.use({ baseURL: CLIENT_URL });

const made: string[] = [];
test.afterAll(async () => cleanUp(made));

test("split the chores signed out, then start a house with them as its Johns", async ({ context, page }) => {
  const { people, chores } = sampleSplit();
  await page.goto("/tools/chore-split");
  await expect(page.getByRole("heading", { name: words("door.split.heading") })).toBeVisible();
  for (const person of people) await expect(page.getByTestId(`share-${person.id}`)).toBeVisible();

  await page.getByTestId("start-split").click();
  await expect(page).toHaveURL(/\/signin\?next=%2Fhouse%2Fnew$/);

  made.push(await signInToClient(context, "Ada Split"));
  await page.goto("/house/new");
  await expect(page.getByText(words("door.newHouse.fromSplit", { n: chores.length }))).toBeVisible();
  await page.getByLabel(words("door.welcome.name")).fill(`Split ${rightNow().getTime() % 10_000}`);
  await page.getByTestId("create-house").click();
  await expect(page).toHaveURL(/\/today$/);

  await page.goto("/house/johns");
  await expect(page.getByTestId("john-def")).toHaveCount(chores.length);
  await expect(page.getByText(chores[0].name, { exact: true })).toBeVisible();
});

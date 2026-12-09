// Scratch: selected-tab options for the picker. Never committed.
import { mkdirSync } from "node:fs";
import { test, type BrowserContext } from "@playwright/test";
import { CLIENT_URL, dealtHouseInClient, ownerInClient } from "./auth";

test.use({ baseURL: CLIENT_URL, actionTimeout: 8000 });
const OUT = process.env.SHOTS ?? "/tmp/sel/shots";
const VARIANTS = (process.env.VARIANTS ?? ",a,b,c").split(",");
const LOOKS = (process.env.LOOKS ?? "laptop-light,laptop-dark,phone-light,phone-dark").split(",");

type Shot = { name: string; path: string; folded?: boolean; device: "laptop" | "phone" };
const HOUSE: Shot[] = [
  { name: "open", path: "/you", device: "laptop" },
  { name: "slim", path: "/you", folded: true, device: "laptop" },
  { name: "slim-today", path: "/today", folded: true, device: "laptop" },
  { name: "tabs", path: "/you", device: "phone" },
];
const OWNER: Shot[] = [
  { name: "owner-open", path: "/admin/overview", device: "laptop" },
  { name: "owner-slim", path: "/admin/overview", folded: true, device: "laptop" },
];

async function shoot(context: BrowserContext, look: string, shots: Shot[]) {
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForTimeout(1500);
  for (const v of VARIANTS) {
    for (const s of shots) {
      const id = `${v || "now"}-${s.name}-${look.split("-")[1]}`;
      try {
        await page.evaluate(([v, folded]) => {
          if (v) localStorage.setItem("zzSel", v as string);
          else localStorage.removeItem("zzSel");
          localStorage.setItem("rail", folded ? "folded" : "open");
        }, [v, !!s.folded] as const);
        await page.goto(s.path);
        await page.waitForTimeout(3000);
        await page.mouse.move(700, 5);
        await page.screenshot({ path: `${OUT}/${id}.png`, fullPage: false });
      } catch (e) {
        console.log("ERR", id, (e as Error).message.split("\n")[0]);
      }
    }
  }
  await page.close();
}

test("selected tab shots", async ({ browser }) => {
  test.setTimeout(30 * 60_000);
  mkdirSync(OUT, { recursive: true });
  const ctx = (device: string, scheme: string) =>
    browser.newContext({
      viewport: device === "laptop" ? { width: 1440, height: 900 } : { width: 390, height: 844 },
      deviceScaleFactor: 2,
      colorScheme: scheme as "light" | "dark",
      timezoneId: "Europe/London",
      locale: "en-GB",
      baseURL: CLIENT_URL,
      reducedMotion: "reduce",
      isMobile: device === "phone",
      hasTouch: device === "phone",
    });
  // One house for every look: Alex in Maple Road with three housemates.
  const seed = await ctx("laptop", "light");
  const mates = await Promise.all(["Sam Lee", "Priya Lal", "Jo Marsh"].map(async (name) => ({ context: await browser.newContext(), name })));
  await dealtHouseInClient(seed, "Alex Reed", "Maple Road", [
    { name: "Bins and recycling out", preset: "bins" },
    { name: "Kitchen deep clean", preset: "kitchen" },
    { name: "Bathroom clean", preset: "bathroom" },
    { name: "Vacuum the stairs", preset: "floors" },
    { name: "Big shop", preset: "errands" },
    { name: "Water the plants" },
  ], mates);
  const sp = await seed.newPage();
  await sp.goto("/today");
  await sp.waitForTimeout(3000);
  const state = await seed.storageState();
  const owner = await ctx("laptop", "light");
  await ownerInClient(owner, "Owner Shots");
  const op = await owner.newPage();
  await op.goto("/admin/overview");
  await op.waitForTimeout(3000);
  const ownerState = await owner.storageState();
  for (const look of LOOKS) {
    const [device, scheme] = look.split("-");
    for (const [st, shots] of [[state, HOUSE], [ownerState, OWNER]] as const) {
      const list = shots.filter((s) => s.device === device);
      if (!list.length) continue;
      const c = await browser.newContext({
        storageState: st,
        viewport: device === "laptop" ? { width: 1440, height: 900 } : { width: 390, height: 844 },
        deviceScaleFactor: 2,
        colorScheme: scheme as "light" | "dark",
        timezoneId: "Europe/London",
        locale: "en-GB",
        baseURL: CLIENT_URL,
        reducedMotion: "reduce",
        isMobile: device === "phone",
        hasTouch: device === "phone",
      });
      await shoot(c, look, list);
      await c.close();
    }
  }
});

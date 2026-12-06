// Scratch: laptop rail options for the picker. Never committed.
import { mkdirSync, readFileSync } from "node:fs";
import { test, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { admin, CLIENT_URL, ownerInClient } from "./auth";

test.use({ baseURL: CLIENT_URL, actionTimeout: 8000 });
const OUT = process.env.SHOTS ?? "/tmp/rail/shots";
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const ids = JSON.parse(readFileSync("/tmp/rail/ids.json", "utf8"));
const VARIANTS = (process.env.VARIANTS ?? ",a,a-slim,b").split(",");
const SIZES: Record<string, [number, number]> = { laptop: [1440, 900], small: [1280, 800] };

async function entriesFor(userId: string): Promise<[string, string][]> {
  const { data } = await admin().auth.admin.getUserById(userId);
  const store = new Map<string, string>();
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: true, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) } },
  });
  const { error } = await client.auth.signInWithPassword({ email: data.user!.email!, password: "e2e-not-a-secret-password" });
  if (error) throw error;
  return [...store];
}

const visible = (p: Page, id: string) => p.locator(`[data-testid="${id}"]:not([aria-hidden="true"] *)`).last();

type Step = { name: string; path: string; act?: (p: Page) => Promise<unknown>; owner?: boolean };
const STEPS: Step[] = [
  { name: "today", path: "/today" },
  { name: "today-hover", path: "/today", act: async (p) => { await visible(p, "zz-fold").hover(); await p.waitForTimeout(900); } },
  { name: "week-chat", path: "/week", act: async (p) => { await visible(p, "ask-jonz").click(); await p.waitForTimeout(2500); } },
  { name: "house", path: "/house" },
  { name: "admin", path: "/admin/overview", owner: true },
];

async function shoot(context: BrowserContext, look: string, steps: Step[]) {
  const page = await context.newPage();
  for (const v of VARIANTS) {
    for (const step of steps) {
      if (step.name === "today-hover" && v !== "a" && v !== "a-slim") continue;
      const id = `${v || "now"}-${step.name}-${look}`;
      if (ONLY && !ONLY.test(id)) continue;
      try {
        if (!page.url().startsWith("http")) { await page.goto("/"); await page.waitForTimeout(1500); }
        await page.evaluate((v) => (v ? localStorage.setItem("zzRail", v) : localStorage.removeItem("zzRail")), v);
        await page.goto(step.path);
        await page.waitForTimeout(3500);
        await page.mouse.move(5, 895);
        if (step.act) { await step.act(page); await page.waitForTimeout(800); }
        await page.screenshot({ path: `${OUT}/${id}.png`, fullPage: false });
      } catch (e) {
        console.log("ERR", id, (e as Error).message.split("\n")[0]);
        await page.screenshot({ path: `${OUT}/${id}--err.png` }).catch(() => {});
      }
    }
  }
  await page.close();
}

test("rail shots", async ({ browser }) => {
  test.setTimeout(60 * 60_000);
  mkdirSync(OUT, { recursive: true });
  const entries = await entriesFor(ids.ids[Number(process.env.WHO ?? 0)]);
  const looks = (process.env.LOOKS ?? "laptop-light,laptop-dark,small-light,small-dark").split(",");
  for (const look of looks) {
    const [device, scheme] = look.split("-");
    const [width, height] = SIZES[device];
    const base = { viewport: { width, height }, deviceScaleFactor: 2, colorScheme: scheme as "light" | "dark", timezoneId: "Europe/London", locale: "en-GB", baseURL: CLIENT_URL, reducedMotion: "reduce" as const };
    const house = await browser.newContext(base);
    await house.addInitScript(({ origin, entries }) => {
      if (window.location.origin !== origin || sessionStorage.getItem("m")) return;
      for (const [k, v] of entries) localStorage.setItem(k, v);
      sessionStorage.setItem("m", "1");
    }, { origin: CLIENT_URL, entries });
    await shoot(house, look, STEPS.filter((s) => !s.owner));
    await house.close();
    if (process.env.NO_ADMIN) continue;
    const owner = await browser.newContext(base);
    await ownerInClient(owner, `Owner ${look}`);
    await shoot(owner, look, STEPS.filter((s) => s.owner));
    await owner.close();
  }
});

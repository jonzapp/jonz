// Draws every email Jonz sends into email-previews/, as a mail app would show
// it, with the pictures read from apps/client/public/email instead of
// jonz.app. Open the .html files in a browser, or pass --shots to also save
// phone-width screenshots in light and dark (the PR's pictures).
import { mkdirSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { resolve } from "node:path";

// @app/core imports its files without an extension, as its bundlers allow;
// Node asks for one, so try ".ts", then a folder's "index.ts" (the words),
// when a relative import has none, and reads the words' JSON as JSON.
register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(spec, ctx, next) {
      if (spec.startsWith(".") && !/\\.[a-z]+$/.test(spec)) {
        try { return await next(spec + ".ts", ctx); } catch {}
        try { return await next(spec + "/index.ts", ctx); } catch {}
      }
      return next(spec, ctx);
    }
    export async function load(url, ctx, next) {
      return url.endsWith(".json") ? next(url, { ...ctx, importAttributes: { type: "json" } }) : next(url, ctx);
    }`),
);
const { accountDeletedEmail, EMAIL_ASSETS, noticeEmail } = await import("../packages/core/src/email.ts");
const { monthReport, monthReportEmail } = await import("../packages/core/src/month-report.ts");
const { weekEmail } = await import("../packages/core/src/week-email.ts");

const OUT = "email-previews";
const local = `file://${resolve("apps/client/public/email")}`;

const EMAILS = {
  "account-deleted": accountDeletedEmail({ name: "Sam Okafor", deletedOn: "31 October 2026" }),
  "notice-status": noticeEmail({
    kind: "status",
    name: "Priya",
    title: "Jonz is off for 10 minutes on Sunday.",
    body: "We’re moving to a bigger computer, 02:00 to 02:10 UTC on 8 November. Nothing you’ve done is lost.",
    more: "The app won’t open for those 10 minutes, and no John goes late because of it.",
  }),
  "notice-offer": noticeEmail({
    kind: "offer",
    name: "Priya",
    title: "The Founding Pass is half price this week.",
    body: "One payment, every Pass feature, for good.",
    link: { label: "See the Pass", url: "https://jonz.app/house/pass" },
    unsubscribeUrl: "https://jonz.app/house/notifications",
  }),
  "notice-news": noticeEmail({
    kind: "news",
    name: "Priya",
    title: "Late fines can go to Splitwise now.",
    body: "Open Settle up on the House tab.",
    link: { label: "Show me", url: "https://jonz.app/house" },
    unsubscribeUrl: "https://jonz.app/house/notifications",
  }),
};

/** November 2026's five weeks, and a weekly John in each of them. */
const WEEKS = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"].map((day) => {
  const start = new Date(`${day}T00:00:00Z`);
  return { id: day, starts_on: day, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 7 * 86_400_000).toISOString() };
});
const john = (week, user_id, outcome = "done", covered_by = null) => ({
  id: `${week.id}-${user_id}`, week_id: week.id, user_id, name: "Bins", points: 2,
  due_at: new Date(Date.parse(week.starts_at) + 86_400_000).toISOString(),
  done_at: null, outcome, excused: false, covered_by,
});

/** November 2026 at Flat 3, as Priya reads it: five weeks, a late tick, a cover, and the month split. */
function sampleReport() {
  const johns = [
    ...WEEKS.map((w) => john(w, "priya")),
    ...WEEKS.map((w, i) => john(w, "sam", i === 1 ? "late" : i === 3 ? "covered" : "done", i === 3 ? "priya" : null)),
    ...WEEKS.slice(0, 4).map((w) => john(w, "ben")),
  ];
  const owed = new Map([["priya", 400], ["ben", 50], ["sam", -450]]);
  return monthReport({
    month: "2026-11",
    house: { name: "Flat 3", kind: "housemates", currency: "GBP", zone: "Europe/London" },
    record: { weeks: WEEKS, johns, shares: [], away: [], memberIds: ["priya", "sam", "ben"] },
    names: new Map([["priya", "Priya"], ["sam", "Sam Okafor"], ["ben", "Ben"]]),
    streaks: new Map([["priya", 6], ["sam", 0], ["ben", 3]]),
    parents: new Set(),
    money: { month: owed, stillOwed: owed },
    pocket: null,
  });
}

/** The same November in the Okafors' family, as Mum reads it: two kids, one away a week, and pocket money. */
function familyReport() {
  const johns = [...WEEKS.map((w) => john(w, "leo")), ...WEEKS.filter((_, i) => i !== 2).map((w, i) => john(w, "ada", i === 0 ? "late" : "done"))];
  return monthReport({
    month: "2026-11",
    house: { name: "The Okafors", kind: "family", currency: "GBP", zone: "Europe/London" },
    record: { weeks: WEEKS, johns, shares: [], away: [{ id: "trip", userId: "ada", startsOn: "2026-11-16", endsOn: "2026-11-22", note: null }], memberIds: ["mum", "leo", "ada"] },
    names: new Map([["mum", "Mum"], ["leo", "Leo"], ["ada", "Ada"]]),
    streaks: new Map([["mum", 0], ["leo", 9], ["ada", 2]]),
    parents: new Set(["mum"]),
    money: null,
    pocket: new Map([["leo", 250], ["ada", 150]]),
  });
}
EMAILS["month-report"] = monthReportEmail(sampleReport(), { userId: "priya", name: "Priya" });
EMAILS["month-report-fr"] = monthReportEmail(sampleReport(), { userId: "priya", name: "Priya", language: "fr" });
EMAILS["month-report-family"] = monthReportEmail(familyReport(), { userId: "mum", name: "Mum" });

/** Ben's Johns at Flat 3 for the week of Monday 28 December, and the bins he's on call for. */
const BENS_WEEK = {
  house: { name: "Flat 3", kind: "housemates" },
  weekStarts: 1,
  johns: [
    { name: "Hob", dueAt: new Date("2026-12-29T21:00:00Z") },
    { name: "Bathroom", dueAt: new Date("2027-01-02T18:00:00Z") },
    { name: "Hoover the stairs", dueAt: new Date("2027-01-03T21:00:00Z") },
  ],
  onCall: ["Bins"],
};
EMAILS["week"] = weekEmail(BENS_WEEK, { name: "Ben", zone: "Europe/London" });
EMAILS["week-fr"] = weekEmail(BENS_WEEK, { name: "Ben", language: "fr", zone: "Europe/London" });

mkdirSync(OUT, { recursive: true });
for (const [name, email] of Object.entries(EMAILS)) {
  writeFileSync(`${OUT}/${name}.html`, email.html.replaceAll(EMAIL_ASSETS, local));
  writeFileSync(`${OUT}/${name}.txt`, `Subject: ${email.subject}\nPreheader: ${email.preheader}\n\n${email.text}`);
}

if (process.argv.includes("--shots")) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  for (const scheme of ["light", "dark"]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme });
    for (const name of Object.keys(EMAILS)) {
      await page.goto(`file://${resolve(OUT, `${name}.html`)}`);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.screenshot({ path: `${OUT}/${name}-${scheme}.png`, fullPage: true });
    }
    await page.close();
  }
  await browser.close();
}
console.log(`Wrote ${Object.keys(EMAILS).length} emails to ${OUT}/`);

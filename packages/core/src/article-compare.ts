/**
 * Jonz beside the apps people already find when they look for a way to
 * share housework: Flatastic, Sweepy and Tody. Honest and dated: what each
 * one is best for, its price and where it runs, as their own store listings
 * said on the day it was checked, and where each of the others is the better
 * choice. Check it again each month, and change the date when anything in it
 * changes.
 */
import type { LegalSection } from "./legal";
import { ARTICLE_SLUGS, longDay, type Article, type ArticleFacts } from "./articles";
import { START_HOUSE } from "./article-sharing";
import { openGuidePath } from "./how-it-works";

/** When the other apps' listings were last read: change it when you check them again. */
const CHECKED_ON = "2026-12-12";
const CHECKED = longDay(CHECKED_ON);

const SOURCES = {
  flatasticStore: "https://apps.apple.com/us/app/id840810742",
  flatasticPlay: "https://play.google.com/store/apps/details?id=com.flatastic.app",
  flatasticPremium: "https://www.flatastic-app.com/en/premium/",
  sweepyStore: "https://apps.apple.com/us/app/id1498897320",
  sweepyPlay: "https://play.google.com/store/apps/developer?id=Appsent",
  todyStore: "https://apps.apple.com/us/app/-/id595339588",
  todyReview: "https://www.itechguides.com/products/tody/",
} as const;

export function compareArticle(facts: ArticleFacts): Article {
  return {
    slug: ARTICLE_SLUGS.compare,
    group: "compare",
    title: "Jonz compared with Flatastic, Sweepy and Tody",
    about: `Four apps for sharing housework side by side: what each is best for, what it costs and where it runs. Checked ${CHECKED}.`,
    name: "Compared with other apps",
    meta: "Flatastic, Sweepy and Tody",
    on: CHECKED_ON,
    updated: `Checked ${CHECKED}`,
    lead: "Flatastic suits a flat share that wants chores, a shopping list and shared costs in one app. Sweepy and Tody suit a home that wants a cleaning schedule room by room. Jonz suits housemates who want the chores dealt out fairly each week and checked by each other. We make Jonz, so read this knowing that; we've tried to say plainly where each of the others is the better choice.",
    sections: compareSections(facts),
  };
}

function compareSections(facts: ArticleFacts): LegalSection[] {
  return [
    {
      heading: "At a glance",
      body: `- **Jonz:** for housemates who want chores shared fairly and checked. Free, or House Pass ${facts.passYearly} a year for the whole house. Any phone or computer, in the browser.
- **Flatastic:** for a flat share that wants chores, shopping and costs in one place. Free with ads, or Premium for everyone $34.99 a year. iPhone and Android.
- **Sweepy:** for a cleaning schedule for each room and person. Free to download, or Premium $19.99 a year or $3.99 a month. iPhone and Android.
- **Tody:** for cleaning when a room needs it, not on a set day. Free to download, with plans for a household from $24.99. iPhone and Android.`,
    },
    {
      heading: "Jonz",
      body: `Jonz deals a house's chores out every week by effort points and by who has done least so far, so everyone ends up doing about the same. Housemates tick what they did and can question each other's ticks, and people who are away are left out and catch up later. With the House Pass a house can put a little money on it (the Stake), add photo proof and get a monthly report.

**Where it falls short:** no shopping list and no shared expenses (it copies the month's money to Splitwise instead), and no App Store or Google Play app yet: it runs in the browser and can be added to the home screen.`,
      links: [START_HOUSE, { label: "How Jonz deals the jobs out", href: openGuidePath("deal") }],
    },
    {
      heading: "Flatastic",
      body: `Flatastic covers the whole flat share: a chore plan with turns, repeats and reminders, a shared shopping list, shared expenses and a pinboard. Premium removes the ads and adds a chore history, notes and more shopping lists; one person can have it ($1.99 a month or $18.49 a year) or the whole flat ($6.49 a month or $34.99 a year).

**Choose it if** you want chores, shopping and bills in one app and turns are fair enough for your house.`,
    },
    {
      heading: "Sweepy",
      body: `Sweepy builds a cleaning schedule room by room, shows how clean each room is, and splits the jobs between the people in a home, each with a daily list. It has a leaderboard you can turn off, and coins for finishing jobs that buy things for a virtual home. Premium is $19.99 a year or $3.99 a month, with a short free trial.

**Choose it if** you want a detailed cleaning schedule, especially as a couple or a family.`,
    },
    {
      heading: "Tody",
      body: `Tody schedules each job by when it's needed rather than on a set day, showing which rooms are getting dirty. Everyone in a household can check in to claim the jobs they did, and FairShare helps a household agree how to share them. Premium for one person is $9.99; household plans run from $24.99 (two people) to $79.99, and a review lists them as yearly.

**Choose it if** you'd rather clean by need than by a weekly list.`,
    },
    {
      heading: "Which to choose",
      body: `- **Chores, shopping and bills in one place:** Flatastic.
- **A cleaning schedule room by room:** Sweepy or Tody.
- **Chores dealt out fairly each week in a house of housemates, with a way to check them:** Jonz.`,
    },
    {
      heading: "How we compared",
      body: `On ${CHECKED} we read each app's US App Store listing and Google Play listing, Flatastic's own Premium page, and iTechGuides' review for Tody's plans. Prices are the US stores' before tax, and they change; check the store before you buy. We haven't counted features each app only mentions in reviews. If something here is wrong or out of date, email [support@jonz.app](mailto:support@jonz.app) and we'll fix it.

- [Flatastic on the App Store](${SOURCES.flatasticStore}), [on Google Play](${SOURCES.flatasticPlay}) and [Flatastic Premium](${SOURCES.flatasticPremium})
- [Sweepy on the App Store](${SOURCES.sweepyStore}) and [on Google Play](${SOURCES.sweepyPlay})
- [Tody on the App Store](${SOURCES.todyStore}) and [iTechGuides on Tody](${SOURCES.todyReview})`,
    },
  ];
}

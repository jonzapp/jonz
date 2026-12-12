/**
 * The how-to articles on sharing the work itself: splitting chores fairly,
 * what needs doing, the bins, and people who are away. Each answers its
 * question in its lead, gives advice that works with a whiteboard as well
 * as with Jonz, and ends with how Jonz does it.
 */
import type { LegalSection } from "./legal";
import { ARTICLE_SLUGS, articlePath, chartSlug, writtenOn, type Article } from "./articles";
import { signInPath } from "./auth-paths";
import { CHORE_SPLIT_PATH } from "./chore-split";
import { DOOR } from "./front-door";
import { HOUSE_RULES_PATH } from "./house-rules-maker";
import { openGuidePath } from "./how-it-works";

/** The day these were written. */
const WRITTEN_ON = "2026-12-12";
const WRITTEN = writtenOn(WRITTEN_ON);

/** The way into a new house, as the front door's Start your house. */
export const START_HOUSE = { label: "Start a house in Jonz, free", href: signInPath(DOOR.start) };

const SPLIT_TOOL = { label: "The free fair chore split, with no sign-in", href: CHORE_SPLIT_PATH };

const POINTS_SCALE = "1 point is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour";

function splitFairly(): Article {
  return {
    slug: ARTICLE_SLUGS.splitFairly,
    group: "sharing",
    title: "How to split chores fairly with housemates",
    about: "Five steps for any shared house or roommates: list the jobs, weigh them, share them by effort, check them and adjust.",
    name: "Split chores fairly",
    meta: "Five steps for any shared house",
    on: WRITTEN_ON,
    updated: WRITTEN,
    lead: "To split chores fairly with housemates or roommates, list every job, give each one points for how much effort it takes, and share them out so that everyone does about the same number of points, not the same number of jobs. Then make it easy to see what's done, and look at it again after a month. It works on a whiteboard as well as in an app.",
    sections: splitFairlySections(),
  };
}

function splitFairlySections(): LegalSection[] {
  return [
    {
      heading: "List every job",
      body: `Walk round the house together and write down everything that needs doing, and how often: wiping the kitchen, cleaning the bathroom, vacuuming, the bins and recycling, the fridge, buying toilet paper and cleaning supplies.

The small jobs start the most arguments. If the bins aren't on the list, they're nobody's job, and in practice they become the tidiest person's job. Agree how often each one comes round: some every week, some every two weeks, and some only when they're needed, like the kitchen bin when it's full.`,
      links: [{ label: "A cleaning checklist for a shared house", href: articlePath(ARTICLE_SLUGS.checklist) }],
    },
    {
      heading: "Weigh each job by effort",
      body: `Splitting by the number of jobs isn't fair: cleaning the bathroom takes much longer than putting the bins out. Give each job points for its effort instead. A simple scale: ${POINTS_SCALE}.

| Job | When | Points |
| --- | --- | --- |
| Bins and recycling out | Every week | 1 |
| Kitchen wipe-down | Every week | 2 |
| Vacuum and mop | Every week | 3 |
| Bathroom clean | Every week | 4 |
| Kitchen deep clean | Every 2 weeks | 5 |

Agree the points together, once. Most arguments about chores are really about effort, and this settles them before they start.`,
    },
    {
      heading: "Share by points, not by job",
      body: `There are two fair ways to share the list:

- **Take turns.** Every job goes round everyone in the same order. It's simple and easy to check, but a heavy job can land on the same person in a busy week, and with an odd number of people some jobs keep landing on the same one.
- **Balance the points.** Each week, each job goes to whoever has done the fewest points so far. Some weeks are lighter than others, but over a month everyone ends up within a few points of each other.

Either way, don't give anyone the same job every week unless they want it. People stop noticing what they always do, and stop knowing how long everyone else's jobs take.`,
      links: [SPLIT_TOOL, { label: "Chore charts for 2 to 6 housemates", href: articlePath(chartSlug(4)) }],
    },
    {
      heading: "Make done easy to see",
      body: `A job isn't done until the others can see it's done. A tick on a whiteboard or in the group chat works, and a photo settles the jobs people argue about.

Agree what done means for the big ones: a clean bathroom is the toilet, sink, shower, mirror and floor, with the bin emptied. If someone thinks a tick wasn't earned, talk about that job, not about the person.`,
    },
    {
      heading: "Plan for busy and away weeks",
      body: `People go home for the holidays, work nights and have exams. Leave someone out of the jobs while they're away, and have them make up their share a little each week when they're back, rather than all at once. Let people swap a job for a week, as long as they ask first.`,
      links: [{ label: "Fair chores when a housemate is away or works odd hours", href: articlePath(ARTICLE_SLUGS.away) }],
    },
    {
      heading: "Look at it again after a month",
      body: `After four weeks, add up everyone's points. If one person is well ahead, something on the list is wrong: a job's points, or how often it comes round. Change the list, not the person. Agree the rest of the house's rules (guests, bills, quiet hours) at the same time.`,
      links: [{ label: "The free house rules maker", href: HOUSE_RULES_PATH }],
    },
    {
      heading: "Doing it in Jonz",
      body: `Jonz does all of this for a house. Each week it deals the jobs out by points and by who's behind, reminds everyone, lets housemates question a tick, and leaves people out while they're away. Running a house is free. In Jonz a chore is called a John.`,
      links: [START_HOUSE, { label: "How Jonz deals the jobs out each week", href: openGuidePath("deal") }],
    },
  ];
}

function checklist(): Article {
  return {
    slug: ARTICLE_SLUGS.checklist,
    group: "sharing",
    title: "A cleaning checklist for a shared house",
    about: "What needs doing in a shared house, room by room, how often, and how much effort each job is.",
    name: "Cleaning checklist",
    meta: "Each room's jobs, and how often",
    on: WRITTEN_ON,
    updated: WRITTEN,
    lead: `Most shared houses need the same dozen or so jobs. Here they are by room, with how often each usually needs doing and its effort in points (${POINTS_SCALE}), so you can share them out fairly. A house of five or more usually needs the kitchen wiped twice a week.`,
    sections: checklistSections(),
  };
}

function checklistSections(): LegalSection[] {
  return [
    {
      heading: "Kitchen",
      body: `| Job | When | Points |
| --- | --- | --- |
| Wipe the counters, hob, sink and table | Every week, twice in a big house | 2 |
| Deep clean: oven, microwave, cupboard fronts and the floor | Every 2 weeks | 5 |
| Clear out the fridge | Every 2 weeks | 2 |
| Empty the kitchen bin | When it's full | 1 |

Washing up is better as a rule than a job: everyone washes their own dishes the same day.`,
    },
    {
      heading: "Bathroom",
      body: `| Job | When | Points |
| --- | --- | --- |
| Clean the toilet, sink, shower, mirror and floor, and empty the bin | Every week | 4 |
| Wash the bath mat and shower curtain | Every 4 weeks | 2 |

A house with two bathrooms has two of these: share each between the people who use it.`,
    },
    {
      heading: "Floors and shared rooms",
      body: `| Job | When | Points |
| --- | --- | --- |
| Vacuum and mop the kitchen, living room and hall | Every week | 3 |
| Tidy and dust the living room | Every week | 2 |
| Stairs and hallway | Every 2 weeks | 2 |`,
    },
    {
      heading: "Bins and supplies",
      body: `| Job | When | Points |
| --- | --- | --- |
| Put the bins and recycling out the night before collection | Every week | 1 |
| Buy toilet paper, dish soap and cleaning supplies | Every 2 weeks | 1 |

Supplies are easiest from a kitty everyone puts the same into, so whoever buys them isn't out of pocket.`,
      links: [{ label: "Who takes the bins out?", href: articlePath(ARTICLE_SLUGS.bins) }],
    },
    {
      heading: "Make it yours",
      body: `Start from this list, then cross out what your house doesn't have and add what it does: a garden, a balcony, a pet. Keep personal things off it: your own room, laundry and sheets are each person's own.

Then share it out by points, so that whoever cleans the bathroom isn't also doing the deep clean that week.`,
      links: [SPLIT_TOOL, { label: "How to split chores fairly with housemates", href: articlePath(ARTICLE_SLUGS.splitFairly) }],
    },
    {
      heading: "Doing it in Jonz",
      body: "When you start a house, Jonz can set up a list like this one for you, or you describe your house and it suggests one. Each job has its points and how often it comes round, and the deal shares it out every week.",
      links: [START_HOUSE],
    },
  ];
}

function bins(): Article {
  return {
    slug: ARTICLE_SLUGS.bins,
    group: "sharing",
    title: "Who takes the bins out? Sharing jobs that come up when they're needed",
    about: "The kitchen bin, the recycling and other jobs with no set day, and a fair way to share them between housemates.",
    name: "Who takes the bins out",
    meta: "Jobs with no set day",
    on: WRITTEN_ON,
    updated: WRITTEN,
    lead: "Put one person on call for the kitchen bin each week, and count being on call as a job like any other. Jobs with no set day, like a bin that fills twice one week and not at all the next, cause more arguments than the big jobs, because \"whoever notices\" always ends up being the same person.",
    sections: [
      {
        heading: "Why \"whoever notices\" fails",
        body: "The tidiest person notices first, so they do it every time, and then resent it. The others honestly don't see it. Nobody is being lazy on purpose, but the work lands on one person.",
      },
      {
        heading: "Put someone on call each week",
        body: `One person is on call for the bin each week. Anyone who sees it's full tells them, and they have a few hours to take it out. Next week it's someone else's turn.

Count it like any other job. If the bin fills about three times a week, being on call is worth three small jobs, so whoever is on call gets a little less of the rest that week.`,
      },
      {
        heading: "Bin day is a different job",
        body: "Putting the bins and recycling out for collection does have a day. Put it on the list as a weekly job, due the night before collection, and share it like the others. Bringing the bins back in can be part of the same job.",
      },
      {
        heading: "Agree what full means",
        body: `Most bin arguments are about when, not who. Agree it once:

- Full is when the lid won't close, or when it smells.
- Tie the bag and put a new one in.
- Rinse and flatten what goes in the recycling.`,
      },
      {
        heading: "Doing it in Jonz",
        body: "In Jonz these are on-call Johns. Each week one person is on call for each. Anyone can flag that it needs doing, and whoever is on call has a set number of hours to do it. It counts toward their fair share like any other John, and after a few weeks Jonz counts how often it really comes up.",
        links: [START_HOUSE, { label: "How on-call Johns work", href: openGuidePath("on_call") }],
      },
    ],
  };
}

function away(): Article {
  return {
    slug: ARTICLE_SLUGS.away,
    group: "sharing",
    title: "Fair chores when a housemate is away or works odd hours",
    about: "Holidays, night shifts and exams: how to keep a chore split fair when people aren't always home.",
    name: "When someone is away",
    meta: "Holidays, night shifts and exams",
    on: WRITTEN_ON,
    updated: WRITTEN,
    lead: "When a housemate is away, leave them out of that week's jobs, and have them make up their share a little at a time once they're back. The house still needed cleaning while they were gone, but nobody wants a pile of jobs on their first day home.",
    sections: [
      {
        heading: "Leave out whoever is away",
        body: "Ask everyone to say when they'll be away, before the week's jobs are shared out. Nobody gets a job that's due on a day they're not there, and nobody else is left covering a job that was never going to get done.",
      },
      {
        heading: "Make it up a little at a time",
        body: `Someone back from two weeks away has done two weeks less than everyone else. Fair is that they catch up, but gradually: a little more than usual each week until they're level, never double.

Some houses let short trips go and only count longer ones. Agree which, once, so it isn't argued each time.`,
      },
      {
        heading: "Night shifts and odd hours",
        body: "Give each job a day and a time, and let people say which days suit them and which jobs they'd rather do. A job due at nine in the evening is no good to someone who works nights, and someone who's home in the daytime may be glad to take the jobs that need doing then.",
      },
      {
        heading: "Swaps for a busy week",
        body: "Let anyone ask to swap one of their jobs for one of someone else's that week. Nothing changes until the other person says yes, so nobody finds a job they didn't agree to.",
      },
      {
        heading: "Exams and hard weeks",
        body: "Agree a lighter week out loud, made up later, rather than jobs being quietly skipped. Skipped jobs are what make housemates resent each other; an agreed lighter week isn't.",
        links: [{ label: "How to split chores fairly with housemates", href: articlePath(ARTICLE_SLUGS.splitFairly) }],
      },
      {
        heading: "Doing it in Jonz",
        body: "In Jonz you book time away on the Time away page, and you're left out of the deal on those days. Your share for them is made up when you're back, a little each week, in full or in part as the house's rules say. Everyone can set the days that suit them, their best time and the Johns they'd rather do, and anyone can offer a swap.",
        links: [START_HOUSE, { label: "How time away works", href: openGuidePath("time_away") }],
      },
    ],
  };
}

export function sharingArticles(): Article[] {
  return [splitFairly(), checklist(), bins(), away()];
}

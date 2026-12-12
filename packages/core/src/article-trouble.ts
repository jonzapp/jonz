/**
 * The articles for when sharing a house goes wrong, or before it can: a
 * housemate who doesn't do their chores, putting money on chores, and the
 * agreement to make before moving in. Each answers its question in its lead,
 * gives advice that works without Jonz, and ends with how Jonz does it.
 */
import { ARTICLE_SLUGS, articlePath, writtenOn, type Article, type ArticleFacts } from "./articles";
import { START_HOUSE } from "./article-sharing";
import { CHORE_SPLIT_PATH } from "./chore-split";
import { HOUSE_RULES_PATH } from "./house-rules-maker";
import { openGuidePath } from "./how-it-works";

/** The day these were written. */
const WRITTEN_ON = "2026-12-12";
const WRITTEN = writtenOn(WRITTEN_ON);

/** The survey the first article quotes. */
const ICKS_SURVEY = "https://www.yorkshirepost.co.uk/read-this/brits-biggest-houseshare-icks-revealed-9330182";

function notDoing(): Article {
  return {
    slug: ARTICLE_SLUGS.notDoing,
    group: "sharing",
    title: "What to do when a housemate doesn't do their chores",
    about: "How to raise it without a fight, what to change about the list, and when a consequence helps.",
    name: "Someone not doing theirs",
    meta: "Talk early, then fix the split",
    on: WRITTEN_ON,
    updated: WRITTEN,
    lead: "When a housemate keeps skipping chores, start with the list, not the person: make sure each job was clearly theirs, make it easy to do and easy to see, and raise it early, about the job. Only then agree a consequence, together. You're not alone: in a 2026 poll of 2,000 people who had shared a house, 22% named housemates not doing chores as one of their biggest annoyances.",
    sections: [
      {
        heading: "Check it was clearly theirs",
        body: `Is it written down who does what this week? "Whoever's free" and "we all just clean up" leave a job with no owner, and a job with no owner doesn't get done. If it isn't written down, write it down first, and give every job a day.`,
        links: [{ label: "How to split chores fairly with housemates", href: articlePath(ARTICLE_SLUGS.splitFairly) }],
      },
      {
        heading: "Talk early, and in person",
        body: `One missed job is a reminder; three is a pattern. Raise it after the second, face to face rather than in the group chat, and about the job: "The bathroom didn't get done this week, can you do it tomorrow?", not "You never clean".

Ask if something has changed. A new job, exams or a hard month explain a lot, and a lighter week agreed out loud is better than jobs quietly skipped.`,
      },
      {
        heading: "Make it easy to do",
        body: "Remind people on the day, give jobs on days they're home, and let them swap a job in a busy week. Someone who works nights shouldn't get the job that's due at nine in the evening.",
      },
      {
        heading: "Make it easy to see",
        body: "Keep one list where everyone ticks what they did, and where anyone can say \"that wasn't done\" about a tick: about a job, never about a person. When everyone's work is on the list, it stops being one person's word against another's, and the people who do their share can see that they do.",
      },
      {
        heading: "Agree a consequence early",
        body: "Some houses agree a small cost for a late or missed job, paid to the housemates who had to live with it or who did it instead. It works when everyone agrees it in advance, it's small and it's capped. It doesn't work as a punishment made up in the middle of an argument.",
        links: [{ label: "Should housemates put money on chores?", href: articlePath(ARTICLE_SLUGS.money) }],
      },
      {
        heading: "When nothing changes",
        body: "If a housemate still doesn't do their share after all that, it's no longer a chore problem. Talk about it as a house, write down what you agreed, and talk about whether the house still works for everyone before the lease comes up for renewal.",
        links: [{ label: "What to put in a housemate agreement", href: articlePath(ARTICLE_SLUGS.agreement) }],
      },
      {
        heading: "Doing it in Jonz",
        body: "Jonz gives every John an owner each week and reminds them. Anyone can question a tick, and the house votes on it. Once a John is a few hours overdue, someone else can cover it and get its points, and a missed John comes back once to whoever missed it. With the House Pass, a house can also put money on it.",
        links: [START_HOUSE, { label: "Late and missed Johns", href: openGuidePath("late_and_missed") }],
      },
      {
        heading: "Sources",
        body: `The 22% is from a OnePoll survey of 2,000 adults who had lived in a shared home in the last ten years, reported by the [Yorkshire Post](${ICKS_SURVEY}) on 4 November 2026.`,
      },
    ],
  };
}

function money(facts: ArticleFacts): Article {
  return {
    slug: ARTICLE_SLUGS.money,
    group: "sharing",
    title: "Should housemates put money on chores?",
    about: "How a small cost for late or missed chores works, when it helps, and how to keep it fair: small, agreed and capped.",
    name: "Putting money on it",
    meta: "A small stake, and how it's split",
    on: WRITTEN_ON,
    updated: WRITTEN,
    lead: "A little money on chores can work: not as a fine to punish someone, but as a small, agreed cost for a late or missed job, paid to the housemates who did the work. It works when it's small, when everyone agreed it before the first week, and when nobody can lose more than a set amount in a month.",
    sections: [
      {
        heading: "Why it can work",
        body: `A small cost turns "I'll do it later" into a real choice. Paid to the others, it makes up for the job rather than punishing anyone. And it ends the argument: the job was missed, the cost is known, and everyone moves on.`,
      },
      {
        heading: "When it doesn't",
        body: `- When it's big enough to hurt.
- When one person sets it for everyone else.
- When nobody agreed what done means.
- When someone who's away or ill pays for jobs they couldn't do.
- When one housemate can easily afford it and another can't.`,
      },
      {
        heading: "Rules that keep it fair",
        body: `- Agree it together before the first week.
- Keep it small: in Jonz a new house starts at ${facts.late} for a late job and ${facts.missed} for a missed one.
- Cap it: nobody loses more than a set amount a month (${facts.stake} in a new Jonz house).
- Pay it to the rest of the house, or to whoever did the job instead, never into a pot one person keeps.
- Leave out time away.
- Settle up once a month, not after every job.`,
      },
      {
        heading: "A worked example",
        body: `Four housemates each stake ${facts.stake} a month. Nobody pays it in; it's only the most anyone can lose. Sam is late with one job (${facts.late}) and misses another (${facts.missed}), so Sam owes ${facts.exampleOwed}, shared between the other three: about ${facts.exampleEach} each. At the end of the month the house settles up once, with the fewest payments.`,
      },
      {
        heading: "Points instead of money",
        body: "Plenty of houses never put money on it. A list where everyone can see who has done how much is often enough on its own: most people do their share once it shows.",
        links: [{ label: "How to split chores fairly with housemates", href: articlePath(ARTICLE_SLUGS.splitFairly) }],
      },
      {
        heading: "Doing it in Jonz",
        body: `In Jonz the money is the Stake. Everyone stakes the same each month, late and missed Johns cost a set amount, and what someone forfeits is shared between the rest of the house at the end of the month. Jonz works out who owes whom and suggests the fewest payments; it never moves money itself. The Stake comes with the House Pass (${facts.passYearly} a year for the whole house, with a free month first). Without it, a house keeps score in points.`,
        links: [START_HOUSE, { label: "How the Stake works", href: openGuidePath("stake") }],
      },
    ],
  };
}

function agreement(): Article {
  return {
    slug: ARTICLE_SLUGS.agreement,
    group: "sharing",
    title: "What to put in a housemate agreement",
    about: "The six things to agree before you sign a lease together: chores, guests, bills, quiet hours, shared supplies and what happens when it goes wrong.",
    name: "Housemate agreement",
    meta: "Chores, guests, bills, quiet hours",
    on: WRITTEN_ON,
    updated: WRITTEN,
    lead: "A housemate (or roommate) agreement is a short list of how you'll live together, written before you move in: who does which chores, how long guests can stay, how bills are split and paid, quiet hours, shared supplies, and what you'll do when something goes wrong. It's not a legal contract; it's what you agree between you, so no one has to guess later.",
    sections: [
      {
        heading: "Chores",
        body: "List the jobs, how often each comes round and how they're shared: taking turns, or each week to whoever has done least. Say what done means for the bathroom and the kitchen.",
        links: [{ label: "How to split chores fairly with housemates", href: articlePath(ARTICLE_SLUGS.splitFairly) }],
      },
      {
        heading: "Guests",
        body: "How many nights a week a guest can stay, and whether to tell everyone the same day, the day before, or ask first. A partner who stays most nights is using the kitchen, the bathroom and the hot water: agree when that becomes a share of the bills.",
      },
      {
        heading: "Bills and rent",
        body: "Whether rent and bills are split equally or by room size, who pays each bill and how everyone pays them back, and how soon. A shared account or one person paid back within a week both work; what doesn't work is nobody knowing.",
      },
      {
        heading: "Quiet hours",
        body: "When the house is quiet on weeknights and at weekends, on the 24-hour clock so nobody argues about what late means.",
      },
      {
        heading: "Shared food and supplies",
        body: "Which food is shared, if any, and how cleaning supplies and toilet paper are bought: a kitty everyone puts the same into is simplest.",
      },
      {
        heading: "When it goes wrong",
        body: "Agree how you'll raise a problem (in person, not in the group chat), and what happens when jobs are missed. Agreeing it while everyone gets on is much easier than in the middle of a row.",
        links: [{ label: "What to do when a housemate doesn't do their chores", href: articlePath(ARTICLE_SLUGS.notDoing) }],
      },
      {
        heading: "Write it down for everyone",
        body: "Put it in the group chat, so everyone has the same copy. The free house rules maker writes it out for you from a few choices, with no sign-in, and its chores can start your house in Jonz.",
        links: [
          { label: "The free house rules maker", href: HOUSE_RULES_PATH },
          { label: "The free fair chore split", href: CHORE_SPLIT_PATH },
        ],
      },
    ],
  };
}

export function troubleArticles(facts: ArticleFacts): Article[] {
  return [notDoing(), money(facts), agreement()];
}

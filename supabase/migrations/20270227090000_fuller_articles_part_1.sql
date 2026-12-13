-- Fuller articles, each to the same standard (13 December 2026). Glyn asked
-- to flesh the articles out, with a picture on each card and diagrams that
-- fit each one, and picked the road-sign pictures and "Diagrams and
-- pictures" (docs/style/site.md, docs/specs/articles.md): every article
-- answers first, works an example through, draws its numbers with
-- <Diagram>, answers the questions people ask, and shows the app in Doing
-- it in Jonz. This part rewrites How to split chores fairly, the five chore
-- charts and the cleaning rota draft (which stays a draft).
--
-- Each is only rewritten if its words are still the ones it was written
-- with, so an article the owner has edited since keeps the owner's words,
-- and running this again changes nothing. A published one says when it
-- was updated.

update public.articles set body = $md$To split chores fairly with housemates or roommates, list every job, give each one points for how much effort it takes, and share them out so that everyone does about the same number of points, not the same number of jobs. Then make it easy to see what's done, and look at it again after a month. It works on a whiteboard as well as in an app.

## List every job

Walk round the house together and write down everything that needs doing, and how often: wiping the kitchen, cleaning the bathroom, vacuuming, the bins and recycling, the fridge, buying toilet paper and cleaning supplies.

The small jobs start the most arguments. If the bins aren't on the list, they're nobody's job, and in practice they become the tidiest person's job. Agree how often each one comes round: some every week, some every two weeks, and some only when they're needed, like the kitchen bin when it's full.

- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Weigh each job by effort

Splitting by the number of jobs isn't fair: cleaning the bathroom takes much longer than putting the bins out. Give each job points for its effort instead.

<Diagram name="effort-scale" />

| Job | When | Points |
| --- | --- | --- |
| Bins and recycling out | Every week | 1 |
| Kitchen wipe-down | Every week | 2 |
| Vacuum and mop | Every week | 3 |
| Bathroom clean | Every week | 4 |
| Kitchen deep clean | Every 2 weeks | 5 |

Agree the points together, once. Most arguments about chores are really about effort, and this settles them before they start. If two of you disagree about a job, time it the next time it's done.

## Share by points, not by job

There are two fair ways to share the list:

- **Take turns.** Every job goes round everyone in the same order. It's simple and easy to check, but a heavy job can land on the same person in a busy week, and with an odd number of people some jobs keep landing on the same one.
- **Balance the points.** Each week, each job goes to whoever has done the fewest points so far. Some weeks are lighter than others, but over a month everyone ends up within a few points of each other.

Here's the difference for a house of four, with the same nine jobs over a month:

<Diagram name="turns-vs-points" size="4" />

Either way, don't give anyone the same job every week unless they want it. People stop noticing what they always do, and stop knowing how long everyone else's jobs take.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [Chore charts for 2 to 6 housemates](/articles/chore-chart-for-4-housemates)

## A month in a house of four

Alex, Sam, Jo and Priya share nine jobs. The bathroom (4 points) and the kitchen deep clean (5, every other week) are the heavy ones; the bins (1) and the supplies run (1, every other week) are the light ones. Balancing the points, nobody's week is exactly even, but the month is:

<Diagram name="month-evens-out" size="4" />

Sam has the heaviest week in week 3, so week 4 is lighter. Jo has the lightest month, so Jo is first in line for the next heavy job.

## Make done easy to see

A job isn't done until the others can see it's done. A tick on a whiteboard or in the group chat works, and a photo settles the jobs people argue about.

Agree what done means for the big ones: a clean bathroom is the toilet, sink, shower, mirror and floor, with the bin emptied. If someone thinks a tick wasn't earned, talk about that job, not about the person.

## Plan for busy and away weeks

People go home for the holidays, work nights and have exams. Leave someone out of the jobs while they're away, and have them make up their share a little each week when they're back, rather than all at once. Let people swap a job for a week, as long as they ask first.

- [Fair chores when a housemate is away or works odd hours](/articles/chores-when-a-housemate-is-away)

## Look at it again after a month

After four weeks, add up everyone's points. If one person is well ahead, something on the list is wrong: a job's points, or how often it comes round. Change the list, not the person. Agree the rest of the house's rules (guests, bills, quiet hours) at the same time.

- [The free house rules maker](/tools/house-rules)

## Questions people ask

**What if someone hates a job?** Let them swap it for one worth the same points, as long as the other person agrees. Over a month it evens out the same way.

**Should a bigger room mean more chores?** No. Rent pays for the room; chores are about the shared spaces, which everyone uses about the same.

**What about a couple in one room?** Count them as two people. Two people use the kitchen and bathroom twice as much as one.

**What if someone is never home?** If they're away for days at a time, leave them out for those days and have them make up the share later. If they're home but busy, they still have a share: pick lighter jobs on their busy days.

## Doing it in Jonz

Jonz does all of this for a house. Each week it deals the jobs out by points and by who's behind, reminds everyone, lets housemates question a tick, and leaves people out while they're away. Running a house is free. In Jonz a chore is called a John.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: the Johns that are yours this week, each with its day" caption="Today in Jonz: what's yours this week, and when it's due." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$, shows_updated = true
  where slug = 'split-chores-fairly-with-housemates' and md5(body) = 'eb7e30bcd6850f3ce7a43406edb54887';

update public.articles set body = $md$Here's a month of chores for a house of 2, shared out so everyone does about the same amount of work. <ChoreChart size="2" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="2" show="jobs" />

Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

<Diagram name="effort-scale" />

## Week 1

<ChoreChart size="2" show="week" week="1" />

## Week 2

<ChoreChart size="2" show="week" week="2" />

## Week 3

<ChoreChart size="2" show="week" week="3" />

## Week 4

<ChoreChart size="2" show="week" week="4" />

## How it evens out

<Diagram name="month-evens-out" size="2" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## Taking turns instead

With two of you, taking turns job by job leaves one person with 36 points and the other with 20 over the month, because seven jobs don't go evenly into two. Balancing the points, you each do 28.

<Diagram name="turns-vs-points" size="2" />

## A house of 2

With two of you it's tempting to split the house in half for good: one does the kitchen, the other the bathroom. Swapping the jobs round means you each know how long the other's take, which is where most arguments between two people start.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Questions people ask

**Should we each just own half the house?** It's simpler for a week, but after a month neither of you knows how long the other's jobs take, and that's where the arguments start. Swap them round.

**What if one of us works longer hours?** Agree it out loud: whoever is home more can take more of the weekday jobs, and the other takes the weekend ones. Count the points, so it still comes out even over the month.

**Is a chart worth it for two?** Two people argue about chores as much as five do, and usually about the same thing: who does more. A chart settles it.

## Doing it in Jonz

Starting a house in Jonz carries a list like this one in, and Jonz deals it out every week from then on: by points and by who's behind, with reminders, and leaving people out while they're away. Running a house is free. In Jonz a chore is called a John.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: the Johns that are yours this week, each with its day" caption="Today in Jonz: what's yours this week, and when it's due." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$, shows_updated = true
  where slug = 'chore-chart-for-2-housemates' and md5(body) = 'a2756cc4419dc0d9f4dc6836e9869216';

update public.articles set body = $md$Here's a month of chores for a house of 3, shared out so everyone does about the same amount of work. <ChoreChart size="3" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="3" show="jobs" />

Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

<Diagram name="effort-scale" />

## Week 1

<ChoreChart size="3" show="week" week="1" />

## Week 2

<ChoreChart size="3" show="week" week="2" />

## Week 3

<ChoreChart size="3" show="week" week="3" />

## Week 4

<ChoreChart size="3" show="week" week="4" />

## How it evens out

<Diagram name="month-evens-out" size="3" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## Taking turns instead

With three and this list, taking turns happens to come out as even as balancing the points. It stops being even as soon as the list changes or someone goes away, because a strict order doesn't know who's behind.

<Diagram name="turns-vs-points" size="3" />

## A house of 3

With three, every job still comes round to everyone within a few weeks, so nobody gets stuck with the bathroom. Three people make enough mess for a weekly kitchen wipe-down, but not yet a second one.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Questions people ask

**What if two of us are a couple?** Count them as two people. Two people use the kitchen and bathroom twice as much as one.

**What if one of us is away for a week?** Leave them out of that week's jobs, and have them make up their share a little at a time when they're back.

**Can we just take turns?** With this list, yes, it comes out even. Add a job or have someone go away, and it won't: balancing the points keeps working when the house changes.

## Doing it in Jonz

Starting a house in Jonz carries a list like this one in, and Jonz deals it out every week from then on: by points and by who's behind, with reminders, and leaving people out while they're away. Running a house is free. In Jonz a chore is called a John.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: the Johns that are yours this week, each with its day" caption="Today in Jonz: what's yours this week, and when it's due." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$, shows_updated = true
  where slug = 'chore-chart-for-3-housemates' and md5(body) = 'f54132eee1091c8fe99824d40b69d54f';

update public.articles set body = $md$Here's a month of chores for a house of 4, shared out so everyone does about the same amount of work. <ChoreChart size="4" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="4" show="jobs" />

Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

<Diagram name="effort-scale" />

## Week 1

<ChoreChart size="4" show="week" week="1" />

## Week 2

<ChoreChart size="4" show="week" week="2" />

## Week 3

<ChoreChart size="4" show="week" week="3" />

## Week 4

<ChoreChart size="4" show="week" week="4" />

## How it evens out

<Diagram name="month-evens-out" size="4" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## Taking turns instead

Taking turns job by job, two of you would do 22 points and two would do 14. Balancing the points, everyone does between 17 and 19.

<Diagram name="turns-vs-points" size="4" />

## A house of 4

Four people use the kitchen enough to need it wiped twice a week, so this list has a second kitchen wipe-down and a living room tidy. Each of you still has only a job or two a week.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Questions people ask

**What if someone hates a job?** Let them swap it for one worth the same points, as long as the other person agrees. Over a month it evens out the same way.

**What if one of us is away for a week?** Leave them out of that week's jobs, and have them make up their share a little at a time when they're back.

**Should a bigger room mean more chores?** No. Rent pays for the room; chores are about the shared spaces, which everyone uses about the same.

## Doing it in Jonz

Starting a house in Jonz carries a list like this one in, and Jonz deals it out every week from then on: by points and by who's behind, with reminders, and leaving people out while they're away. Running a house is free. In Jonz a chore is called a John.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: the Johns that are yours this week, each with its day" caption="Today in Jonz: what's yours this week, and when it's due." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$, shows_updated = true
  where slug = 'chore-chart-for-4-housemates' and md5(body) = '070d5f7aee64d5b104f44c182d6edf30';

update public.articles set body = $md$Here's a month of chores for a house of 5, shared out so everyone does about the same amount of work. <ChoreChart size="5" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="5" show="jobs" />

Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

<Diagram name="effort-scale" />

## Week 1

<ChoreChart size="5" show="week" week="1" />

## Week 2

<ChoreChart size="5" show="week" week="2" />

## Week 3

<ChoreChart size="5" show="week" week="3" />

## Week 4

<ChoreChart size="5" show="week" week="4" />

## How it evens out

<Diagram name="month-evens-out" size="5" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## Taking turns instead

Taking turns job by job, the month runs from 13 points to 22, because the heavy jobs keep landing on the same places in the order. Balancing the points, everyone does 17 or 18.

<Diagram name="turns-vs-points" size="5" />

## A house of 5

Five people usually means two bathrooms and a busy kitchen, so this list cleans both bathrooms every week. If you share one bathroom, cross the second off.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Questions people ask

**What if we only have one bathroom?** Cross the second bathroom clean off. Everyone does a little less, and the chart still comes out even.

**What if one of us is away for a week?** Leave them out of that week's jobs, and have them make up their share a little at a time when they're back.

**Who buys the cleaning supplies?** Put the supplies run on the list as a job, and pay for supplies from a kitty everyone puts the same into.

## Doing it in Jonz

Starting a house in Jonz carries a list like this one in, and Jonz deals it out every week from then on: by points and by who's behind, with reminders, and leaving people out while they're away. Running a house is free. In Jonz a chore is called a John.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: the Johns that are yours this week, each with its day" caption="Today in Jonz: what's yours this week, and when it's due." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$, shows_updated = true
  where slug = 'chore-chart-for-5-housemates' and md5(body) = '4674dc38c9f470f52b6efc8f29a59315';

update public.articles set body = $md$Here's a month of chores for a house of 6, shared out so everyone does about the same amount of work. <ChoreChart size="6" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="6" show="jobs" />

Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

<Diagram name="effort-scale" />

## Week 1

<ChoreChart size="6" show="week" week="1" />

## Week 2

<ChoreChart size="6" show="week" week="2" />

## Week 3

<ChoreChart size="6" show="week" week="3" />

## Week 4

<ChoreChart size="6" show="week" week="4" />

## How it evens out

<Diagram name="month-evens-out" size="6" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## Taking turns instead

Taking turns job by job, the month runs from 10 points to 18. Balancing the points, everyone does 15 or 16.

<Diagram name="turns-vs-points" size="6" />

## A house of 6

With six there's less for each of you: most weeks everyone has one or two jobs, and it evens out over the month. A house of six usually has two bathrooms and stairs, so both are on the list.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Questions people ask

**What if we only have one bathroom?** Cross the second bathroom clean off. Everyone does a little less, and the chart still comes out even.

**Isn't six too many for one list?** No: with six there's less for each of you. What goes wrong in a big house is a job with no owner, and a chart gives every job one.

**What if two of us are a couple?** Count them as two people. Two people use the kitchen and bathroom twice as much as one.

## Doing it in Jonz

Starting a house in Jonz carries a list like this one in, and Jonz deals it out every week from then on: by points and by who's behind, with reminders, and leaving people out while they're away. Running a house is free. In Jonz a chore is called a John.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: the Johns that are yours this week, each with its day" caption="Today in Jonz: what's yours this week, and when it's due." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$, shows_updated = true
  where slug = 'chore-chart-for-6-housemates' and md5(body) = '9ad8f901676137214a69ec89c35f7765';

update public.articles set body = $md$A cleaning rota is a chart of who cleans what, and when. To make one that's fair for a shared house or flat, list every job, give each one points for how much effort it takes, and share them out so that everyone does about the same number of points over a month, not the same number of jobs. Then keep it where everyone can see it, and change it when it stops being fair.

## List every job

Walk round the house together and write down everything that needs doing, and how often: the kitchen, the bathroom, vacuuming and mopping, the bins and recycling, the fridge, and buying toilet roll and cleaning supplies.

Put the small jobs on the list too. A job nobody wrote down ends up with the tidiest person, and that's where most arguments start.

- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Weigh each job by effort

Cleaning the bathroom takes much longer than putting the bins out, so give each job points for its effort.

<Diagram name="effort-scale" />

| Job | When | Points |
| --- | --- | --- |
| Bins and recycling out | Every week | 1 |
| Kitchen wipe-down | Every week | 2 |
| Vacuum and mop | Every week | 3 |
| Bathroom clean | Every week | 4 |
| Kitchen deep clean | Every 2 weeks | 5 |

Agree the points together, once. Most arguments about cleaning are really about effort, and this settles them before they start.

## Take turns or balance points

There are two fair ways to share the jobs out:

- **Take turns.** Each job moves one person along every week. It's simple, and it works when there are as many jobs as people and they take about as long as each other. With uneven jobs, or an odd number of people, the heavy ones keep landing on the same person.
- **Balance the points.** Each week, each job goes to whoever has done the fewest points so far. No single week is exactly even, but over a month everyone ends up within a few points of each other.

Here's the difference for a house of 4, with the same nine jobs over a month:

<Diagram name="turns-vs-points" size="4" />

## A month for 4 housemates

Here's the first week of a month for a house of 4, worked out by balancing the points. <ChoreChart size="4" show="spread" />

<ChoreChart size="4" show="week" week="1" />

Over the month, nobody's week is exactly even, but the month is:

<Diagram name="month-evens-out" size="4" />

The whole month, and charts for 2, 3, 5 and 6 housemates, are in the chore charts. To put in your own names and jobs, use the free chore split.

- [A fair chore chart for 4 housemates](/articles/chore-chart-for-4-housemates)
- [The free fair chore split, with no sign-in](/tools/chore-split)

## When someone's away

People go home for the holidays, work nights and have exams. Leave them out of the jobs for the weeks they're away, and have them make up their share a little at a time once they're back, rather than all at once.

- [Fair chores when a housemate is away or works odd hours](/articles/chores-when-a-housemate-is-away)

## Keep it where everyone sees it

On the fridge, in the group chat or in an app, the chart only works if everyone can see what's theirs and what's done. A tick when a job is done is enough, and a photo settles the ones people argue about.

After a month, add up everyone's points. If one person is well ahead, something on the list is wrong: a job's points, or how often it comes round. Change the list, not the person.

- [What to do when a housemate doesn't do their chores](/articles/housemate-not-doing-chores)

## Questions people ask

**Should the same person always clean the bathroom?** Only if they want to. People stop noticing what they always do, and stop knowing how long everyone else's jobs take.

**What about a couple in one room?** Count them as two people. Two people use the kitchen and bathroom twice as much as one.

**Should a bigger room mean more cleaning?** No. Rent pays for the room; the cleaning is of the shared spaces, which everyone uses about the same.

## Doing it in Jonz

Jonz does all of this for a shared house. Each week it deals the jobs out by points and by who's behind, reminds everyone, lets housemates question a tick, and leaves people out while they're away. Running a house is free. In Jonz a chore is called a John.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: the Johns that are yours this week, each with its day" caption="Today in Jonz: what's yours this week, and when it's due." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$
  where slug = 'cleaning-rota-for-a-shared-house' and md5(body) = 'cde5db88b122c971d81cac565d864ba6';

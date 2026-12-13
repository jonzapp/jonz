-- One chore chart (13 December 2026). The five chore charts, one for each
-- house size from 2 to 6, said the same thing with a different number (Glyn:
-- "a bunch of articles that are basically the same just with incrementing
-- number of roommates"), so they become one article where you pick how many
-- of you there are (Glyn's pick: One article, pick 2 to 6). The chart for 4
-- becomes it and keeps when it was written; the five addresses become its
-- old ones, so a link to any of them still leads to it, open on that size
-- (the site adds #for-3-housemates); the other four go. Links in other
-- articles move to the new address. Running this again changes nothing.

delete from public.articles
  where slug in ('chore-chart-for-2-housemates', 'chore-chart-for-3-housemates', 'chore-chart-for-5-housemates', 'chore-chart-for-6-housemates')
    and exists (select 1 from public.articles where slug = 'chore-chart-for-4-housemates');

update public.articles set
  slug = 'chore-chart-for-housemates',
  old_slugs = array['chore-chart-for-2-housemates', 'chore-chart-for-3-housemates', 'chore-chart-for-4-housemates', 'chore-chart-for-5-housemates', 'chore-chart-for-6-housemates'],
  title = 'A fair chore chart for 2 to 6 housemates',
  name = 'Chore chart for housemates',
  meta = 'A month for 2 to 6, worked out fairly',
  about = 'A ready-made month of chores for 2 to 6 housemates or roommates, shared out evenly by how much work each job is. Pick how many of you there are.',
  shows_updated = true,
  body = $md$Here's a month of chores for a shared house of 2 to 6, shared out so everyone does about the same amount of work. Pick how many of you there are. Each month was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

<ChoreChart show="month" size="4" />

## How the points work

Every job has points for the effort it takes, so cleaning the bathroom counts for more than putting the bins out.

<Diagram name="effort-scale" />

Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do. No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## What changes with the size

**2 housemates.** It's tempting to split the house in half for good: one does the kitchen, the other the bathroom. Swapping the jobs round means you each know how long the other's take, which is where most arguments between two people start.

**3 housemates.** Every job still comes round to everyone within a few weeks, so nobody gets stuck with the bathroom. Three people make enough mess for a weekly kitchen wipe-down, but not yet a second one.

**4 housemates.** Four people use the kitchen enough to need it wiped twice a week, so the list gets a second kitchen wipe-down and a living room tidy. Each of you still has only a job or two a week.

**5 housemates.** Five people usually means two bathrooms and a busy kitchen, so the list cleans both bathrooms every week. If you share one bathroom, cross the second off.

**6 housemates.** There's less for each of you: most weeks everyone has one or two jobs, and it evens out over the month. A house of six usually has two bathrooms and stairs, so both are on the list.

## Why not just take turns

Taking turns job by job looks fair, but jobs aren't the same size, so whoever's turn keeps landing on the big ones does more. Each month above shows both ways. In a house of 4, taking turns leaves two of you on 22 points and two on 14, while balancing the points keeps everyone between 17 and 19. With 3 and this list, taking turns happens to come out even, until the list changes or someone goes away.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in. It works for a bigger house too.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Questions people ask

**Should two of us each just own half the house?** It's simpler for a week, but after a month neither of you knows how long the other's jobs take, and that's where the arguments start. Swap them round.

**What if two of us are a couple?** Count them as two people. Two people use the kitchen and bathroom twice as much as one.

**What if we only have one bathroom?** Cross the second bathroom clean off. Everyone does a little less, and the chart still comes out even.

**What if someone hates a job?** Let them swap it for one worth the same points, as long as the other person agrees. Over a month it evens out the same way.

**What if one of us is away for a week?** Leave them out of that week's jobs, and have them make up their share a little at a time when they're back.

**Should a bigger room mean more chores?** No. Rent pays for the room; chores are about the shared spaces, which everyone uses about the same.

## Doing it in Jonz

Starting a house in Jonz carries a list like this one in, and Jonz deals it out every week from then on: by points and by who's behind, with reminders, and leaving people out while they're away. Running a house is free. In Jonz a chore is called a John.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: the Johns that are yours this week, each with its day" caption="Today in Jonz: what's yours this week, and when it's due." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$
  where slug = 'chore-chart-for-4-housemates';

update public.articles
  set body = regexp_replace(body, '/articles/chore-chart-for-([2-6])-housemates', '/articles/chore-chart-for-housemates#for-\1-housemates', 'g')
  where body ~ '/articles/chore-chart-for-[2-6]-housemates';

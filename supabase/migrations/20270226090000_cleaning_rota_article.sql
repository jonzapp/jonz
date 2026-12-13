-- A cleaning rota article for UK readers, as a draft (13 December 2026).
-- Most British sharers search for a "cleaning rota", so Glyn picked
-- "Yes, UK articles only": an article written for them may say it in its
-- title, its lines and its first paragraph, and nowhere else
-- (articleProblems, docs/specs/articles.md). This is the first such
-- article. It goes in as a draft, so it waits for the owner to read it and
-- publish it on the Site page, as anything Claude writes for the site does
-- ("Drafts free, going live waits"). It is only added if no article has
-- its address yet, so running this again changes nothing.

insert into public.articles (slug, title, name, meta, about, topic, written_on, body, state) values
  ('cleaning-rota-for-a-shared-house', 'How to make a fair cleaning rota for a shared house', 'Cleaning rota', 'For a shared house or flat', 'A fair cleaning rota for a shared house or flat: list the jobs, weigh them by effort, share them out, and keep it fair when someone''s away.', 'sharing', '2026-12-13',
   $md$A cleaning rota is a chart of who cleans what, and when. To make one that's fair for a shared house or flat, list every job, give each one points for how much effort it takes, and share them out so that everyone does about the same number of points over a month, not the same number of jobs. Then keep it where everyone can see it, and change it when it stops being fair.

## List every job

Walk round the house together and write down everything that needs doing, and how often: the kitchen, the bathroom, vacuuming and mopping, the bins and recycling, the fridge, and buying toilet roll and cleaning supplies.

Put the small jobs on the list too. A job nobody wrote down ends up with the tidiest person, and that's where most arguments start.

- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Weigh each job by effort

Cleaning the bathroom takes much longer than putting the bins out, so give each job points for its effort: 1 point is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour.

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

## A month for 4 housemates

Here's the first week of a month for a house of 4, worked out by balancing the points. <ChoreChart size="4" show="spread" />

<ChoreChart size="4" show="week" week="1" />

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

## Doing it in Jonz

Jonz does all of this for a shared house. Each week it deals the jobs out by points and by who's behind, reminds everyone, lets housemates question a tick, and leaves people out while they're away. Running a house is free. In Jonz a chore is called a John.

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$, 'draft')
on conflict (slug) do nothing;

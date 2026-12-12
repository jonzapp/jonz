-- Articles move into the database (12 December 2026, Glyn: "do this and
-- everything else too", the Jonz site plan's part 2): the site at jonz.app
-- (apps/site) reads them through the API, so an article changes without a
-- release, and the owner's admin pages write them (the next part).
--
-- articles holds one row an article: its address (slug, and old_slugs, the
-- addresses it had, which still lead to it), its title, its short name (the
-- words on its sign), one line under it in a list (meta), the line search
-- results and link cards show (about), its topic, and its words in MDX:
-- Markdown, plus the site's own blocks (<Fact name="stake" />, a number read
-- from the code so an article never quotes an old price; <ChoreChart
-- size="4" show="week" week="1" />, a chart worked out by the deal). Draft,
-- published or archived: everyone reads the published ones, signed in or not;
-- the admin pages read every one. Nothing else writes it yet.
--
-- The 13 articles PR #361 put in the app move in here as they were, written
-- 12 December 2026.

-- --- The table ---------------------------------------------------------------------------

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null constraint articles_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  old_slugs text[] not null default '{}',
  title text not null constraint articles_title_check check (length(btrim(title)) between 1 and 90),
  name text not null constraint articles_name_check check (length(btrim(name)) between 1 and 28),
  meta text not null constraint articles_meta_check check (length(btrim(meta)) between 1 and 37),
  about text not null constraint articles_about_check check (length(btrim(about)) between 1 and 160),
  topic text not null constraint articles_topic_check check (topic ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(topic) <= 40),
  body text not null constraint articles_body_check check (length(body) <= 100000),
  state text not null default 'draft' constraint articles_state_check check (state in ('draft', 'published', 'archived')),
  written_on date not null default current_date,
  shows_updated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint articles_slug_key unique (slug)
);

comment on table public.articles is 'The articles on the site (jonz.app/articles), in MDX: everyone reads the published ones, the admin pages every one.';
comment on column public.articles.old_slugs is 'Addresses the article had before, which still lead to it.';
comment on column public.articles.name is 'Its short name: the words on its sign, its picture in a list and its link card.';
comment on column public.articles.meta is 'One line under its title in a list.';
comment on column public.articles.about is 'The line search results and link cards show.';
comment on column public.articles.body is 'Its words in MDX: Markdown and the site''s blocks (Fact, ChoreChart).';
comment on column public.articles.shows_updated is 'Whether the site says when it last changed, beside when it was written.';

create trigger articles_set_updated_at before update on public.articles
  for each row execute function public.set_updated_at();

alter table public.articles enable row level security;

create policy "anyone reads the published articles" on public.articles
  for select to anon using (state = 'published');
create policy "people read the published articles, the owner reads every article" on public.articles
  for select to authenticated using (state = 'published' or (select public.can_app('admin:read')));

revoke all on public.articles from public, anon, authenticated;
grant select on public.articles to anon, authenticated;
grant select, insert, update, delete on public.articles to service_role;

-- --- The 13 articles from the app --------------------------------------------------------

insert into public.articles (slug, title, name, meta, about, topic, written_on, body, state) values
  ('split-chores-fairly-with-housemates', 'How to split chores fairly with housemates', 'Split chores fairly', 'Five steps for any shared house', 'Five steps for any shared house or roommates: list the jobs, weigh them, share them by effort, check them and adjust.', 'sharing', '2026-12-12',
   $md$To split chores fairly with housemates or roommates, list every job, give each one points for how much effort it takes, and share them out so that everyone does about the same number of points, not the same number of jobs. Then make it easy to see what's done, and look at it again after a month. It works on a whiteboard as well as in an app.

## List every job

Walk round the house together and write down everything that needs doing, and how often: wiping the kitchen, cleaning the bathroom, vacuuming, the bins and recycling, the fridge, buying toilet paper and cleaning supplies.

The small jobs start the most arguments. If the bins aren't on the list, they're nobody's job, and in practice they become the tidiest person's job. Agree how often each one comes round: some every week, some every two weeks, and some only when they're needed, like the kitchen bin when it's full.

- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)

## Weigh each job by effort

Splitting by the number of jobs isn't fair: cleaning the bathroom takes much longer than putting the bins out. Give each job points for its effort instead. A simple scale: 1 point is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour.

| Job | When | Points |
| --- | --- | --- |
| Bins and recycling out | Every week | 1 |
| Kitchen wipe-down | Every week | 2 |
| Vacuum and mop | Every week | 3 |
| Bathroom clean | Every week | 4 |
| Kitchen deep clean | Every 2 weeks | 5 |

Agree the points together, once. Most arguments about chores are really about effort, and this settles them before they start.

## Share by points, not by job

There are two fair ways to share the list:

- **Take turns.** Every job goes round everyone in the same order. It's simple and easy to check, but a heavy job can land on the same person in a busy week, and with an odd number of people some jobs keep landing on the same one.
- **Balance the points.** Each week, each job goes to whoever has done the fewest points so far. Some weeks are lighter than others, but over a month everyone ends up within a few points of each other.

Either way, don't give anyone the same job every week unless they want it. People stop noticing what they always do, and stop knowing how long everyone else's jobs take.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [Chore charts for 2 to 6 housemates](/articles/chore-chart-for-4-housemates)

## Make done easy to see

A job isn't done until the others can see it's done. A tick on a whiteboard or in the group chat works, and a photo settles the jobs people argue about.

Agree what done means for the big ones: a clean bathroom is the toilet, sink, shower, mirror and floor, with the bin emptied. If someone thinks a tick wasn't earned, talk about that job, not about the person.

## Plan for busy and away weeks

People go home for the holidays, work nights and have exams. Leave someone out of the jobs while they're away, and have them make up their share a little each week when they're back, rather than all at once. Let people swap a job for a week, as long as they ask first.

- [Fair chores when a housemate is away or works odd hours](/articles/chores-when-a-housemate-is-away)

## Look at it again after a month

After four weeks, add up everyone's points. If one person is well ahead, something on the list is wrong: a job's points, or how often it comes round. Change the list, not the person. Agree the rest of the house's rules (guests, bills, quiet hours) at the same time.

- [The free house rules maker](/tools/house-rules)

## Doing it in Jonz

Jonz does all of this for a house. Each week it deals the jobs out by points and by who's behind, reminds everyone, lets housemates question a tick, and leaves people out while they're away. Running a house is free. In Jonz a chore is called a John.

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out each week](/guide/deal)$md$, 'published'),
  ('shared-house-cleaning-checklist', 'A cleaning checklist for a shared house', 'Cleaning checklist', 'Each room''s jobs, and how often', 'What needs doing in a shared house, room by room, how often, and how much effort each job is.', 'sharing', '2026-12-12',
   $md$Most shared houses need the same dozen or so jobs. Here they are by room, with how often each usually needs doing and its effort in points (1 point is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour), so you can share them out fairly. A house of five or more usually needs the kitchen wiped twice a week.

## Kitchen

| Job | When | Points |
| --- | --- | --- |
| Wipe the counters, hob, sink and table | Every week, twice in a big house | 2 |
| Deep clean: oven, microwave, cupboard fronts and the floor | Every 2 weeks | 5 |
| Clear out the fridge | Every 2 weeks | 2 |
| Empty the kitchen bin | When it's full | 1 |

Washing up is better as a rule than a job: everyone washes their own dishes the same day.

## Bathroom

| Job | When | Points |
| --- | --- | --- |
| Clean the toilet, sink, shower, mirror and floor, and empty the bin | Every week | 4 |
| Wash the bath mat and shower curtain | Every 4 weeks | 2 |

A house with two bathrooms has two of these: share each between the people who use it.

## Floors and shared rooms

| Job | When | Points |
| --- | --- | --- |
| Vacuum and mop the kitchen, living room and hall | Every week | 3 |
| Tidy and dust the living room | Every week | 2 |
| Stairs and hallway | Every 2 weeks | 2 |

## Bins and supplies

| Job | When | Points |
| --- | --- | --- |
| Put the bins and recycling out the night before collection | Every week | 1 |
| Buy toilet paper, dish soap and cleaning supplies | Every 2 weeks | 1 |

Supplies are easiest from a kitty everyone puts the same into, so whoever buys them isn't out of pocket.

- [Who takes the bins out?](/articles/who-takes-the-bins-out)

## Make it yours

Start from this list, then cross out what your house doesn't have and add what it does: a garden, a balcony, a pet. Keep personal things off it: your own room, laundry and sheets are each person's own.

Then share it out by points, so that whoever cleans the bathroom isn't also doing the deep clean that week.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [How to split chores fairly with housemates](/articles/split-chores-fairly-with-housemates)

## Doing it in Jonz

When you start a house, Jonz can set up a list like this one for you, or you describe your house and it suggests one. Each job has its points and how often it comes round, and the deal shares it out every week.

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)$md$, 'published'),
  ('who-takes-the-bins-out', 'Who takes the bins out? Sharing jobs that come up when they''re needed', 'Who takes the bins out', 'Jobs with no set day', 'The kitchen bin, the recycling and other jobs with no set day, and a fair way to share them between housemates.', 'sharing', '2026-12-12',
   $md$Put one person on call for the kitchen bin each week, and count being on call as a job like any other. Jobs with no set day, like a bin that fills twice one week and not at all the next, cause more arguments than the big jobs, because "whoever notices" always ends up being the same person.

## Why "whoever notices" fails

The tidiest person notices first, so they do it every time, and then resent it. The others honestly don't see it. Nobody is being lazy on purpose, but the work lands on one person.

## Put someone on call each week

One person is on call for the bin each week. Anyone who sees it's full tells them, and they have a few hours to take it out. Next week it's someone else's turn.

Count it like any other job. If the bin fills about three times a week, being on call is worth three small jobs, so whoever is on call gets a little less of the rest that week.

## Bin day is a different job

Putting the bins and recycling out for collection does have a day. Put it on the list as a weekly job, due the night before collection, and share it like the others. Bringing the bins back in can be part of the same job.

## Agree what full means

Most bin arguments are about when, not who. Agree it once:

- Full is when the lid won't close, or when it smells.
- Tie the bag and put a new one in.
- Rinse and flatten what goes in the recycling.

## Doing it in Jonz

In Jonz these are on-call Johns. Each week one person is on call for each. Anyone can flag that it needs doing, and whoever is on call has a set number of hours to do it. It counts toward their fair share like any other John, and after a few weeks Jonz counts how often it really comes up.

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How on-call Johns work](/guide/on_call)$md$, 'published'),
  ('chores-when-a-housemate-is-away', 'Fair chores when a housemate is away or works odd hours', 'When someone is away', 'Holidays, night shifts and exams', 'Holidays, night shifts and exams: how to keep a chore split fair when people aren''t always home.', 'sharing', '2026-12-12',
   $md$When a housemate is away, leave them out of that week's jobs, and have them make up their share a little at a time once they're back. The house still needed cleaning while they were gone, but nobody wants a pile of jobs on their first day home.

## Leave out whoever is away

Ask everyone to say when they'll be away, before the week's jobs are shared out. Nobody gets a job that's due on a day they're not there, and nobody else is left covering a job that was never going to get done.

## Make it up a little at a time

Someone back from two weeks away has done two weeks less than everyone else. Fair is that they catch up, but gradually: a little more than usual each week until they're level, never double.

Some houses let short trips go and only count longer ones. Agree which, once, so it isn't argued each time.

## Night shifts and odd hours

Give each job a day and a time, and let people say which days suit them and which jobs they'd rather do. A job due at nine in the evening is no good to someone who works nights, and someone who's home in the daytime may be glad to take the jobs that need doing then.

## Swaps for a busy week

Let anyone ask to swap one of their jobs for one of someone else's that week. Nothing changes until the other person says yes, so nobody finds a job they didn't agree to.

## Exams and hard weeks

Agree a lighter week out loud, made up later, rather than jobs being quietly skipped. Skipped jobs are what make housemates resent each other; an agreed lighter week isn't.

- [How to split chores fairly with housemates](/articles/split-chores-fairly-with-housemates)

## Doing it in Jonz

In Jonz you book time away on the Time away page, and you're left out of the deal on those days. Your share for them is made up when you're back, a little each week, in full or in part as the house's rules say. Everyone can set the days that suit them, their best time and the Johns they'd rather do, and anyone can offer a swap.

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How time away works](/guide/time_away)$md$, 'published'),
  ('housemate-not-doing-chores', 'What to do when a housemate doesn''t do their chores', 'Someone not doing theirs', 'Talk early, then fix the split', 'How to raise it without a fight, what to change about the list, and when a consequence helps.', 'sharing', '2026-12-12',
   $md$When a housemate keeps skipping chores, start with the list, not the person: make sure each job was clearly theirs, make it easy to do and easy to see, and raise it early, about the job. Only then agree a consequence, together. You're not alone: in a 2026 poll of 2,000 people who had shared a house, 22% named housemates not doing chores as one of their biggest annoyances.

## Check it was clearly theirs

Is it written down who does what this week? "Whoever's free" and "we all just clean up" leave a job with no owner, and a job with no owner doesn't get done. If it isn't written down, write it down first, and give every job a day.

- [How to split chores fairly with housemates](/articles/split-chores-fairly-with-housemates)

## Talk early, and in person

One missed job is a reminder; three is a pattern. Raise it after the second, face to face rather than in the group chat, and about the job: "The bathroom didn't get done this week, can you do it tomorrow?", not "You never clean".

Ask if something has changed. A new job, exams or a hard month explain a lot, and a lighter week agreed out loud is better than jobs quietly skipped.

## Make it easy to do

Remind people on the day, give jobs on days they're home, and let them swap a job in a busy week. Someone who works nights shouldn't get the job that's due at nine in the evening.

## Make it easy to see

Keep one list where everyone ticks what they did, and where anyone can say "that wasn't done" about a tick: about a job, never about a person. When everyone's work is on the list, it stops being one person's word against another's, and the people who do their share can see that they do.

## Agree a consequence early

Some houses agree a small cost for a late or missed job, paid to the housemates who had to live with it or who did it instead. It works when everyone agrees it in advance, it's small and it's capped. It doesn't work as a punishment made up in the middle of an argument.

- [Should housemates put money on chores?](/articles/putting-money-on-chores)

## When nothing changes

If a housemate still doesn't do their share after all that, it's no longer a chore problem. Talk about it as a house, write down what you agreed, and talk about whether the house still works for everyone before the lease comes up for renewal.

- [What to put in a housemate agreement](/articles/housemate-agreement)

## Doing it in Jonz

Jonz gives every John an owner each week and reminds them. Anyone can question a tick, and the house votes on it. Once a John is a few hours overdue, someone else can cover it and get its points, and a missed John comes back once to whoever missed it. With the House Pass, a house can also put money on it.

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [Late and missed Johns](/guide/late_and_missed)

## Sources

The 22% is from a OnePoll survey of 2,000 adults who had lived in a shared home in the last ten years, reported by the [Yorkshire Post](https://www.yorkshirepost.co.uk/read-this/brits-biggest-houseshare-icks-revealed-9330182) on 4 November 2026.$md$, 'published'),
  ('putting-money-on-chores', 'Should housemates put money on chores?', 'Putting money on it', 'A small stake, and how it''s split', 'How a small cost for late or missed chores works, when it helps, and how to keep it fair: small, agreed and capped.', 'sharing', '2026-12-12',
   $md$A little money on chores can work: not as a fine to punish someone, but as a small, agreed cost for a late or missed job, paid to the housemates who did the work. It works when it's small, when everyone agreed it before the first week, and when nobody can lose more than a set amount in a month.

## Why it can work

A small cost turns "I'll do it later" into a real choice. Paid to the others, it makes up for the job rather than punishing anyone. And it ends the argument: the job was missed, the cost is known, and everyone moves on.

## When it doesn't

- When it's big enough to hurt.
- When one person sets it for everyone else.
- When nobody agreed what done means.
- When someone who's away or ill pays for jobs they couldn't do.
- When one housemate can easily afford it and another can't.

## Rules that keep it fair

- Agree it together before the first week.
- Keep it small: in Jonz a new house starts at <Fact name="late" /> for a late job and <Fact name="missed" /> for a missed one.
- Cap it: nobody loses more than a set amount a month (<Fact name="stake" /> in a new Jonz house).
- Pay it to the rest of the house, or to whoever did the job instead, never into a pot one person keeps.
- Leave out time away.
- Settle up once a month, not after every job.

## A worked example

Four housemates each stake <Fact name="stake" /> a month. Nobody pays it in; it's only the most anyone can lose. Sam is late with one job (<Fact name="late" />) and misses another (<Fact name="missed" />), so Sam owes <Fact name="exampleOwed" />, shared between the other three: about <Fact name="exampleEach" /> each. At the end of the month the house settles up once, with the fewest payments.

## Points instead of money

Plenty of houses never put money on it. A list where everyone can see who has done how much is often enough on its own: most people do their share once it shows.

- [How to split chores fairly with housemates](/articles/split-chores-fairly-with-housemates)

## Doing it in Jonz

In Jonz the money is the Stake. Everyone stakes the same each month, late and missed Johns cost a set amount, and what someone forfeits is shared between the rest of the house at the end of the month. Jonz works out who owes whom and suggests the fewest payments; it never moves money itself. The Stake comes with the House Pass (<Fact name="passYearly" /> a year for the whole house, with a free month first). Without it, a house keeps score in points.

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How the Stake works](/guide/stake)$md$, 'published'),
  ('housemate-agreement', 'What to put in a housemate agreement', 'Housemate agreement', 'Chores, guests, bills, quiet hours', 'The six things to agree before you sign a lease together: chores, guests, bills, quiet hours, shared supplies and what happens when it goes wrong.', 'sharing', '2026-12-12',
   $md$A housemate (or roommate) agreement is a short list of how you'll live together, written before you move in: who does which chores, how long guests can stay, how bills are split and paid, quiet hours, shared supplies, and what you'll do when something goes wrong. It's not a legal contract; it's what you agree between you, so no one has to guess later.

## Chores

List the jobs, how often each comes round and how they're shared: taking turns, or each week to whoever has done least. Say what done means for the bathroom and the kitchen.

- [How to split chores fairly with housemates](/articles/split-chores-fairly-with-housemates)

## Guests

How many nights a week a guest can stay, and whether to tell everyone the same day, the day before, or ask first. A partner who stays most nights is using the kitchen, the bathroom and the hot water: agree when that becomes a share of the bills.

## Bills and rent

Whether rent and bills are split equally or by room size, who pays each bill and how everyone pays them back, and how soon. A shared account or one person paid back within a week both work; what doesn't work is nobody knowing.

## Quiet hours

When the house is quiet on weeknights and at weekends, on the 24-hour clock so nobody argues about what late means.

## Shared food and supplies

Which food is shared, if any, and how cleaning supplies and toilet paper are bought: a kitty everyone puts the same into is simplest.

## When it goes wrong

Agree how you'll raise a problem (in person, not in the group chat), and what happens when jobs are missed. Agreeing it while everyone gets on is much easier than in the middle of a row.

- [What to do when a housemate doesn't do their chores](/articles/housemate-not-doing-chores)

## Write it down for everyone

Put it in the group chat, so everyone has the same copy. The free house rules maker writes it out for you from a few choices, with no sign-in, and its chores can start your house in Jonz.

- [The free house rules maker](/tools/house-rules)
- [The free fair chore split](/tools/chore-split)$md$, 'published'),
  ('jonz-vs-flatastic-sweepy-tody', 'Jonz compared with Flatastic, Sweepy and Tody', 'Compared with other apps', 'Flatastic, Sweepy and Tody', 'Four apps for sharing housework side by side: what each is best for, what it costs and where it runs. Checked 12 December 2026.', 'compare', '2026-12-12',
   $md$Flatastic suits a flat share that wants chores, a shopping list and shared costs in one app. Sweepy and Tody suit a home that wants a cleaning schedule room by room. Jonz suits housemates who want the chores dealt out fairly each week and checked by each other. We make Jonz, so read this knowing that; we've tried to say plainly where each of the others is the better choice.

## At a glance

- **Jonz:** for housemates who want chores shared fairly and checked. Free, or House Pass <Fact name="passYearly" /> a year for the whole house. Any phone or computer, in the browser.
- **Flatastic:** for a flat share that wants chores, shopping and costs in one place. Free with ads, or Premium for everyone $34.99 a year. iPhone and Android.
- **Sweepy:** for a cleaning schedule for each room and person. Free to download, or Premium $19.99 a year or $3.99 a month. iPhone and Android.
- **Tody:** for cleaning when a room needs it, not on a set day. Free to download, with plans for a household from $24.99. iPhone and Android.

## Jonz

Jonz deals a house's chores out every week by effort points and by who has done least so far, so everyone ends up doing about the same. Housemates tick what they did and can question each other's ticks, and people who are away are left out and catch up later. With the House Pass a house can put a little money on it (the Stake), add photo proof and get a monthly report.

**Where it falls short:** no shopping list and no shared expenses (it copies the month's money to Splitwise instead), and no App Store or Google Play app yet: it runs in the browser and can be added to the home screen.

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How Jonz deals the jobs out](/guide/deal)

## Flatastic

Flatastic covers the whole flat share: a chore plan with turns, repeats and reminders, a shared shopping list, shared expenses and a pinboard. Premium removes the ads and adds a chore history, notes and more shopping lists; one person can have it ($1.99 a month or $18.49 a year) or the whole flat ($6.49 a month or $34.99 a year).

**Choose it if** you want chores, shopping and bills in one app and turns are fair enough for your house.

## Sweepy

Sweepy builds a cleaning schedule room by room, shows how clean each room is, and splits the jobs between the people in a home, each with a daily list. It has a leaderboard you can turn off, and coins for finishing jobs that buy things for a virtual home. Premium is $19.99 a year or $3.99 a month, with a short free trial.

**Choose it if** you want a detailed cleaning schedule, especially as a couple or a family.

## Tody

Tody schedules each job by when it's needed rather than on a set day, showing which rooms are getting dirty. Everyone in a household can check in to claim the jobs they did, and FairShare helps a household agree how to share them. Premium for one person is $9.99; household plans run from $24.99 (two people) to $79.99, and a review lists them as yearly.

**Choose it if** you'd rather clean by need than by a weekly list.

## Which to choose

- **Chores, shopping and bills in one place:** Flatastic.
- **A cleaning schedule room by room:** Sweepy or Tody.
- **Chores dealt out fairly each week in a house of housemates, with a way to check them:** Jonz.

## How we compared

On 12 December 2026 we read each app's US App Store listing and Google Play listing, Flatastic's own Premium page, and iTechGuides' review for Tody's plans. Prices are the US stores' before tax, and they change; check the store before you buy. We haven't counted features each app only mentions in reviews. If something here is wrong or out of date, email [support@jonz.app](mailto:support@jonz.app) and we'll fix it.

- [Flatastic on the App Store](https://apps.apple.com/us/app/id840810742), [on Google Play](https://play.google.com/store/apps/details?id=com.flatastic.app) and [Flatastic Premium](https://www.flatastic-app.com/en/premium/)
- [Sweepy on the App Store](https://apps.apple.com/us/app/id1498897320) and [on Google Play](https://play.google.com/store/apps/developer?id=Appsent)
- [Tody on the App Store](https://apps.apple.com/us/app/-/id595339588) and [iTechGuides on Tody](https://www.itechguides.com/products/tody/)$md$, 'published'),
  ('chore-chart-for-2-housemates', 'A fair chore chart for 2 housemates', 'Chore chart for 2 housemates', '7 jobs over four weeks', 'A ready-made month of chores for 2 housemates or roommates, shared out evenly by how much work each job is.', 'charts', '2026-12-12',
   $md$Here's a month of chores for a house of 2, shared out so everyone does about the same amount of work. <ChoreChart size="2" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="2" show="jobs" />

Points are effort: 1 is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour. Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

## Week 1

<ChoreChart size="2" show="week" week="1" />

## Week 2

<ChoreChart size="2" show="week" week="2" />

## Week 3

<ChoreChart size="2" show="week" week="3" />

## Week 4

<ChoreChart size="2" show="week" week="4" />

## How it evens out

<ChoreChart size="2" show="points" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## A house of 2

With two of you it's tempting to split the house in half for good: one does the kitchen, the other the bathroom. Swapping the jobs round means you each know how long the other's take, which is where most arguments between two people start.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in. Starting a house in Jonz carries the list in, and Jonz deals it out every week from then on.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)
- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)$md$, 'published'),
  ('chore-chart-for-3-housemates', 'A fair chore chart for 3 housemates', 'Chore chart for 3 housemates', '7 jobs over four weeks', 'A ready-made month of chores for 3 housemates or roommates, shared out evenly by how much work each job is.', 'charts', '2026-12-12',
   $md$Here's a month of chores for a house of 3, shared out so everyone does about the same amount of work. <ChoreChart size="3" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="3" show="jobs" />

Points are effort: 1 is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour. Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

## Week 1

<ChoreChart size="3" show="week" week="1" />

## Week 2

<ChoreChart size="3" show="week" week="2" />

## Week 3

<ChoreChart size="3" show="week" week="3" />

## Week 4

<ChoreChart size="3" show="week" week="4" />

## How it evens out

<ChoreChart size="3" show="points" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## A house of 3

Three is where taking turns goes wrong: with jobs that come round every two weeks, a strict order keeps handing the same big job to the same person. Sharing by points, as this chart does, fixes that.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in. Starting a house in Jonz carries the list in, and Jonz deals it out every week from then on.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)
- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)$md$, 'published'),
  ('chore-chart-for-4-housemates', 'A fair chore chart for 4 housemates', 'Chore chart for 4 housemates', '9 jobs over four weeks', 'A ready-made month of chores for 4 housemates or roommates, shared out evenly by how much work each job is.', 'charts', '2026-12-12',
   $md$Here's a month of chores for a house of 4, shared out so everyone does about the same amount of work. <ChoreChart size="4" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="4" show="jobs" />

Points are effort: 1 is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour. Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

## Week 1

<ChoreChart size="4" show="week" week="1" />

## Week 2

<ChoreChart size="4" show="week" week="2" />

## Week 3

<ChoreChart size="4" show="week" week="3" />

## Week 4

<ChoreChart size="4" show="week" week="4" />

## How it evens out

<ChoreChart size="4" show="points" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## A house of 4

Four people use the kitchen enough to need it wiped twice a week, so this list has a second kitchen wipe-down and a living room tidy. Each of you still has only a job or two a week.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in. Starting a house in Jonz carries the list in, and Jonz deals it out every week from then on.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)
- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)$md$, 'published'),
  ('chore-chart-for-5-housemates', 'A fair chore chart for 5 housemates', 'Chore chart for 5 housemates', '10 jobs over four weeks', 'A ready-made month of chores for 5 housemates or roommates, shared out evenly by how much work each job is.', 'charts', '2026-12-12',
   $md$Here's a month of chores for a house of 5, shared out so everyone does about the same amount of work. <ChoreChart size="5" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="5" show="jobs" />

Points are effort: 1 is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour. Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

## Week 1

<ChoreChart size="5" show="week" week="1" />

## Week 2

<ChoreChart size="5" show="week" week="2" />

## Week 3

<ChoreChart size="5" show="week" week="3" />

## Week 4

<ChoreChart size="5" show="week" week="4" />

## How it evens out

<ChoreChart size="5" show="points" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## A house of 5

Five people usually means two bathrooms and a busy kitchen, so this list cleans both bathrooms every week. If you share one bathroom, cross the second off.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in. Starting a house in Jonz carries the list in, and Jonz deals it out every week from then on.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)
- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)$md$, 'published'),
  ('chore-chart-for-6-housemates', 'A fair chore chart for 6 housemates', 'Chore chart for 6 housemates', '11 jobs over four weeks', 'A ready-made month of chores for 6 housemates or roommates, shared out evenly by how much work each job is.', 'charts', '2026-12-12',
   $md$Here's a month of chores for a house of 6, shared out so everyone does about the same amount of work. <ChoreChart size="6" show="spread" /> It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.

## The chores

<ChoreChart size="6" show="jobs" />

Points are effort: 1 is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour. Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.

## Week 1

<ChoreChart size="6" show="week" week="1" />

## Week 2

<ChoreChart size="6" show="week" week="2" />

## Week 3

<ChoreChart size="6" show="week" week="3" />

## Week 4

<ChoreChart size="6" show="week" week="4" />

## How it evens out

<ChoreChart size="6" show="points" />

No single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.

## A house of 6

With six there's less for each of you: most weeks everyone has one or two jobs, and it evens out over the month. A house of six usually has two bathrooms and stairs, so both are on the list.

## Make it yours

Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in. Starting a house in Jonz carries the list in, and Jonz deals it out every week from then on.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [A cleaning checklist for a shared house](/articles/shared-house-cleaning-checklist)
- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)$md$, 'published');

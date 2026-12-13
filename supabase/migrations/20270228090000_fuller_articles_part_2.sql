-- Fuller articles, part 2 (13 December 2026): the other seven articles to
-- the standard part 1 began (Glyn: "apply the same set of standards to all
-- articles"; docs/specs/articles.md): the answer first, a worked example,
-- diagrams drawn from the code (who's on call for the bin, catching up
-- after time away, a month's Stake shared out, a John from due to missed, a
-- month of jobs by kind, the house rules maker's sample), the questions
-- people ask, and the app in Doing it in Jonz. The comparison's Which to
-- choose becomes a signpost.
--
-- As in part 1, each is only rewritten if its words are still the ones it
-- was written with, so an article the owner has edited since keeps the
-- owner's words, and running this again changes nothing. Each says when it
-- was updated.

update public.articles set body = $md$Put one person on call for the kitchen bin each week, and count being on call as a job like any other. Jobs with no set day, like a bin that fills twice one week and not at all the next, cause more arguments than the big jobs, because "whoever notices" always ends up being the same person.

## Why "whoever notices" fails

The tidiest person notices first, so they do it every time, and then resent it. The others honestly don't see it. Nobody is being lazy on purpose, but the work lands on one person.

## Put someone on call each week

One person is on call for the bin each week. Anyone who sees it's full tells them, and they have a few hours to take it out. Next week it's someone else's turn.

<Diagram name="on-call" />

Count it like any other job. If the bin fills about three times a week, being on call is worth three small jobs, so whoever is on call gets a little less of the rest that week.

## A worked example

Alex, Sam, Jo and Priya share a house, and this week Alex is on call for the kitchen bin. On Tuesday evening Jo finds it full and tells Alex, who has until Wednesday morning to take it out. It fills again on Friday and again on Sunday, and each time it's Alex's. Being on call counted as 3 points of Alex's week, so Alex had 3 points less of the cleaning. Next week it's Sam.

## Bin day is a different job

Putting the bins and recycling out for collection does have a day. Put it on the list as a weekly job, due the night before collection, and share it like the others. Bringing the bins back in can be part of the same job.

## Agree what full means

Most bin arguments are about when, not who. Agree it once:

- Full is when the lid won't close, or when it smells.
- Tie the bag and put a new one in.
- Rinse and flatten what goes in the recycling.

## Questions people ask

**What if whoever is on call goes away?** Don't put anyone on call for a week they're away. If they leave part way through, whoever is home and has done least takes it, and it counts toward their share instead.

**What if the bin fills every day?** Then being on call is worth more: count it each time it fills. A bin that fills every day is seven small jobs a week, or a sign the house needs a bigger bin.

**Who brings the bins back in?** Make it part of the job of putting them out, so it's never nobody's.

**Does the recycling need its own person?** Only if it fills at a different pace. Otherwise whoever is on call for the bin takes the recycling too.

## Doing it in Jonz

In Jonz these are on-call Johns. Each week the deal puts one person on call for each, by who has done least. Anyone can flag that it needs doing, and whoever is on call has a set number of hours to do it, 12 to start with. It counts toward their fair share like any other John, and after a few weeks Jonz counts how often it really comes up.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: Bins out at the top, then the rest of the week" caption="Today in Jonz: Bins out is yours, due tomorrow evening." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How on-call Johns work](/guide/on_call)$md$, shows_updated = true
  where slug = 'who-takes-the-bins-out' and md5(body) = 'e8bc03648908c71151fdb2b337847099';

update public.articles set body = $md$When a housemate is away, leave them out of that week's jobs, and have them make up their share a little at a time once they're back. The house still needed cleaning while they were gone, but nobody wants a pile of jobs on their first day home.

## Leave out whoever is away

Ask everyone to say when they'll be away, before the week's jobs are shared out. Nobody gets a job that's due on a day they're not there, and nobody else is left covering a job that was never going to get done.

## Make it up a little at a time

Someone back from two weeks away has done two weeks less than everyone else. Fair is that they catch up, but gradually: a little more than usual each week until they're level, never double.

<Diagram name="catch-up" />

Some houses let short trips go and only count longer ones, or make up only half. Agree which, once, so it isn't argued each time.

## A worked example

Priya usually does about 10 points of jobs a week. Priya goes home for two weeks over the holidays, the other three keep the house going, and Priya comes back 20 points behind. Each week after that Priya is given up to 15 points, half as much again as usual and never more, and after four weeks Priya is level. Then it's back to a usual 10.

## Night shifts and odd hours

Give each job a day and a time, and let people say which days suit them and which jobs they'd rather do. A job due at nine in the evening is no good to someone who works nights, and someone who's home in the daytime may be glad to take the jobs that need doing then.

## Swaps for a busy week

Let anyone ask to swap one of their jobs for one of someone else's that week. Nothing changes until the other person says yes, so nobody finds a job they didn't agree to.

## Exams and hard weeks

Agree a lighter week out loud, made up later, rather than jobs being quietly skipped. Skipped jobs are what make housemates resent each other; an agreed lighter week isn't.

- [How to split chores fairly with housemates](/articles/split-chores-fairly-with-housemates)

## Questions people ask

**Should a weekend away count?** Most houses let a night or two go and count anything longer. What matters is that everyone's trips count the same way.

**What if someone is away half the time?** Making it up in full only works if they're home enough to do it. A house with someone away a lot often makes up half, so they still do their part on the days they're home without falling further behind.

**What if they're ill?** Being ill at home isn't time away. Let them swap jobs or take a lighter week, agreed out loud, and make it up later.

**Who decides how much is made up?** The whole house, before anyone's first trip. Write it into your housemate agreement.

- [What to put in a housemate agreement](/articles/housemate-agreement)

## Doing it in Jonz

In Jonz you book time away on the Time away page, and you're left out of the deal on those days. Your share for them is made up when you're back, a little each week, in full or in part as the house's rules say. Everyone can set the days that suit them, their best time and the Johns they'd rather do, and anyone can offer a swap.

<Figure src="/site-assets/phones/ask.webp" alt="Ask Jonz on a phone: Sam is 4 points behind, so the next deal gives Sam a bit more" caption="Ask Jonz says who's behind, and the next deal gives them a bit more." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How time away works](/guide/time_away)$md$, shows_updated = true
  where slug = 'chores-when-a-housemate-is-away' and md5(body) = '756932c091f603d523097eb8c7b590a2';

update public.articles set body = $md$A little money on chores can work: not as a fine to punish someone, but as a small, agreed cost for a late or missed job, paid to the housemates who did the work. It works when it's small, when everyone agreed it before the first week, and when nobody can lose more than a set amount in a month.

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

<Diagram name="stake-split" />

## Points instead of money

Plenty of houses never put money on it. A list where everyone can see who has done how much is often enough on its own: most people do their share once it shows.

- [How to split chores fairly with housemates](/articles/split-chores-fairly-with-housemates)

## Questions people ask

**How much should it be?** Small enough that nobody would argue about paying it, and capped. A new Jonz house starts at <Fact name="late" /> for a late job, <Fact name="missed" /> for a missed one and <Fact name="stake" /> a month at most.

**Where does the money go?** To the rest of the house, or to whoever did the job instead. That way a missed job pays for itself, and nobody keeps a pot.

**What if someone can't afford it?** Then it's too big. Lower it for everyone, or keep score in points instead.

**Can you make a housemate pay?** Not really, and it's better not to try. It's an agreement between you, so it only works while everyone keeps agreeing to it. If someone stops agreeing, stop it for everyone.

**Do we have to settle up every month?** Once a month keeps it small. Some houses add it to Splitwise with the rest of their bills.

## Doing it in Jonz

In Jonz the money is the Stake. Everyone stakes the same each month, late and missed Johns cost a set amount, and what someone forfeits is shared between the rest of the house at the end of the month. Jonz works out who owes whom and suggests the fewest payments; it never moves money itself. The Stake comes with the House Pass (<Fact name="passYearly" /> a year for the whole house, with a free month first). Without it, a house keeps score in points.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: Bins out, due tomorrow at 20:00, $1 if late" caption="Today in Jonz: each John says when it's due, and what it costs if it's late." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [How the Stake works](/guide/stake)$md$, shows_updated = true
  where slug = 'putting-money-on-chores' and md5(body) = 'c68b0b2f79fac3f8571f0116dec09233';

update public.articles set body = $md$When a housemate keeps skipping chores, start with the list, not the person: make sure each job was clearly theirs, make it easy to do and easy to see, and raise it early, about the job. Only then agree a consequence, together. You're not alone: in a 2026 poll of 2,000 people who had shared a house, 22% named housemates not doing chores as one of their biggest annoyances.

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

Agree what happens to a job that's late before it happens: fewer points, a small cost, or someone else doing it and getting the credit. Here's how a new Jonz house has it:

<Diagram name="late-and-missed" />

Some houses add a small cost for a late or missed job, paid to the housemates who had to live with it or who did it instead. It works when everyone agrees it in advance, it's small and it's capped. It doesn't work as a punishment made up in the middle of an argument.

- [Should housemates put money on chores?](/articles/putting-money-on-chores)

## A worked example

Jo's bathroom clean is due on Saturday at 18:00, and Saturday goes by. At 21:00 it's three hours late, so anyone else can cover it. Sam does it on Sunday morning and gets its 4 points. It counts as missed for Jo, and in a house with a Stake, Jo's <Fact name="missed" /> goes to Sam at the end of the month. Nobody had to argue about it, and next week the list is fair again.

## When nothing changes

If a housemate still doesn't do their share after all that, it's no longer a chore problem. Talk about it as a house, write down what you agreed, and talk about whether the house still works for everyone before the lease comes up for renewal.

- [What to put in a housemate agreement](/articles/housemate-agreement)

## Questions people ask

**What if they say they did it?** Anyone can say a tick wasn't done, and the house decides, about the job rather than the person. In Jonz the housemates vote, and a tie goes to the tick.

**Should we just do it ourselves?** Once, maybe. Doing it every time teaches the house it'll get done anyway. If you do it, count it: you did their share, so it should show.

**What if it's always the same job?** Some people hate one job. Let them swap it for another worth the same points, as long as someone agrees.

**Is it worth falling out over?** Usually it doesn't come to that. Most people do their share once it's clearly theirs and everyone can see it.

## Doing it in Jonz

Jonz gives every John an owner each week and reminds them. Anyone can question a tick, and the house votes on it. Once a John is a few hours overdue, someone else can cover it and get its points, and a missed John comes back once to whoever missed it. With the House Pass, a house can also put money on it.

<Figure src="/site-assets/phones/ask.webp" alt="Ask Jonz on a phone: what's left this week, and Sam is 4 points behind" caption="Ask Jonz what's left this week, and whether anyone is behind." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)
- [Late and missed Johns](/guide/late_and_missed)

## Sources

The 22% is from a OnePoll survey of 2,000 adults who had lived in a shared home in the last ten years, reported by the [Yorkshire Post](https://www.yorkshirepost.co.uk/read-this/brits-biggest-houseshare-icks-revealed-9330182) on 4 November 2026.$md$, shows_updated = true
  where slug = 'housemate-not-doing-chores' and md5(body) = 'efe120aaabeb5db30da56dcc32406fbd';

update public.articles set body = $md$A housemate (or roommate) agreement is a short list of how you'll live together, written before you move in: who does which chores, how long guests can stay, how bills are split and paid, quiet hours, shared supplies, and what you'll do when something goes wrong. It's not a legal contract; it's what you agree between you, so no one has to guess later.

## An example

Here's what the free house rules maker writes for a house of three before anything is changed. Keep what suits your house, change what doesn't, and add your own lines.

<Diagram name="sample-agreement" />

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
- [The free fair chore split](/tools/chore-split)

## Questions people ask

**Is a housemate agreement legally binding?** Usually not, and it isn't meant to be: it's what you've agreed between you. Your lease or tenancy is the legal part.

**When should we write it?** Before anyone moves in is easiest, but any time works. The best time is before anyone is annoyed.

**What if someone breaks it?** Raise it the way the agreement says: in person, about the thing, not the person. If it keeps happening, talk about it as a house and change the agreement if it isn't working.

**How often should we change it?** Whenever someone moves in or out, and after any argument it didn't cover.

## Doing it in Jonz

The chores are the part of an agreement that needs keeping up every week. The house rules maker's chores can start your house in Jonz, which deals them out each week by points to whoever has done least, reminds everyone, and lets housemates question a tick, so that part keeps itself.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: the Johns that are yours this week, each with its day" caption="Today in Jonz: what's yours this week, and when it's due." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)$md$, shows_updated = true
  where slug = 'housemate-agreement' and md5(body) = '777b643db909be4a052b7626de3b28aa';

update public.articles set body = $md$Most shared houses need the same dozen or so jobs. Here they are by room, with how often each usually needs doing and its effort in points (1 point is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour), so you can share them out fairly. A house of five or more usually needs the kitchen wiped twice a week.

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

## How much work it is

Add it up over a month and a shared house is more work than it looks, and most of it is in the kitchen. Here's a month of the list Jonz starts a flat share with, which is close to this one:

<Diagram name="month-by-kind" />

Shared between four, that's about 4 points each a week: about one bathroom clean. Nobody should be doing the kitchen every week while someone else only takes the bins out.

## Make it yours

Start from this list, then cross out what your house doesn't have and add what it does: a garden, a balcony, a pet. Keep personal things off it: your own room, laundry and sheets are each person's own.

Then share it out by points, so that whoever cleans the bathroom isn't also doing the deep clean that week.

- [The free fair chore split, with no sign-in](/tools/chore-split)
- [How to split chores fairly with housemates](/articles/split-chores-fairly-with-housemates)

## Questions people ask

**How often should a shared kitchen be cleaned?** A wipe-down every week, twice in a house of five or more, and a deep clean every two weeks.

**Should washing up be on the list?** Better as a rule than a job: everyone washes their own dishes the same day.

**What about the garden?** Add it if you have one, every two or four weeks, with points for how long it takes.

**Who buys the cleaning things?** Whoever's turn it is, from a kitty everyone puts the same into.

## Doing it in Jonz

When you start a house, Jonz can set up a list like this one for you, or you describe your house and it suggests one. Each job has its points and how often it comes round, and the deal shares it out every week.

<Figure src="/site-assets/phones/ask.webp" alt="Ask Jonz on a phone, offering to add Johns, change them or take some off" caption="Ask Jonz can add Johns, change them or take some off." />

- [Start a house in Jonz, free](/signin?next=%2Fhouse%2Fnew)$md$, shows_updated = true
  where slug = 'shared-house-cleaning-checklist' and md5(body) = '76d9c42eeaeadea56becc4069bd2395c';

update public.articles set body = $md$Flatastic suits a flat share that wants chores, a shopping list and shared costs in one app. Sweepy and Tody suit a home that wants a cleaning schedule room by room. Jonz suits housemates who want the chores dealt out fairly each week and checked by each other. We make Jonz, so read this knowing that; we've tried to say plainly where each of the others is the better choice.

## At a glance

- **Jonz:** for housemates who want chores shared fairly and checked. Free, or House Pass <Fact name="passYearly" /> a year for the whole house. Any phone or computer, in the browser.
- **Flatastic:** for a flat share that wants chores, shopping and costs in one place. Free with ads, or Premium for everyone $34.99 a year. iPhone and Android.
- **Sweepy:** for a cleaning schedule for each room and person. Free to download, or Premium $19.99 a year or $3.99 a month. iPhone and Android.
- **Tody:** for cleaning when a room needs it, not on a set day. Free to download, with plans for a household from $24.99. iPhone and Android.

## Jonz

Jonz deals a house's chores out every week by effort points and by who has done least so far, so everyone ends up doing about the same. Housemates tick what they did and can question each other's ticks, and people who are away are left out and catch up later. With the House Pass a house can put a little money on it (the Stake), add photo proof and get a monthly report.

Taking turns gives everyone the same jobs, but not the same work. Here's the difference for four housemates over a month:

<Diagram name="turns-vs-points" size="4" />

**Where it falls short:** no shopping list and no shared expenses (it copies the month's money to Splitwise instead), and no App Store or Google Play app yet: it runs in the browser and can be added to the home screen.

<Figure src="/site-assets/phones/today.webp" alt="Today in Jonz on a phone: Bins out to tick or prove with a photo, then the rest of the week" caption="Today in Jonz: what's yours this week, with a tick or a photo." />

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

<Signpost ways="Chores, shopping and bills in one place: Flatastic | A cleaning schedule room by room: Sweepy or Tody | Chores dealt out fairly each week, and checked: Jonz" />

## Questions people ask

**Is there a free one?** All four can be used free. Flatastic shows ads unless you pay, Sweepy and Tody keep some features for paying users, and running a house in Jonz is free, with the House Pass for extras.

**Which works on any phone?** Jonz runs in the browser on any phone or computer and can be added to the home screen. The others are iPhone and Android apps.

**Which suits a couple or a family?** Sweepy or Tody if you want a cleaning schedule. Jonz has a version for families too, with pocket money for Johns.

## How we compared

On 12 December 2026 we read each app's US App Store listing and Google Play listing, Flatastic's own Premium page, and iTechGuides' review for Tody's plans. Prices are the US stores' before tax, and they change; check the store before you buy. We haven't counted features each app only mentions in reviews. If something here is wrong or out of date, email [support@jonz.app](mailto:support@jonz.app) and we'll fix it.

- [Flatastic on the App Store](https://apps.apple.com/us/app/id840810742), [on Google Play](https://play.google.com/store/apps/details?id=com.flatastic.app) and [Flatastic Premium](https://www.flatastic-app.com/en/premium/)
- [Sweepy on the App Store](https://apps.apple.com/us/app/id1498897320) and [on Google Play](https://play.google.com/store/apps/developer?id=Appsent)
- [Tody on the App Store](https://apps.apple.com/us/app/-/id595339588) and [iTechGuides on Tody](https://www.itechguides.com/products/tody/)$md$, shows_updated = true
  where slug = 'jonz-vs-flatastic-sweepy-tody' and md5(body) = 'b371b77f4a6b42330f4e2941545e5ed8';

-- Part 1's rewrite of How to split chores fairly checked for the wrong
-- original words (they ended in a new line the article never had), so it
-- left the article as it was. The same rewrite, checking for the words the
-- article was written with (20270219090000_articles.sql).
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
  where slug = 'split-chores-fairly-with-housemates' and md5(body) = 'bce12ebfcfa6967d3eae814ab1d36531';

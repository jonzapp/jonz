-- The guide moves into pages (14 December 2026, thread "Make the guide
-- editable like articles"). Glyn: put the guides in "articles of type
-- guide" and use the same models. A page is now an article (the site's) or
-- a guide page (how Jonz works, read in the app, by Ask Jonz and by an app
-- connected over MCP), in a language, English and French to start: one row
-- for each page in each language, matched by its slug, and a page not
-- written in a language yet is read in English.
--
-- A guide page's words hold the house's own numbers as blocks (<Fact>,
-- <When>, <Tour>, <Words>: packages/core/src/page-blocks.ts), filled in for
-- each house when it's read, so every house reads what it read before. Its
-- topic is its section (start, how, money, family), position its place in
-- the guide, and shows_for which houses list it (a family's has no Stake to
-- settle; only a family reads about families).
--
-- The 18 pages go in as the app told them until today, word for word
-- (checked for 10,368 house setups), save one line under a title that named
-- admins: "Undoing a move, and resets", for any house. The admin pages keep
-- to articles until the Site page shows a page's type (part 2).

-- --- The table ----------------------------------------------------------------------------

alter table public.pages
  add column kind text not null default 'article' constraint pages_kind_check check (kind in ('article', 'guide')),
  add column language text not null default 'en' constraint pages_language_check check (language in ('en', 'fr')),
  add column position integer not null default 0 constraint pages_position_check check (position >= 0),
  add column shows_for text not null default 'everyone' constraint pages_shows_for_check check (shows_for in ('everyone', 'housemates', 'family'));

-- A guide page's line sits under its title in the guide's list, which takes a longer one (French runs to 47).
alter table public.pages drop constraint pages_meta_check;
alter table public.pages add constraint pages_meta_check check (length(btrim(meta)) between 1 and (case kind when 'guide' then 50 else 37 end));

-- One page in each language at an address: an article and a guide page may share one, as may a page's languages.
alter table public.pages drop constraint pages_slug_key;
alter table public.pages add constraint pages_kind_slug_language_key unique (kind, slug, language);

comment on table public.pages is 'What the owner writes for people to read, in MDX: the site''s articles and the guide''s pages, one row for each page in each language. Everyone reads the published ones, the admin pages every one.';
comment on column public.pages.kind is 'article, on the site (jonz.app/articles), or guide, how Jonz works (the app''s guide, Ask Jonz, read_page).';
comment on column public.pages.language is 'The language it''s written in. A page not written in someone''s language is read in English.';
comment on column public.pages.topic is 'An article''s topic on the site; a guide page''s section (start, how, money, family).';
comment on column public.pages.position is 'A guide page''s place in the guide, first to last.';
comment on column public.pages.shows_for is 'Which houses list it: everyone, housemates or family.';
comment on column public.pages.body is 'Its words in MDX: Markdown and the blocks (Fact, When, Tour, Words, ChoreChart, Diagram, Figure).';

-- --- The admin pages keep to articles, until the Site page shows a page's type --------------

create or replace function public.owner_pages_matching(p_q text, p_topic text, p_state text)
returns setof public.pages
language sql stable
set search_path = ''
as $$
  select a.* from public.pages a
  where a.kind = 'article'
    and (p_topic is null or a.topic = p_topic)
    and (p_state is null or a.state = p_state)
    and (
      nullif(btrim(p_q), '') is null
      or a.title ilike '%' || btrim(p_q) || '%'
      or a.slug ilike '%' || btrim(p_q) || '%'
      or a.name ilike '%' || btrim(p_q) || '%'
      or a.meta ilike '%' || btrim(p_q) || '%'
    );
$$;

comment on function public.owner_pages_matching(text, text, text) is
  'The articles a search, topic and state pick out, as the caller may read them (the owner reads every one).';

create or replace function public.owner_page(p_id uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select to_jsonb(a) - 'created_at' from public.pages a where a.id = p_id and a.kind = 'article';
$$;

comment on function public.owner_page(uuid) is 'One article as the editor opens it, every field, draft or not; null when there''s none.';

create or replace function public.save_page(
  p_id uuid, p_slug text, p_title text, p_name text, p_meta text, p_about text,
  p_topic text, p_body text, p_state text, p_written_on date, p_shows_updated boolean
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.pages;
  new_row public.pages;
  new_slug text := lower(btrim(p_slug));
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.pages a
    where a.kind = 'article' and a.language = 'en'
      and a.id is distinct from p_id and (a.slug = new_slug or new_slug = any (a.old_slugs))
  ) then
    raise exception 'article_slug_taken';
  end if;

  if p_id is null then
    insert into public.pages (slug, title, name, meta, about, topic, body, state, written_on, shows_updated)
    values (
      new_slug, btrim(p_title), btrim(p_name), btrim(p_meta), btrim(p_about), p_topic, p_body,
      p_state, coalesce(p_written_on, current_date), coalesce(p_shows_updated, false)
    )
    returning * into new_row;
  else
    select * into old_row from public.pages a where a.id = p_id and a.kind = 'article' for update;
    if not found then
      raise exception 'not_found';
    end if;
    update public.pages a set
      slug = new_slug,
      -- A new address keeps the old one leading here; going back to an old one takes it off the list.
      old_slugs = case
        when old_row.slug = new_slug then old_row.old_slugs
        else array_append(array_remove(old_row.old_slugs, new_slug), old_row.slug)
      end,
      title = btrim(p_title),
      name = btrim(p_name),
      meta = btrim(p_meta),
      about = btrim(p_about),
      topic = p_topic,
      body = p_body,
      state = p_state,
      written_on = coalesce(p_written_on, old_row.written_on),
      shows_updated = coalesce(p_shows_updated, old_row.shows_updated)
    where a.id = p_id
    returning * into new_row;
  end if;

  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (
    auth.uid(), 'page.save', 'page', new_row.id::text,
    case when old_row.id is null then null else to_jsonb(old_row) - 'body' end, to_jsonb(new_row) - 'body'
  );
  return new_row.id;
end;
$$;

comment on function public.save_page(uuid, text, text, text, text, text, text, text, text, date, boolean) is
  'Save an article (a new one without an id): its words, address, topic and state. A new address keeps the old one leading to it. Owner only, in the audit log.';

create or replace function public.delete_page(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.pages;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  select * into old_row from public.pages a where a.id = p_id and a.kind = 'article' for update;
  if not found then
    raise exception 'not_found';
  end if;
  -- A published page has readers and links: archive it first, so deleting is never the first step.
  if old_row.state = 'published' then
    raise exception 'article_published';
  end if;
  delete from public.pages a where a.id = p_id;
  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (auth.uid(), 'page.delete', 'page', p_id::text, to_jsonb(old_row), null);
end;
$$;

comment on function public.delete_page(uuid) is 'Delete an article that isn''t published (archive it first). Owner only, in the audit log with its words.';

-- --- The guide's 18 pages, in English and French ------------------------------------------

insert into public.pages (kind, state, written_on, slug, language, title, name, meta, about, topic, position, shows_for, body)
select 'guide', 'published', date '2026-12-14', v.*
from (values
  ('today', 'en', 'Today', 'Today', 'Your next John, and what needs you', 'Your next John, and what needs you', 'start', 1, 'everyone', $md$Today is your own page: what’s yours to do, and what needs you.

<Tour name="today" />$md$),
  ('today', 'fr', 'Aujourd’hui', 'Aujourd’hui', 'Ton prochain John, et ce qui t’attend', 'Ton prochain John, et ce qui t’attend', 'start', 1, 'everyone', $md$Aujourd’hui, c’est ta page : ce que tu as à faire, et ce qui t’attend.

<Tour name="today" />$md$),
  ('week', 'en', 'The week', 'The week', 'Everyone’s Johns, and is it fair', 'Everyone’s Johns, and is it fair', 'start', 2, 'everyone', $md$The week shows the whole house: who has which John, and how it’s going.

<Tour name="week" />$md$),
  ('week', 'fr', 'La semaine', 'La semaine', 'Les Johns de tout le monde, et est-ce juste', 'Les Johns de tout le monde, et est-ce juste', 'start', 2, 'everyone', $md$La semaine montre toute la maison : qui a quel John, et comment ça avance.

<Tour name="week" />$md$),
  ('house', 'en', 'House', 'House', 'Standings, history and setting up', 'Standings, history and setting up', 'start', 3, 'everyone', $md$House is the house as a whole: how everyone’s doing, what’s been happening, and how it’s set up.

<Tour name="house" />

Track record, from History or the foot of Week, goes back to the first week, a week or a month at a time:

<Tour name="record" />

<When house="family">Parents set the house up:</When><When house="housemates">Admins set the house up:</When>

<Tour name="setUp" />$md$),
  ('house', 'fr', 'Maison', 'Maison', 'Le Classement, l’historique et la configuration', 'Le Classement, l’historique et la configuration', 'start', 3, 'everyone', $md$Maison, c’est la maison dans son ensemble : comment chacun s’en sort, ce qui s’est passé, et comment elle est configurée.

<Tour name="house" />

L’Historique des résultats, depuis Historique ou le bas de Semaine, remonte jusqu’à la première semaine, une semaine ou un mois à la fois :

<Tour name="record" />

<When house="family">Les parents configurent la maison :</When><When house="housemates">Les admins configurent la maison :</When>

<Tour name="setUp" />$md$),
  ('settings', 'en', 'Settings', 'Settings', 'Name, reminders, preferences and look', 'Name, reminders, preferences and look', 'start', 4, 'everyone', $md$Settings is the fourth tab: it’s about you, not the house.

- You: Your name, reminders, your preferences (the days that suit you, your best time and the Johns you’d rather or rather not, which the deal goes by), the monthly report by email (with the Pass), the look, the language, your password and signing out.
- Connected apps: Use Jonz from an AI assistant, such as Claude or ChatGPT.
- Help: This guide, the tours, and a way to report a problem or send an idea.
- Leave: Plan a move out, leave the house, or delete your account.$md$),
  ('settings', 'fr', 'Réglages', 'Réglages', 'Nom, rappels, préférences et apparence', 'Nom, rappels, préférences et apparence', 'start', 4, 'everyone', $md$Réglages est le quatrième onglet : il parle de toi, pas de la maison.

- Toi : Ton nom, tes rappels, tes préférences (les jours qui te conviennent, ton meilleur moment et les Johns que tu préfères ou pas, dont la distribution tient compte), le bilan du mois par e-mail (avec le Pass), l’apparence, la langue, ton mot de passe et la déconnexion.
- Apps connectées : Utilise Jonz depuis un assistant IA, comme Claude ou ChatGPT.
- Aide : Ce guide, les visites, et un moyen de signaler un problème ou d’envoyer une idée.
- Quitter : Prévoir un déménagement, quitter la maison ou supprimer ton compte.$md$),
  ('deal', 'en', 'How Johns are dealt', 'How Johns are dealt', 'Smart and Classic, every week', 'Smart and Classic, every week', 'how', 5, 'everyone', $md$The deal: at the start of each week Jonz deals the John list out between the people at home. This house uses <Fact name="dealMode" />.

- Smart: <Words id="week.steady.modeMeta.smart" />
- Classic: <Words id="week.steady.modeMeta.classic" />
- <Words id="week.steady.modeFoot" />
- Effort each week: <Words id="week.steady.budgetEach" />. <Words id="week.steady.budgetFoot" />
- Who gets a John is decided by fair shares: whoever is furthest behind, skipping anyone who did it last time when someone else is as far behind, and anyone already handed the most extra a week gives.
- A group’s Johns are evened out within the group, apart from the rest: a group John goes to whoever in the group is furthest behind on that group’s Johns.
- In Classic, whoever’s turn it is can be dealt up to half the budget over, so a John doesn’t skip someone just because their week is full.
- People away that day are left out. Every John on the list has a day; a John that keeps its day is always dealt on it.
- Each John’s sheet has a Why? that shows exactly how its deal added up.$md$),
  ('deal', 'fr', 'Comment les Johns sont distribués', 'Distribuer les Johns', 'Intelligent et Classique, chaque semaine', 'Intelligent et Classique, chaque semaine', 'how', 5, 'everyone', $md$La distribution : au début de chaque semaine, Jonz distribue la liste des Johns entre ceux qui sont là. Cette maison utilise le mode <Fact name="dealMode" />.

- Intelligent : <Words id="week.steady.modeMeta.smart" />
- Classique : <Words id="week.steady.modeMeta.classic" />
- <Words id="week.steady.modeFoot" />
- Effort par semaine : <Words id="week.steady.budgetEach" />. <Words id="week.steady.budgetFoot" />
- Qui reçoit un John est décidé par les justes parts : celui qui a le plus de retard, en sautant celui qui l’a fait la dernière fois si quelqu’un d’autre a autant de retard, et en sautant aussi celui qui a déjà reçu le maximum en plus qu’une semaine permet.
- Les Johns d’un groupe sont équilibrés entre ses membres, à part du reste : un John de groupe va à celui du groupe qui a le plus de retard sur les Johns de ce groupe.
- En mode Classique, celui dont c’est le tour peut recevoir jusqu’à la moitié du budget en plus, pour qu’un John ne le saute pas juste parce que sa semaine est pleine.
- Les absents ce jour-là sont mis de côté. Chaque John de la liste a un jour ; un John qui garde son jour est toujours distribué ce jour-là.
- La fiche de chaque John a un Pourquoi ? qui montre exactement comment sa distribution s’est calculée.$md$),
  ('points', 'en', 'Points', 'Points', 'How effort is counted', 'How effort is counted', 'how', 6, 'everyone', $md$Points are effort, not time exactly: 1 is about 5 minutes, 2 about 15, 3 about 30, 5 about an hour, 8 to 10 half a day, up to 20 a whole day.

Fair shares and the weekly budget both count points, so a big John counts for more than a small one. Similar jobs should have similar points; <When house="family">a parent</When><When house="housemates">an admin</When> can change a John’s points on the John list.$md$),
  ('points', 'fr', 'Les points', 'Les points', 'Comment l’effort est compté', 'Comment l’effort est compté', 'how', 6, 'everyone', $md$Les points mesurent l’effort, pas exactement le temps : 1 c’est environ 5 minutes, 2 environ 15, 3 environ 30, 5 environ une heure, 8 à 10 une demi-journée, jusqu’à 20 une journée entière.

Les justes parts et le budget hebdomadaire comptent tous les deux en points, donc un gros John compte plus qu’un petit. Des tâches semblables devraient avoir des points semblables ; <When house="family">un parent</When><When house="housemates">un admin</When> peut changer les points d’un John dans la liste des Johns.$md$),
  ('fair-shares', 'en', 'Fair shares', 'Fair shares', 'Who’s ahead and who’s behind', 'Who’s ahead and who’s behind', 'how', 7, 'everyone', $md$<Words id="house.page.rulesSharesBody" />

The maths, per person, from the day they joined:

- Their share: for every John dealt, its points are split between everyone who shares it (everyone at home that day, or the group it belongs to), and their part is added to their share.
- Done: the points of every John they actually did, on time or late, plus any they covered for someone else. A John done together splits its points between the people who did it.
- A missed John counts for nobody: it adds to the share but nobody’s done.
- Standing = done minus share, set against the average of everyone at home, so missed Johns don’t leave everyone looking behind. Below zero is behind the others, above zero is ahead. Everyone’s numbers are under Is it fair? on the Week page.
- Someone who moves in starts level with the people at home, from their first deal.
- The deal hands the next John to whoever is furthest behind, so standings drift back towards even. Someone behind gets a little more, but never more than half as much again as a usual week.
- A group’s Johns are kept apart: each person has a standing in each group they’re in, from that group’s Johns alone, and a standing in the rest of the house’s Johns. A group John goes to whoever in the group is furthest behind on the group’s Johns, and never changes anyone’s turn at the rest. Covering a group’s John when you’re not in the group counts toward the rest of the house’s. Leaving a group takes your standing in it into the rest of the house’s; joining one starts you level in it.
<When away="full">- Time away is made up <Fact name="makeup" />: the share for days away is caught up a little each week once back.</When>
<When away="half">- Time away is made up <Fact name="makeup" />: the share for days away is half caught up, a little each week once back.</When>
<When away="none">- Time away is made up <Fact name="makeup" />: the share for days away goes to whoever is home, so there’s nothing to catch up.</When>$md$),
  ('fair-shares', 'fr', 'Les justes parts', 'Les justes parts', 'Qui est en avance et qui est en retard', 'Qui est en avance et qui est en retard', 'how', 7, 'everyone', $md$<Words id="house.page.rulesSharesBody" />

Le calcul, par personne, depuis son arrivée :

- Sa part : pour chaque John distribué, ses points sont répartis entre tous ceux qui le partagent (tous ceux qui sont à la maison ce jour-là, ou le groupe auquel il appartient), et ce qui revient à la personne s’ajoute à sa part.
- Fait : les points de chaque John réellement fait, à l’heure ou en retard, plus ceux faits à la place de quelqu’un d’autre. Quand un John est fait à plusieurs, ses points sont partagés entre ceux qui l’ont fait.
- Un John oublié ne compte comme travail pour personne : il s’ajoute à la part, mais personne ne l’a fait.
- Position = travail fait moins part, par rapport à la moyenne des personnes présentes, pour que les Johns oubliés ne mettent pas tout le monde en retard. En dessous de zéro, c’est du retard sur les autres ; au-dessus, de l’avance. Les chiffres de chacun sont sous Est-ce juste ? dans la page Semaine.
- Une personne qui arrive commence dans la moyenne des personnes présentes, dès sa première distribution.
- La distribution donne le John suivant à celui qui a le plus de retard, donc les positions reviennent vers l’équilibre. Quelqu’un en retard reçoit un peu plus, mais jamais plus d’une fois et demie une semaine normale.
- Les Johns d’un groupe sont comptés à part : chacun a une position dans chaque groupe dont il fait partie, calculée sur les seuls Johns de ce groupe, et une position sur le reste des Johns de la maison. Un John de groupe va à celui du groupe qui a le plus de retard sur les Johns de ce groupe, et ne change jamais le tour de personne pour le reste. Faire un John d’un groupe dont on ne fait pas partie compte pour le reste de la maison. Quitter un groupe emporte sa position dans ce groupe vers le reste de la maison ; rejoindre un groupe y commence à l’équilibre.
<When away="full">- Les absences sont rattrapées <Fact name="makeup" /> : la part des jours d’absence est rattrapée un peu chaque semaine au retour.</When>
<When away="half">- Les absences sont rattrapées <Fact name="makeup" /> : la moitié de la part des jours d’absence est rattrapée, un peu chaque semaine au retour.</When>
<When away="none">- Les absences sont rattrapées <Fact name="makeup" /> : la part des jours d’absence va à ceux qui sont là, donc il n’y a rien à rattraper.</When>$md$),
  ('ticks-and-questions', 'en', 'Ticking and questioning', 'Ticking and questioning', 'Marking done, and checking a tick', 'Marking done, and checking a tick', 'how', 8, 'everyone', $md$Tick a John when it’s done. <When house="family">Someone else in the family</When><When house="housemates">A housemate</When> can question a tick for <Fact name="disputeHours" />: it goes to a house vote, and if the house agrees it wasn’t done, the John opens again.

Some Johns need a photo with the tick.$md$),
  ('ticks-and-questions', 'fr', 'Cocher et contester', 'Cocher et contester', 'Marquer comme fait, et vérifier une coche', 'Marquer comme fait, et vérifier une coche', 'how', 8, 'everyone', $md$Coche un John quand il est fait. <When house="family">Quelqu’un d’autre de la famille</When><When house="housemates">Un coloc</When> peut contester une coche pendant <Fact name="disputeHours" /> : elle est soumise au vote de la maison, et si la maison est d’accord pour dire qu’il n’a pas été fait, le John est rouvert.

Certains Johns demandent une photo avec la coche.$md$),
  ('late-and-missed', 'en', 'Late and missed', 'Late and missed', 'What happens after the due time', 'What happens after the due time', 'how', 9, 'everyone', $md$A John is late once its due time passes. It can still be done late for <Fact name="lateHours" />; after that it’s missed.

<When house="staked">Late still counts as done for fair shares, but costs <Fact name="late" /> from the Stake. Missed counts for nobody and costs <Fact name="missed" />.</When>

<When house="unstaked">Late still counts as done for fair shares. Missed counts for nobody.</When>

<Fact name="coverHours" /> after it’s due, someone else can cover it instead.

A missed John comes back once to whoever missed it. Missed again, it goes to someone else; missed after that, it waits for its usual turn.$md$),
  ('late-and-missed', 'fr', 'En retard et oublié', 'En retard et oublié', 'Ce qui se passe après l’heure prévue', 'Ce qui se passe après l’heure prévue', 'how', 9, 'everyone', $md$Un John est en retard dès que son heure est passée. Il peut encore être fait en retard pendant <Fact name="lateHours" /> ; ensuite, il est oublié.

<When house="staked">En retard compte quand même comme fait pour les justes parts, mais coûte <Fact name="late" /> sur la Mise. Un John oublié ne compte comme travail pour personne et coûte <Fact name="missed" />.</When>

<When house="unstaked">En retard compte quand même comme fait pour les justes parts. Un John oublié ne compte comme travail pour personne.</When>

<Fact name="coverHours" /> après l’heure prévue, quelqu’un d’autre peut le faire à la place de la personne qui l’a.

Un John oublié revient une fois à celui qui l’a oublié. Oublié encore, il passe à quelqu’un d’autre ; oublié une fois de plus, il attend son tour habituel.$md$),
  ('covering', 'en', 'Covering for someone', 'Covering for someone', 'Doing someone else’s John', 'Doing someone else’s John', 'how', 10, 'everyone', $md$Did someone else’s John? Anyone who shares it can say so on its sheet, with I did this or Done with help, until <Fact name="coverHours" /> after it’s due. Its points are theirs and its holder isn’t blamed. Nobody can do it so often that they end up more than two weeks’ work ahead of everyone.

After that, anyone in the house can do it for its holder: that’s covering, and it counts as the holder’s miss.

A covered John counts as the coverer’s work in fair shares, not the holder’s.

<When house="staked">The holder’s forfeit for it goes whole to whoever covered it, instead of being shared round the house.</When>

Helped with a John someone else ticked? While it’s being checked, say so on its sheet with I helped, and its points are split between you. Whoever did it can add or take off who helped then too, and <When house="family">a parent</When><When house="housemates">an admin</When> can change who did it at any time, even after the month’s money is split, when what anyone owes changes at once. When it was done never changes.$md$),
  ('covering', 'fr', 'Remplacer quelqu’un', 'Remplacer quelqu’un', 'Faire le John de quelqu’un d’autre', 'Faire le John de quelqu’un d’autre', 'how', 10, 'everyone', $md$Tu as fait le John de quelqu’un d’autre ? Toute personne qui le partage peut le dire sur sa fiche, avec Je l’ai fait ou Fait avec de l’aide, jusqu’à <Fact name="coverHours" /> après son heure prévue. Ses points sont à elle et la personne qui l’avait n’est pas en faute. Personne ne peut le faire au point d’avoir plus de deux semaines de travail d’avance sur tout le monde.

Ensuite, n’importe qui dans la maison peut le faire à sa place : c’est un remplacement, et il compte comme un John manqué pour la personne qui l’avait.

Un John remplacé compte comme le travail de celui qui l’a fait dans les justes parts, pas de celui qui l’avait.

<When house="staked">La pénalité de celui qui l’avait va entièrement à celui qui l’a fait à sa place, au lieu d’être répartie dans la maison.</When>

Tu as aidé pour un John que quelqu’un d’autre a coché ? Tant qu’il est vérifié, dis-le sur sa fiche avec J’ai aidé, et ses points sont partagés entre vous. La personne qui l’a fait peut aussi ajouter ou retirer qui a aidé, et <When house="family">un parent</When><When house="housemates">un admin</When> peut changer qui l’a fait à tout moment, même une fois l’argent du mois réparti, et ce que chacun doit change alors tout de suite. L’heure où c’était fait ne change jamais.$md$),
  ('swaps', 'en', 'Swaps', 'Swaps', 'Swapping a John with someone', 'Swapping a John with someone', 'how', 11, 'everyone', $md$You can ask someone to swap one of your Johns this week for one of theirs. Nothing changes until they say yes.

<Words id="house.page.rulesSwapBody" />$md$),
  ('swaps', 'fr', 'Les échanges', 'Les échanges', 'Échanger un John avec quelqu’un', 'Échanger un John avec quelqu’un', 'how', 11, 'everyone', $md$Tu peux demander à quelqu’un d’échanger un de tes Johns de la semaine contre un des siens. Rien ne change tant que la personne n’a pas dit oui.

<Words id="house.page.rulesSwapBody" />$md$),
  ('on-call', 'en', 'On-call Johns', 'On-call Johns', 'Done when they’re needed', 'Done when they’re needed', 'how', 12, 'everyone', $md$On-call Johns are done when they’re needed (the bin when it’s full) rather than on a day. Each week one person is on call for each.

Anyone can flag that it needs doing; whoever is on call then has a set number of hours to do it. It counts towards fair shares like any other John.

<When house="family">Did it more times than anyone marked? Its row for that week on the Track record adds them: whoever was on call adds their own, a parent anyone’s, each counting in that week, done on time.</When><When house="housemates">Did it more times than anyone marked? Its row for that week on the Track record adds them: whoever was on call adds their own, an admin anyone’s, each counting in that week, done on time.</When>

When the week is dealt, an on-call John counts as its points times how often it comes up, so whoever is on call gets that much less of the rest. For its first <Fact name="onCallWeeks" /> weeks that’s the “times a week” on the John list; after that, it’s how often it was really flagged, on average, over its last <Fact name="onCallWeeks" /> weeks on call.$md$),
  ('on-call', 'fr', 'Les Johns de garde', 'Les Johns de garde', 'Faits quand on en a besoin', 'Faits quand on en a besoin', 'how', 12, 'everyone', $md$Les Johns de garde se font quand il le faut (la poubelle quand elle est pleine) plutôt qu’un jour précis. Chaque semaine, une personne est de garde pour chacun.

N’importe qui peut signaler qu’il faut le faire ; la personne de garde a alors un nombre d’heures fixé pour le faire. Il compte dans les justes parts comme n’importe quel autre John.

<When house="family">Fait plus de fois que ce qui a été marqué ? Sa ligne de cette semaine dans l’Historique des résultats les ajoute : la personne de garde ajoute les siennes, un parent celles de n’importe qui, chacune comptant dans cette semaine, faite à temps.</When><When house="housemates">Fait plus de fois que ce qui a été marqué ? Sa ligne de cette semaine dans l’Historique des résultats les ajoute : la personne de garde ajoute les siennes, un admin celles de n’importe qui, chacune comptant dans cette semaine, faite à temps.</When>

Quand la semaine est distribuée, un John d’astreinte compte pour ses points multipliés par sa fréquence, donc la personne d’astreinte reçoit d’autant moins du reste. Pendant ses <Fact name="onCallWeeks" /> premières semaines, c’est le « fois par semaine » de la liste des Johns ; ensuite, c’est le nombre de fois où il a vraiment été signalé, en moyenne, sur ses <Fact name="onCallWeeks" /> dernières semaines d’astreinte.$md$),
  ('time-away', 'en', 'Time away', 'Time away', 'Being left out of the deal', 'Being left out of the deal', 'how', 13, 'everyone', $md$Book time away on the Time away page. On days away you’re left out of the deal, so nothing is dealt to you.

Your share for those days is made up <Fact name="makeup" /> (<When house="family">a parent</When><When house="housemates">an admin</When> sets this in House rules).$md$),
  ('time-away', 'fr', 'Les absences', 'Les absences', 'Sortir de la distribution pendant une absence', 'Sortir de la distribution pendant une absence', 'how', 13, 'everyone', $md$Enregistre tes absences dans la page Absences. Les jours d’absence, on te laisse de côté dans la distribution, donc rien ne t’est donné.

Ta part pour ces jours est rattrapée <Fact name="makeup" /> (<When house="family">un parent</When><When house="housemates">un admin</When> règle ça dans les règles de la maison).$md$),
  ('history-and-resets', 'en', 'Undo and fixing mistakes', 'Undo and fixing mistakes', 'Undoing a move, and resets', 'Undoing a move, and resets', 'how', 14, 'everyone', $md$Most moves can be undone for a while: tap the move on the Wall, or its John, and press Undo.

<When house="family">Parents</When><When house="housemates">Admins</When> can put mistakes right with resets: change a John’s result, open someone’s week again, re-deal or skip a week, or let off a month’s forfeits.$md$),
  ('history-and-resets', 'fr', 'Annuler et corriger des erreurs', 'Annuler et corriger', 'Annuler une action, et les réinitialisations', 'Annuler une action, et les réinitialisations', 'how', 14, 'everyone', $md$La plupart des actions peuvent être annulées pendant un temps : touche l’action sur le Mur, ou son John, puis Annuler.

<When house="family">Les parents</When><When house="housemates">Les admins</When> peuvent corriger les erreurs avec des réinitialisations : changer le résultat d’un John, rouvrir la semaine de quelqu’un, redistribuer ou sauter une semaine, ou annuler les pénalités d’un mois.$md$),
  ('stake', 'en', 'The Stake', 'The Stake', 'What late and missed cost', 'What late and missed cost', 'money', 15, 'housemates', $md$<When house="unstaked">This house has no Stake: nothing costs money. <When house="family">A parent</When><When house="housemates">An admin</When> can set one in House rules.</When>

<When house="staked">The Stake: everyone in the house stakes <Fact name="stake" /> a month. Nobody pays it in; it’s just the most anyone can lose in a month.</When>

<When house="staked">- Finish your Johns and you keep it all. A late John forfeits <Fact name="late" />, a missed one <Fact name="missed" />.</When>
<When house="staked">- Nobody loses more than <Fact name="stake" /> in a month: anything over that is given back at month end.</When>
<When house="staked">- What someone forfeits is shared equally between the rest of the house at month end. A forfeit for a John someone else covered goes whole to the coverer instead. If it doesn’t split evenly, the odd pennies take turns month by month.</When>
<When house="staked">- Only the differences change hands: the app adds up who owes whom and suggests the fewest payments. The app never moves money itself.</When>
<When house="staked">- Worked example: four people, <Fact name="stake" /> each. Sam is late once and misses once: <Fact name="late" /> + <Fact name="missed" /> = <Fact name="exampleOwed" />. The other three get a third each, about <Fact name="exampleEach" />, and Sam owes that between them.</When>

<When house="staked">What’s owed now is under Settle up on House. Each closed month’s money is on Track record: pick Month and that month.</When>$md$),
  ('stake', 'fr', 'La Mise', 'La Mise', 'Ce que coûtent le retard et l’oubli', 'Ce que coûtent le retard et l’oubli', 'money', 15, 'housemates', $md$<When house="unstaked">Cette maison n’a pas de Mise : rien ne coûte d’argent. <When house="family">Un parent</When><When house="housemates">Un admin</When> peut en fixer une dans les règles de la maison.</When>

<When house="staked">La Mise : chacun dans la maison mise <Fact name="stake" /> par mois. Personne ne la verse ; c’est juste le maximum qu’on peut perdre en un mois.</When>

<When house="staked">- Fais tes Johns et tu gardes tout. Un John en retard coûte <Fact name="late" />, un John oublié <Fact name="missed" />.</When>
<When house="staked">- Personne ne perd plus de <Fact name="stake" /> en un mois : tout ce qui dépasse est rendu en fin de mois.</When>
<When house="staked">- Ce que quelqu’un perd est partagé à parts égales entre le reste de la maison en fin de mois. La pénalité d’un John fait par quelqu’un d’autre va entièrement à celui qui l’a fait. Si ça ne se divise pas exactement, les centimes restants reviennent à chacun à tour de rôle, mois après mois.</When>
<When house="staked">- Seules les différences changent de mains : l’app calcule qui doit quoi à qui et propose le moins de paiements possible. L’app ne déplace jamais d’argent elle-même.</When>
<When house="staked">- Exemple : quatre personnes, <Fact name="stake" /> chacune. Sam est en retard une fois et oublie une fois : <Fact name="late" /> + <Fact name="missed" /> = <Fact name="exampleOwed" />. Les trois autres reçoivent un tiers chacun, environ <Fact name="exampleEach" />, et Sam leur doit ça.</When>

<When house="staked">Ce qui est dû maintenant est sous Faire les comptes dans Maison. L’argent de chaque mois clos est dans l’Historique des résultats : choisis Mois, puis ce mois.</When>$md$),
  ('settle-up', 'en', 'Settling up', 'Settling up', 'Who pays whom at month end', 'Who pays whom at month end', 'money', 16, 'housemates', $md$At the end of each month the forfeits are split and everyone’s balance is added up: negative owes, positive is owed.

The app suggests the fewest payments that clear every balance. Whoever is owed marks a payment as arrived; nothing is taken automatically.

A house can settle in Jonz, or copy the amounts to Splitwise instead.$md$),
  ('settle-up', 'fr', 'Faire les comptes', 'Faire les comptes', 'Qui paie qui en fin de mois', 'Qui paie qui en fin de mois', 'money', 16, 'housemates', $md$À la fin de chaque mois, les pénalités sont réparties et le solde de chacun est calculé : négatif, on doit ; positif, on nous doit.

L’app propose le moins de paiements possible pour équilibrer tous les soldes. Celui à qui on doit marque un paiement comme reçu ; rien n’est prélevé automatiquement.

Une maison peut faire ses comptes dans Jonz, ou copier les montants dans Splitwise.$md$),
  ('house-pass', 'en', 'House Pass', 'House Pass', 'What it adds, and the price', 'What it adds, and the price', 'money', 17, 'everyone', $md$<Words id="house.pass.lead" />

<Words id="house.pass.promise" />

What it adds: <Fact name="passExtras" />

<Words id="house.pass.free" />

Prices: <Fact name="passYearly" /> a year (about <Fact name="passPerMonth" /> a month), or <Fact name="passMonthly" /> a month. Every new house gets a free month (<Fact name="trialDays" /> days) first.

<When house="housemates">Whoever buys it can split its cost with the house, from the House Pass page: each month’s part goes into the month’s money, and everyone here owes them an equal part, in Settle up. It starts off.</When>

<Words id="house.pass.money" />

<Words id="house.pass.hardship" />$md$),
  ('house-pass', 'fr', 'House Pass', 'House Pass', 'Ce qu’il ajoute, et le prix', 'Ce qu’il ajoute, et le prix', 'money', 17, 'everyone', $md$<Words id="house.pass.lead" />

<Words id="house.pass.promise" />

Ce qu’il ajoute : <Fact name="passExtras" />

<Words id="house.pass.free" />

Prix : <Fact name="passYearly" /> par an (environ <Fact name="passPerMonth" /> par mois), ou <Fact name="passMonthly" /> par mois. Chaque nouvelle maison a d’abord un mois gratuit (<Fact name="trialDays" /> jours).

<When house="housemates">Qui l’achète peut en répartir le coût avec la maison, depuis la page House Pass : la part de chaque mois va dans l’argent du mois, et chacun ici lui doit une part égale, dans Faire les comptes. C’est désactivé au départ.</When>

<Words id="house.pass.money" />

<Words id="house.pass.hardship" />$md$),
  ('family', 'en', 'Families', 'Families', 'Parents, kids and pocket money', 'Parents, kids and pocket money', 'family', 18, 'family', $md$<When house="family">In a family, the people who run the house are parents, and everyone else is a kid.</When>

<When house="family">A kid’s tick waits for a parent’s OK before it counts. With no answer in 3 days, it counts as OK.</When>

<When house="family">Johns can earn pocket money, up to a monthly cap a parent sets.</When>

<When house="housemates">This house is housemates, not a family.</When>$md$),
  ('family', 'fr', 'Les familles', 'Les familles', 'Parents, enfants et argent de poche', 'Parents, enfants et argent de poche', 'family', 18, 'family', $md$<When house="family">Dans une famille, ceux qui gèrent la maison sont les parents, et tous les autres sont des enfants.</When>

<When house="family">La coche d’un enfant attend la validation d’un parent avant de compter. Sans réponse sous 3 jours, elle est validée.</When>

<When house="family">Les Johns peuvent rapporter de l’argent de poche, jusqu’à un plafond mensuel fixé par un parent.</When>

<When house="housemates">Cette maison est une colocation, pas une famille.</When>$md$)
) as v (slug, language, title, name, meta, about, topic, position, shows_for, body);

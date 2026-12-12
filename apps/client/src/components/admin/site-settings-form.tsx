import {
  ARTICLE_TOPICS,
  articlesPreview,
  codeDoorWords,
  DOOR_PICTURE_SLOTS,
  newTopic,
  pagePreview,
  SITE_LANGUAGES,
  SITE_MOST,
  siteDoorArticles,
  siteSettingsProblem,
  siteStartArticles,
  siteTopics,
  TAGLINE,
  tidySettings,
  type DoorWords,
  type OwnerArticleRow,
  type OwnerPictureRow,
  type SiteLanguage,
  type SiteSettings,
  type SiteTopic,
  type Words,
} from '@app/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PlusIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { articlesPage } from '@/api/articles';
import { picturesPage, PICTURES_KEY, saveSiteSettings, SITE_SETTINGS_KEY } from '@/api/site';
import { SearchResult } from '@/components/admin/article-fields';
import { Alert } from '@/components/alert';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Field, FieldLabel } from '@/components/field';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { Select } from '@/components/select';
import { Sheet } from '@/components/sheet';
import { Meta } from '@/components/text';
import { TextButton } from '@/components/text-button';
import { useToast } from '@/components/toast';
import { useWords } from '@/hooks/use-words';
import { INSET, SPACE } from '@/theme';

// The site's settings (docs/specs/owner-admin.md, "Site", Site settings), as
// drawn on 12 December: the front door's words in English and French, its
// pictures and articles, the Articles page's line and good places to start,
// the topics, and what search results and link cards say. A line left
// empty is the code's own words, which it shows greyed in the box.

/** What each section is handed: the settings as the form has them, a change to some of them, and whether they can be changed. */
interface Part {
  settings: SiteSettings;
  change: (patch: Partial<SiteSettings>) => void;
  may: boolean;
}

/** The form's starting point: what's saved, with the articles and topics the site shows now written out, so each can be changed. */
function startingSettings(saved: SiteSettings, words: Words): SiteSettings {
  return { ...saved, doorArticles: [...siteDoorArticles(saved)], startArticles: [...siteStartArticles(saved)], topics: siteTopics(saved, words) };
}

/** The published articles (the first 50, newest change first), for the pickers; a slug as its title. */
function usePublished(): OwnerArticleRow[] {
  const read = useQuery({ queryKey: ['owner-articles', 'published'], queryFn: () => articlesPage(null, { q: '', topic: null, state: 'published' }) });
  return read.data?.items ?? [];
}

/** The site's pictures (the first 50), for the front door's pickers. */
function usePictures(): OwnerPictureRow[] {
  const read = useQuery({ queryKey: [...PICTURES_KEY, 'choices'], queryFn: () => picturesPage(null, { q: '', used: null }) });
  return read.data?.items ?? [];
}

/** The front door's words in one language: each side's headline and the words under it, and the closing line. */
function DoorWordsSection({ settings, change, may, lang, setLang }: Part & { lang: SiteLanguage; setLang: (lang: SiteLanguage) => void }) {
  const words = useWords();
  const own: DoorWords = settings.door?.[lang] ?? {};
  const set = (name: keyof DoorWords) => (value: string) => change({ door: { ...settings.door, [lang]: { ...own, [name]: value } } });
  const house = codeDoorWords(lang, 'housemates');
  const family = codeDoorWords(lang, 'family');
  const field = (name: keyof DoorWords, coded: string, most: number, multiline = false) => (
    <Field label={words(`admin.siteSettings.door.${name}`)} value={own[name] ?? ''} placeholder={coded} onChangeText={set(name)} maxLength={most} multiline={multiline} editable={may} testID={`site-door-${name}`} />
  );
  return (
    <Section label={words('admin.siteSettings.frontDoor')} bare>
      <View style={styles.inset}>
        <Segmented
          label={words('admin.siteSettings.wordsIn')}
          options={SITE_LANGUAGES.map((l) => ({ value: l, label: words(`admin.siteSettings.lang.${l}`) }))}
          value={lang}
          onChange={setLang}
          equal
          testID="site-door-lang"
        />
        <Meta>{words('admin.siteSettings.langMeta')}</Meta>
        {field('headline', house.headline, SITE_MOST.headline)}
        {field('lead', house.lead, SITE_MOST.lead, true)}
        {field('familyHeadline', family.headline, SITE_MOST.headline)}
        {field('familyLead', family.lead, SITE_MOST.lead, true)}
        {field('closing', house.closing, SITE_MOST.closing)}
        <Meta>{words('admin.siteSettings.emptyMeta')}</Meta>
      </View>
    </Section>
  );
}

/** The front door's phone pictures, each one of the site's pictures or the code's own. */
function DoorPicturesSection({ settings, change, may }: Part) {
  const words = useWords();
  const pictures = usePictures();
  const options = [{ value: '', label: words('admin.siteSettings.ownPicture') }, ...pictures.map((p) => ({ value: p.id, label: p.name }))];
  return (
    <Section label={words('admin.siteSettings.doorPictures')} bare>
      <View style={styles.inset}>
        {DOOR_PICTURE_SLOTS.map((slot) => (
          <Select
            key={slot}
            label={words(`admin.siteSettings.slot.${slot}`)}
            options={options}
            value={settings.doorPictures?.[slot] ?? ''}
            onChange={(id) => change({ doorPictures: { ...settings.doorPictures, [slot]: id || undefined } })}
            disabled={!may}
            testID={`site-picture-${slot}`}
          />
        ))}
        <Meta>{words('admin.siteSettings.picturesMeta')}</Meta>
      </View>
    </Section>
  );
}

/** A few articles in order, each picked from the published ones (or none). */
function ArticlePicks({ chosen, places, onChange, may, testID }: { chosen: readonly string[]; places: number; onChange: (slugs: string[]) => void; may: boolean; testID: string }) {
  const words = useWords();
  const published = usePublished();
  const options = [{ value: '', label: words('admin.siteSettings.none') }, ...published.map((a) => ({ value: a.slug, label: a.title }))];
  const pick = (at: number) => (slug: string) => onChange(Array.from({ length: places }, (_, i) => (i === at ? slug : (chosen[i] ?? ''))));
  return (
    <>
      {Array.from({ length: places }, (_, i) => (
        <Select key={i} label={words('admin.siteSettings.place', { place: i + 1 })} options={options} value={chosen[i] ?? ''} onChange={pick(i)} disabled={!may} testID={`${testID}-${i + 1}`} />
      ))}
    </>
  );
}

/** The front door's three articles. */
function DoorArticlesSection({ settings, change, may }: Part) {
  const words = useWords();
  return (
    <Section label={words('admin.siteSettings.doorArticles')} bare>
      <View style={styles.inset}>
        <ArticlePicks chosen={settings.doorArticles ?? []} places={3} onChange={(doorArticles) => change({ doorArticles })} may={may} testID="site-door-article" />
      </View>
    </Section>
  );
}

/** The Articles page: the line under ARTICLES, and the good places to start when a search finds nothing. */
function ArticlesPageSection({ settings, change, may }: Part) {
  const words = useWords();
  return (
    <Section label={words('admin.siteSettings.articlesPage')} bare>
      <View style={styles.inset}>
        <Field
          label={words('admin.siteSettings.articlesLead')}
          value={settings.articlesLead ?? ''}
          placeholder={words('door.articles.lead')}
          onChangeText={(articlesLead) => change({ articlesLead })}
          maxLength={SITE_MOST.lead}
          multiline
          editable={may}
          testID="site-articles-lead"
        />
        <View style={styles.group}>
          <FieldLabel>{words('admin.siteSettings.start')}</FieldLabel>
          <Meta>{words('admin.siteSettings.startMeta')}</Meta>
        </View>
        <ArticlePicks chosen={settings.startArticles ?? []} places={4} onChange={(startArticles) => change({ startArticles })} may={may} testID="site-start-article" />
      </View>
    </Section>
  );
}

/** A topic being named: a new one, or one already there (which keeps its address). */
type Naming = { topic: SiteTopic | null; name: string };

/** The topics, in the list's order, each opening to be renamed (or taken out, if the site made it); New topic adds one at the end. */
function TopicsSection({ settings, change, may }: Part) {
  const words = useWords();
  const [naming, setNaming] = useState<Naming | null>(null);
  const topics = settings.topics ?? [];
  const done = (next: SiteTopic[]) => {
    change({ topics: next });
    setNaming(null);
  };
  const keep = () => {
    if (!naming || !naming.name.trim()) return;
    const name = naming.name.trim();
    const { topic } = naming;
    if (topic) done(topics.map((t) => (t.slug === topic.slug ? { ...t, name } : t)));
    else done([...topics, newTopic(name, topics.map((t) => t.slug))]);
  };
  const removable = naming?.topic && !(ARTICLE_TOPICS as readonly string[]).includes(naming.topic.slug);
  const add = may ? <TextButton label={words('admin.siteSettings.newTopic')} icon={PlusIcon} onPress={() => setNaming({ topic: null, name: '' })} testID="site-topic-new" /> : undefined;
  return (
    <Section label={words('admin.siteSettings.topics')} right={add} testID="site-topics">
      {topics.map((t) => (
        <Row key={t.slug} title={t.name} meta={`/articles?topic=${t.slug}`} onPress={may ? () => setNaming({ topic: t, name: t.name }) : undefined} chevron={may} testID={`site-topic-${t.slug}`} />
      ))}
      <Sheet visible={naming !== null} title={words(naming?.topic ? 'admin.siteSettings.topic' : 'admin.siteSettings.newTopic')} onClose={() => setNaming(null)} testID="site-topic-sheet">
        <Field label={words('admin.siteSettings.topicName')} value={naming?.name ?? ''} onChangeText={(name) => setNaming((was) => (was ? { ...was, name } : was))} maxLength={SITE_MOST.topic} testID="site-topic-name" />
        <Meta>{words(naming?.topic ? 'admin.siteSettings.topicMeta' : 'admin.siteSettings.newTopicMeta')}</Meta>
        <ButtonRow>
          <Button label={words('admin.siteSettings.keepTopic')} onPress={keep} testID="site-topic-keep" />
          {removable ? <Button variant="outline" label={words('admin.siteSettings.removeTopic')} onPress={() => done(topics.filter((t) => t.slug !== naming?.topic?.slug))} testID="site-topic-remove" /> : null}
        </ButtonRow>
      </Sheet>
    </Section>
  );
}

/** What search results and link cards say for the front door and the Articles page, each with how it shows. */
function SearchSection({ settings, change, may }: Part) {
  const words = useWords();
  const search = settings.search ?? {};
  const set = (name: keyof NonNullable<SiteSettings['search']>) => (value: string) => change({ search: { ...search, [name]: value } });
  const door = pagePreview('/');
  const list = articlesPreview(null, { lead: settings.articlesLead });
  const field = (name: keyof NonNullable<SiteSettings['search']>, coded: string, most: number) => (
    <Field label={words(`admin.siteSettings.search.${name}`)} value={search[name] ?? ''} placeholder={coded} onChangeText={set(name)} maxLength={most} multiline={most > SITE_MOST.title} editable={may} testID={`site-search-${name}`} />
  );
  return (
    <Section label={words('admin.siteSettings.searchAndSharing')} bare>
      <View style={styles.inset}>
        {field('doorTitle', door.title, SITE_MOST.title)}
        {field('doorAbout', TAGLINE, SITE_MOST.about)}
        <SearchResult address="jonz.app" title={search.doorTitle || door.title} about={search.doorAbout || TAGLINE} testID="site-door-result" />
        {field('articlesTitle', list.title, SITE_MOST.title)}
        {field('articlesAbout', list.description, SITE_MOST.about)}
        <SearchResult address={words('admin.siteSettings.articlesAddress')} title={search.articlesTitle || list.title} about={search.articlesAbout || list.description} testID="site-articles-result" />
        <Meta>{words('admin.siteSettings.searchMeta')}</Meta>
      </View>
    </Section>
  );
}

/** Save changes, with what stops it said first; then the site shows them within a minute. */
function SaveSettings({ settings, onSaved }: { settings: SiteSettings; onSaved: () => void }) {
  const words = useWords();
  const toast = useToast();
  const client = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (tidy: SiteSettings) => saveSiteSettings(tidy),
    onSuccess: () => {
      toast.show(words('admin.siteSettings.saved'));
      void client.invalidateQueries({ queryKey: SITE_SETTINGS_KEY });
      void client.invalidateQueries({ queryKey: PICTURES_KEY });
      onSaved();
    },
  });
  const go = () => {
    const tidy = tidySettings(settings);
    const found = siteSettingsProblem(tidy);
    setProblem(found ? words(`admin.siteSettings.problem.${found}`) : null);
    if (!found) save.mutate(tidy);
  };
  return (
    <View style={styles.group}>
      {problem ? <Alert message={problem} testID="site-settings-problem" /> : null}
      {save.error ? <Alert message={save.error.message} /> : null}
      <ButtonRow atEdge>
        <Button label={words('admin.siteSettings.save')} busy={save.isPending} busyLabel={words('admin.siteSettings.saving')} onPress={go} testID="site-settings-save" />
      </ButtonRow>
      <Meta>{words('admin.siteSettings.saveMeta')}</Meta>
    </View>
  );
}

/**
 * The whole form over one set of settings, saved together. `lang` is the
 * front door's words being changed, which the page shows beside it on a
 * laptop. Support (no site:write) reads it, with nothing to save.
 */
export function SiteSettingsForm({ saved, may, lang, setLang, onSaved }: { saved: SiteSettings; may: boolean; lang: SiteLanguage; setLang: (lang: SiteLanguage) => void; onSaved: () => void }) {
  const words = useWords();
  const [settings, setSettings] = useState<SiteSettings>(() => startingSettings(saved, words));
  const part: Part = { settings, change: (patch) => setSettings((was) => ({ ...was, ...patch })), may };
  return (
    <View style={styles.form}>
      <DoorWordsSection {...part} lang={lang} setLang={setLang} />
      <DoorPicturesSection {...part} />
      <DoorArticlesSection {...part} />
      <ArticlesPageSection {...part} />
      <TopicsSection {...part} />
      <SearchSection {...part} />
      {may ? <SaveSettings settings={settings} onSaved={onSaved} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACE.xl },
  group: { gap: SPACE.sm },
  inset: { gap: SPACE.lg, paddingHorizontal: INSET },
});

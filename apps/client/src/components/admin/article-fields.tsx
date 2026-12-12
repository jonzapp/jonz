import { ARTICLE_MOST, articleImage, articlePath, figureLine, type ArticleFields, type OwnerArticle } from '@app/core';
import { Heading2Icon, ImageIcon, InfoIcon, LinkIcon, QuoteIcon, TableIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { Field, FieldLabel } from '@/components/field';
import { Group } from '@/components/group';
import { IconButton } from '@/components/icon-button';
import { InputGroup } from '@/components/input-group';
import { Photo } from '@/components/photo';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { useSiteTopics } from '@/components/admin/use-site-settings';
import { Select } from '@/components/select';
import { Switch } from '@/components/switch';
import { Body, Lead, Meta } from '@/components/text';
import { useWords } from '@/hooks/use-words';
import { INSET, RADIUS, SPACE, useTheme } from '@/theme';

// The article editor's three tabs (docs/specs/owner-admin.md, "Site"):
// Write (its title and words), Sharing (what lists, its sign and search
// show) and Settings (its address, topic and days). Each changes the one
// set of fields the editor saves.

/** What the editor hands each tab: the fields, and a change to some of them. */
export interface TabProps {
  fields: ArticleFields;
  change: (patch: Partial<ArticleFields>) => void;
}

/** What each block button puts in at the cursor: the site's own blocks (apps/site, components/mdx.tsx). */
const BLOCKS = [
  { key: 'heading', icon: Heading2Icon, text: '\n## A heading\n\n' },
  // A picture's own line, with its id, is on Pictures to copy; this one is the shape of it.
  { key: 'picture', icon: ImageIcon, text: `\n${figureLine('')}\n` },
  { key: 'callout', icon: InfoIcon, text: '\n<Callout>\nWords to stand out.\n</Callout>\n' },
  { key: 'chart', icon: TableIcon, text: '\n<ChoreChart size="4" show="week" week="1" />\n' },
  { key: 'fact', icon: QuoteIcon, text: '<Fact name="stake" />' },
  { key: 'link', icon: LinkIcon, text: '[the words](/articles/an-address)' },
] as const;

/** Write: the title, then the words in Markdown with a button for each of the site's blocks, put in where the cursor is. */
export function WriteTab({ fields, change }: TabProps) {
  const words = useWords();
  const [at, setAt] = useState(fields.body.length);
  const add = (text: string) => {
    const spot = Math.min(at, fields.body.length);
    change({ body: `${fields.body.slice(0, spot)}${text}${fields.body.slice(spot)}` });
    setAt(spot + text.length);
  };
  return (
    <>
      <Field label={words('admin.article.title')} hint={words('admin.article.titleHint')} value={fields.title} onChangeText={(title) => change({ title })} maxLength={ARTICLE_MOST.title} testID="article-title" />
      <View style={styles.group}>
        <FieldLabel>{words('admin.article.words')}</FieldLabel>
        <View style={styles.blocks}>
          {BLOCKS.map((b) => (
            <IconButton key={b.key} icon={b.icon} label={words(`admin.article.add.${b.key}` as const)} outline onPress={() => add(b.text)} testID={`article-add-${b.key}`} />
          ))}
        </View>
        <InputGroup
          accessibilityLabel={words('admin.article.words')}
          value={fields.body}
          onChangeText={(body) => change({ body })}
          onSelectionChange={(e) => setAt(e.nativeEvent.selection.end)}
          multiline
          numberOfLines={22}
          maxLength={ARTICLE_MOST.body}
          testID="article-body"
        />
        <Meta>{words('admin.article.wordsHint')}</Meta>
      </View>
    </>
  );
}

/** Sharing: the short name and line its sign and lists show, and the line search results and link cards show. */
export function SharingFields({ fields, change }: TabProps) {
  const words = useWords();
  return (
    <>
      <Field label={words('admin.article.name')} hint={words('admin.article.nameHint')} value={fields.name} onChangeText={(name) => change({ name })} maxLength={ARTICLE_MOST.name} testID="article-name" />
      <Field label={words('admin.article.meta')} hint={words('admin.article.metaHint')} value={fields.meta} onChangeText={(meta) => change({ meta })} maxLength={ARTICLE_MOST.meta} testID="article-meta" />
      <Field
        label={words('admin.article.about')}
        hint={words('admin.article.aboutHint')}
        value={fields.about}
        onChangeText={(about) => change({ about })}
        maxLength={ARTICLE_MOST.about}
        multiline
        testID="article-about"
      />
    </>
  );
}

/** A search engine's line for a page: its address, title and the line under it. */
export function SearchResult({ address, title, about, testID }: { address: string; title: string; about: string; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.result, { backgroundColor: colors.card, borderColor: colors.border }]} testID={testID}>
      <Meta>{address}</Meta>
      <Lead>{title}</Lead>
      <Body muted numberOfLines={3}>
        {about}
      </Body>
    </View>
  );
}

/** How it shows when shared and searched: its sign (once it's published, as the site draws it) and its search result. */
export function SharingLooks({ fields, saved }: { fields: ArticleFields; saved: OwnerArticle | null }) {
  const words = useWords();
  const signed = saved?.state === 'published';
  return (
    <>
      <Section label={words('admin.article.sign')} bare>
        {signed ? <Photo uri={articleImage(saved.slug, saved.updatedAt)} label={words('admin.article.sign')} style={styles.sign} /> : null}
        <Meta style={styles.words}>{signed ? words('admin.article.signBody') : words('admin.article.signLater')}</Meta>
      </Section>
      <Section label={words('admin.article.inSearch')} bare>
        <SearchResult address={words('admin.article.searchAddress', { slug: fields.slug })} title={fields.title} about={fields.about} testID="article-search-result" />
      </Section>
    </>
  );
}

/** Settings: its address (the old ones listed, each still leading here), topic, the day it was written, and whether it says it was updated. */
export function SettingsFields({ fields, change, saved, today }: TabProps & { saved: OwnerArticle | null; today: string }) {
  const words = useWords();
  const topics = useSiteTopics(fields.topic);
  return (
    <>
      <Field
        label={words('admin.article.address')}
        hint={words('admin.article.addressHint')}
        value={fields.slug}
        onChangeText={(slug) => change({ slug: slug.toLowerCase() })}
        maxLength={ARTICLE_MOST.slug}
        autoCapitalize="none"
        autoCorrect={false}
        testID="article-slug"
      />
      <Select label={words('admin.article.topic')} options={topics.map((t) => ({ value: t.slug, label: t.name }))} value={fields.topic} onChange={(topic) => change({ topic })} testID="article-topic" />
      <DateField label={words('admin.article.written')} value={fields.writtenOn ?? today} onChange={(writtenOn) => change({ writtenOn })} today={today} testID="article-written" />
      <Group>
        <Row
          title={words('admin.article.showUpdated')}
          meta={words('admin.article.showUpdatedMeta')}
          metaLines={2}
          trailing={<Switch value={fields.showsUpdated} onChange={(showsUpdated) => change({ showsUpdated })} label={words('admin.article.showUpdated')} testID="article-updated" />}
        />
      </Group>
      {saved && saved.oldSlugs.length > 0 ? (
        <Section label={words('admin.article.oldAddresses')}>
          {saved.oldSlugs.map((slug) => (
            <Row key={slug} title={articlePath(slug)} meta={words('admin.article.oldAddressMeta')} />
          ))}
        </Section>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACE.sm },
  blocks: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  result: { gap: SPACE.xs, padding: INSET, borderWidth: 1, borderRadius: RADIUS },
  // The sign is drawn 1200 by 630, as every link card is.
  sign: { width: '100%', aspectRatio: 1200 / 630, borderRadius: RADIUS },
  words: { paddingHorizontal: INSET },
});

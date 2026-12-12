import { ARTICLE_STATE_LABEL, articleFacets, ARTICLES_PATH, listTime, type ArticleState, type OwnerArticleRow, type SiteTopic, type Words } from '@app/core';
import { useRouter } from 'expo-router';
import { ExternalLinkIcon, FileTextIcon, ImagesIcon, PlusIcon, SettingsIcon } from 'lucide-react-native';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { ARTICLES_KEY, articleFilter, articlesCount, articlesPage, openOnSite, type ArticleCursor } from '@/api/articles';
import { AdminSwitch } from '@/components/admin/admin-shell';
import { ownerZone } from '@/components/admin/audit-entry';
import { BusyListView, useBusyList, type BusyList } from '@/components/admin/busy-list';
import { useOwnerMay } from '@/components/admin/use-owner-may';
import { useSiteTopics } from '@/components/admin/use-site-settings';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Row, RowIcon } from '@/components/row';
import { Columns, Screen, useColumns } from '@/components/screen';
import { Section } from '@/components/section';
import { Chip } from '@/components/status-mark';
import { TableRow, type TableColumn } from '@/components/table';
import { TitleBar } from '@/components/title-bar';
import { useNow } from '@/hooks/use-now';
import { useWords } from '@/hooks/use-words';
import { SPACE } from '@/theme';

/** Every article's columns on a laptop: its title, topic, state and when it last changed. */
const TABLE = (words: Words): readonly TableColumn[] => [
  { key: 'title', label: words('admin.site.columns.title'), flex: 1 },
  { key: 'topic', label: words('admin.site.columns.topic'), width: 168 },
  { key: 'state', label: words('admin.site.columns.state'), width: 120 },
  { key: 'changed', label: words('admin.site.columns.changed'), width: 96, end: true },
];

/** A state's word, as a chip when it isn't on the site, so a draft stands out in a list of published ones. */
const stateOf = (row: OwnerArticleRow) => ARTICLE_STATE_LABEL[row.state as ArticleState] ?? row.state;

/** A topic's name, as Site settings has it. */
const topicName = (topics: readonly SiteTopic[], slug: string) => topics.find((t) => t.slug === slug)?.name ?? slug.replaceAll('-', ' ');

/**
 * The site (docs/specs/owner-admin.md, "Site"), under Send: New article
 * over every article, drafts too, the last changed first, as a busy list
 * (the one search box finds a title or address, and filters by the site's
 * topics and by state), each opening its editor; and the site itself (Site
 * settings, Pictures, the articles as everyone sees them), beside the list
 * on a laptop. Someone whose app role can't write the site (support) gets
 * the list, and opens an article to read it.
 */
export default function SitePage() {
  const words = useWords();
  const topics = useSiteTopics();
  const facets = useMemo(() => articleFacets(topics), [topics]);
  const busy = useBusyList({
    key: [...ARTICLES_KEY, 'all'],
    facets,
    rows: (cursor: ArticleCursor | null, ask) => articlesPage(cursor, articleFilter(ask)),
    count: (ask) => articlesCount(articleFilter(ask)),
  });
  return (
    <Screen spreads bar={<TitleBar title={words('admin.site.page')} />} onNearEnd={busy.onNearEnd} testID="admin-site">
      <AdminSwitch page="site" />
      <Site busy={busy} topics={topics} />
    </Screen>
  );
}

function Site({ busy, topics }: { busy: BusyList<OwnerArticleRow>; topics: readonly SiteTopic[] }) {
  const words = useWords();
  const two = useColumns();
  const may = useOwnerMay('site:write');
  const router = useRouter();
  const top = may ? (
    <ButtonRow atEdge>
      <Button label={words('admin.site.newArticle')} icon={PlusIcon} onPress={() => router.push('/admin/site/articles/new' as never)} testID="article-new" />
    </ButtonRow>
  ) : null;
  const site = (
    <Section label={words('admin.site.theSite')} testID="the-site">
      <Row title={words('admin.site.settings')} meta={words('admin.site.settingsMeta')} leading={<RowIcon icon={SettingsIcon} />} href={'/admin/site/settings' as never} chevron testID="site-settings" />
      <Row title={words('admin.site.pictures')} meta={words('admin.site.picturesMeta')} leading={<RowIcon icon={ImagesIcon} />} href={'/admin/site/pictures' as never} chevron testID="site-pictures" />
      <Row title={words('admin.site.open')} meta={words('admin.site.openMeta')} leading={<RowIcon icon={ExternalLinkIcon} />} onPress={() => openOnSite(ARTICLES_PATH)} testID="site-open" />
    </Section>
  );
  if (two) {
    return (
      <Columns
        main={
          <>
            {top}
            <ArticleList busy={busy} topics={topics} />
          </>
        }
        side={<View style={styles.side}>{site}</View>}
      />
    );
  }
  return (
    <>
      {top}
      {site}
      <ArticleList busy={busy} topics={topics} />
    </>
  );
}

function ArticleList({ busy, topics }: { busy: BusyList<OwnerArticleRow>; topics: readonly SiteTopic[] }) {
  const words = useWords();
  const now = useNow();
  const zone = ownerZone();
  const href = (a: OwnerArticleRow) => `/admin/site/articles/${a.id}` as never;
  const router = useRouter();
  const chip = (a: OwnerArticleRow) => (a.state === 'published' ? undefined : <Chip label={stateOf(a)} />);
  return (
    <Section label={words('admin.site.every')} bare testID="articles-every">
      <BusyListView
        busy={busy}
        name="articles"
        placeholder={words('admin.site.searchPlaceholder')}
        noun={(count: string) => words('admin.site.count', { count })}
        columns={TABLE(words)}
        tableRow={(a) => (
          <TableRow
            key={a.id}
            columns={TABLE(words)}
            cells={{ title: a.title, topic: topicName(topics, a.topic), state: chip(a) ?? stateOf(a), changed: listTime(a.updatedAt, now, zone, false) }}
            quiet={['topic', 'state', 'changed']}
            strong={['title']}
            onPress={() => router.push(href(a))}
            accessibilityLabel={[a.title, topicName(topics, a.topic), stateOf(a)].join(', ')}
            testID={`article-row-${a.slug}`}
          />
        )}
        row={(a) => (
          <Row
            key={a.id}
            title={a.title}
            meta={words('admin.site.changed', { topic: topicName(topics, a.topic), when: listTime(a.updatedAt, now, zone, false) })}
            trailing={chip(a)}
            href={href(a)}
            chevron
            testID={`article-row-${a.slug}`}
          />
        )}
        empty={{ icon: FileTextIcon, title: words('admin.site.nothing'), body: words('admin.site.nothingBody') }}
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  side: { gap: SPACE.lg },
});

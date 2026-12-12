import { findArticle } from '@app/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { ArticlesList } from '@/components/articles/articles-list';
import { ArticleWords } from '@/components/articles/article-words';
import { useOpensBeside } from '@/components/page-columns';
import { PageTitle } from '@/components/page-title';
import { Screen } from '@/components/screen';
import { TitleBar } from '@/components/title-bar';
import { useWords } from '@/hooks/use-words';

import NotFound from '../+not-found';

/**
 * One article (jonz.app/articles/split-chores-fairly-with-housemates), open
 * to anyone. On a phone it's a page of its own; on a laptop it opens beside
 * the list of articles, as a Guide topic does, at its own address, so the
 * address people copy and search engines know is always the article's.
 */
export default function ArticlePage() {
  const words = useWords();
  const { slug = '' } = useLocalSearchParams<{ slug?: string }>();
  const beside = useOpensBeside();
  const article = useMemo(() => findArticle(slug, words), [slug, words]);
  if (!article) return <NotFound />;
  const list = words('door.articles.title');
  return (
    <>
      <PageTitle page={article.title} />
      <Screen
        bar={<TitleBar title={list} back={beside ? '/' : '/articles'} backLabel={beside ? undefined : list} />}
        fills={beside}
        testID="article-page"
      >
        {beside ? <ArticlesList open={slug} choose={(next) => router.setParams({ slug: next })} /> : <ArticleWords article={article} />}
      </Screen>
    </>
  );
}

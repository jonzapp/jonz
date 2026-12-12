import { articlePath } from '@app/core';
import { router, type Href } from 'expo-router';

import { ArticlesList } from '@/components/articles/articles-list';
import { PageTitle } from '@/components/page-title';
import { Screen } from '@/components/screen';
import { TitleBar } from '@/components/title-bar';
import { useWords } from '@/hooks/use-words';

/**
 * jonz.app/articles, open to anyone, signed in or not: plain answers to what
 * people sharing a house ask search engines and AI assistants (core's
 * article-*.ts). The web build writes each page's words into it too
 * (public-pages.ts), so they're read without JavaScript.
 */
export default function Articles() {
  const words = useWords();
  const title = words('door.articles.title');
  return (
    <>
      <PageTitle page={title} />
      <Screen bar={<TitleBar title={title} back="/" />} fills testID="articles">
        <ArticlesList open={null} choose={(slug) => router.replace(articlePath(slug) as Href)} />
      </Screen>
    </>
  );
}

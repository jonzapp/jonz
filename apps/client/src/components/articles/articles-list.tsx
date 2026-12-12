import { articleGroups, articlePath, type Article } from '@app/core';
import type { Href } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { ArticleWords } from '@/components/articles/article-words';
import { Pair, useSideBySide } from '@/components/page-columns';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Body } from '@/components/text';
import { useWords } from '@/hooks/use-words';
import { INSET, SECTION_GAP } from '@/theme';

/**
 * The list of articles, in groups (sharing a house, chore charts,
 * comparisons), each row a short name and line. On a phone a row opens the
 * article's own page; on a laptop the article you click (`open`, the first
 * to start) opens beside the list and stays in view as the list scrolls, as
 * a Guide topic does, and `choose` moves the address to it.
 */
export function ArticlesList({ open, choose }: { open: string | null; choose: (slug: string) => void }) {
  const words = useWords();
  const beside = useSideBySide();
  const groups = useMemo(() => articleGroups(words), [words]);
  const chosen: Article = groups.flatMap((g) => g.articles).find((a) => a.slug === open) ?? groups[0].articles[0];
  const list = (
    <View style={styles.stack}>
      <Body style={styles.lead}>{words('door.articles.lead')}</Body>
      {groups.map(({ group, label, articles }) => (
        <Section key={group} label={label}>
          {articles.map((article) => (
            <Row
              key={article.slug}
              title={article.name}
              meta={article.meta}
              {...(beside
                ? { onPress: () => choose(article.slug), current: article.slug === chosen.slug }
                : { href: articlePath(article.slug) as Href, chevron: true })}
              testID={`article-${article.slug}`}
            />
          ))}
        </Section>
      ))}
    </View>
  );
  if (!beside) return list;
  return (
    <Pair
      testID="articles-pair"
      stays="end"
      showing={chosen.slug}
      start={list}
      end={
        <View testID="article-open">
          <ArticleWords key={chosen.slug} article={chosen} />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  stack: { gap: SECTION_GAP },
  lead: { paddingHorizontal: INSET },
});

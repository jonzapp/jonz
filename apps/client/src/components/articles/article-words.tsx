import type { Article } from '@app/core';
import { StyleSheet, View } from 'react-native';

import { ReadingSection } from '@/components/legal/legal-page';
import { Body, Lead, Meta } from '@/components/text';
import { INSET, SECTION_GAP, SPACE } from '@/theme';

/**
 * One article's words, as a page to read: its title (a sentence, too long
 * for the bar, so it heads the words), when it was written, the lead that
 * answers the question, then each section under its heading. On a phone
 * they're the article's own page; on a laptop they sit beside the list.
 */
export function ArticleWords({ article }: { article: Article }) {
  return (
    <View style={styles.stack} testID="article-words">
      <View style={styles.top}>
        <Lead header>{article.title}</Lead>
        <Meta>{article.updated}</Meta>
        <Body>{article.lead}</Body>
      </View>
      {article.sections.map((section) => (
        <ReadingSection key={section.heading} section={section} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SECTION_GAP },
  top: { gap: SPACE.md, paddingHorizontal: INSET },
});

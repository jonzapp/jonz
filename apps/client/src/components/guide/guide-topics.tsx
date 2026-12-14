import type { GuidePage, HowFacts, HowTopic } from '@app/core';
import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { TopicWords } from '@/components/guide/topic-words';
import { Pair, useSideBySide } from '@/components/page-columns';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Body } from '@/components/text';
import { INSET, SECTION_GAP } from '@/theme';

/** Which guide this is: its sections, its numbers, its lead, where a topic opens, and what goes under it. */
export interface GuideOf {
  sections: readonly { label: string; pages: readonly GuidePage[] }[];
  facts: HowFacts;
  lead: string;
  /** A topic's own page, on a phone. */
  topicHref: (topic: HowTopic) => Href;
  /** Under the list on a phone, and under the open topic on a laptop: a house's Ask Jonz, or nothing. */
  foot?: (beside: boolean) => ReactNode;
}

/**
 * The guide's list of pages, in groups, each with what it covers. On a
 * phone a page opens on its own; on a laptop the page you click (`open`,
 * the first to start) opens beside the list and stays in view as the list
 * scrolls.
 */
export function GuideTopics({ guide, open }: { guide: GuideOf; open: string | null }) {
  const beside = useSideBySide();
  const { sections, facts, lead, topicHref, foot } = guide;
  const pages = sections.flatMap((s) => s.pages);
  const chosen: GuidePage = pages.find((p) => p.id === open) ?? pages[0];
  const list = (
    <View style={styles.stack}>
      <Body style={styles.lead}>{lead}</Body>
      {sections.map((section) => (
        <Section key={section.label} label={section.label}>
          {section.pages.map((page) => (
            <Row
              key={page.id}
              title={page.title}
              meta={page.meta}
              {...(beside ? { onPress: () => router.setParams({ topic: page.id }), current: page.id === chosen.id } : { href: topicHref(page.id), chevron: true })}
              testID={`guide-${page.id}`}
            />
          ))}
        </Section>
      ))}
      {beside ? null : foot?.(false)}
    </View>
  );
  if (!beside) return list;
  return (
    <Pair
      testID="guide-pair"
      stays="end"
      showing={chosen.id}
      start={list}
      end={
        <View style={styles.stack} testID="guide-open">
          <Section label={chosen.title} bare>
            <TopicWords key={chosen.id} page={chosen} facts={facts} />
          </Section>
          {foot?.(true)}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  stack: { gap: SECTION_GAP },
  lead: { paddingHorizontal: INSET },
});

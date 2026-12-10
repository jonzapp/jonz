import { guideTopic, type HowFacts, type HowTopic } from '@app/core';
import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { TopicWords } from '@/components/guide/topic-words';
import { Pair, useSideBySide } from '@/components/page-columns';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Body } from '@/components/text';
import { INSET, SECTION_GAP } from '@/theme';
import { useWords } from '@/hooks/use-words';

/** Which guide this is: its sections, its numbers, its lead, where a topic opens, and what goes under it. */
export interface GuideOf {
  sections: readonly { label: string; topics: readonly HowTopic[] }[];
  facts: HowFacts;
  lead: string;
  /** A topic's own page, on a phone. */
  topicHref: (topic: HowTopic) => Href;
  /** Under the list on a phone, and under the open topic on a laptop: a house's Ask Jonz, or nothing. */
  foot?: (beside: boolean) => ReactNode;
}

/**
 * The guide's list of topics, in groups, each with what it covers. On a
 * phone a topic opens its own page; on a laptop the topic you click (`open`,
 * the first to start) opens beside the list and stays in view as the list
 * scrolls. A house's guide (/house/guide) and the open one (/guide) are
 * this, told with different numbers.
 */
export function GuideTopics({ guide, open }: { guide: GuideOf; open: string | null }) {
  const words = useWords();
  const beside = useSideBySide();
  const { sections, facts, lead, topicHref, foot } = guide;
  const chosen: HowTopic = sections.flatMap((s) => s.topics).find((t) => t === open) ?? sections[0].topics[0];
  const list = (
    <View style={styles.stack}>
      <Body style={styles.lead}>{lead}</Body>
      {sections.map((section) => (
        <Section key={section.label} label={section.label}>
          {section.topics.map((topic) => (
            <Row
              key={topic}
              title={guideTopic(topic, words).title}
              meta={guideTopic(topic, words).meta}
              {...(beside ? { onPress: () => router.setParams({ topic }), current: topic === chosen } : { href: topicHref(topic), chevron: true })}
              testID={`guide-${topic}`}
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
      showing={chosen}
      start={list}
      end={
        <View style={styles.stack} testID="guide-open">
          <Section label={guideTopic(chosen, words).title} bare>
            <TopicWords key={chosen} topic={chosen} facts={facts} />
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

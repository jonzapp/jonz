import { isHowTopic } from '@app/core';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AskRow } from '@/components/guide/ask-row';
import { houseFacts, TopicWords } from '@/components/guide/topic-words';
import { HousePage } from '@/components/house/house-page';
import { useGuide } from '@/hooks/use-guide';
import { useOpensBeside } from '@/components/page-columns';
import { useHouse } from '@/hooks/use-house';
import { useMembership } from '@/hooks/use-membership';
import { SECTION_GAP } from '@/theme';
import { ArticleOutline } from '@/components/page-outlines';

import NotFound from '../../../+not-found';
import { useWords } from '@/hooks/use-words';

/**
 * One page of the guide on a phone: a page in this house's own words and
 * numbers (TopicWords), then Ask Jonz about this at the foot. On a laptop it
 * opens beside the list of topics instead, so the page never sits in one
 * column with the room blank beside it.
 */
export default function GuideTopicScreen() {
  const words = useWords();
  const { topic = '' } = useLocalSearchParams<{ topic?: string }>();
  const { session, house } = useMembership();
  const beside = useOpensBeside();
  // The layout's guard only shows the house's screens with a house and a session.
  const { query, view } = useHouse(house!.id, session!.user.id);
  const written = useGuide();
  const page = written.data?.find((p) => p.id === topic);
  if (!isHowTopic(topic) || (written.data && !page)) return <NotFound />;
  if (beside) return <Redirect href={{ pathname: '/house/guide', params: { topic } }} />;
  return (
    <HousePage
      title={page?.title ?? words('door.guide.title')}
      testID="guide-page"
      outline={<ArticleOutline />}
      back="/house/guide"
      backLabel={words('door.guide.title')}
      ready={view !== null && page !== undefined}
      failed={query.isError || written.isError}
      onRetry={() => void Promise.all([query.refetch(), written.refetch()])}
    >
      {() => (
        <View style={styles.stack}>
          <TopicWords page={page!} facts={houseFacts(view!)} />
          <AskRow me={view!.me} title={words('door.guide.askAbout')} />
        </View>
      )}
    </HousePage>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SECTION_GAP },
});

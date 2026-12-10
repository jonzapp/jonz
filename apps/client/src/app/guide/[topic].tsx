import { guideTopic, isOpenGuideTopic, OPEN_GUIDE_FACTS } from '@app/core';
import { Redirect, useLocalSearchParams } from 'expo-router';

import { TopicWords } from '@/components/guide/topic-words';
import { useOpensBeside } from '@/components/page-columns';
import { PageTitle } from '@/components/page-title';
import { Screen } from '@/components/screen';
import { TitleBar } from '@/components/title-bar';
import { useMembership } from '@/hooks/use-membership';
import { useWords } from '@/hooks/use-words';

import NotFound from '../+not-found';

/**
 * One page of the open guide (jonz.app/guide/deal) on a phone, with a new
 * house's numbers. On a laptop it opens beside the list of topics instead,
 * as a house's guide does; someone in a house reads their house's own.
 */
export default function OpenGuideTopic() {
  const words = useWords();
  const { topic = '' } = useLocalSearchParams<{ topic?: string }>();
  const { session, house } = useMembership();
  const beside = useOpensBeside();
  if (!isOpenGuideTopic(topic, words)) return <NotFound />;
  if (session && house) return <Redirect href={`/house/guide/${topic}`} />;
  if (beside) return <Redirect href={{ pathname: '/guide', params: { topic } }} />;
  const { title } = guideTopic(topic, words);
  return (
    <>
      <PageTitle page={title} />
      <Screen bar={<TitleBar title={title} back="/guide" backLabel={words('door.guide.title')} />} testID="open-guide-page">
        <TopicWords topic={topic} facts={OPEN_GUIDE_FACTS} />
      </Screen>
    </>
  );
}

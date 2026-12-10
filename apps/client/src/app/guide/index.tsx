import { OPEN_GUIDE_FACTS, openGuidePath, openGuideSections } from '@app/core';
import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

import { GuideTopics } from '@/components/guide/guide-topics';
import { PageTitle } from '@/components/page-title';
import { Screen } from '@/components/screen';
import { TitleBar } from '@/components/title-bar';
import { useMembership } from '@/hooks/use-membership';
import { useWords } from '@/hooks/use-words';

/**
 * jonz.app/guide: how Jonz works, page by page, for anyone, signed in or
 * not, told with a new house's numbers (core's OPEN_GUIDE_FACTS). The web
 * build writes its words into the page too (public-pages.ts), so search
 * engines and AI assistants read it. Someone in a house gets their house's
 * own guide instead, with its numbers.
 */
export default function OpenGuide() {
  const words = useWords();
  const { session, house } = useMembership();
  const { topic } = useLocalSearchParams<{ topic?: string }>();
  if (session && house) return <Redirect href={topic ? { pathname: '/house/guide', params: { topic } } : '/house/guide'} />;
  const title = words('door.guide.title');
  const guide = {
    sections: openGuideSections(words),
    facts: OPEN_GUIDE_FACTS,
    lead: words('door.guide.openLead'),
    topicHref: (t: Parameters<typeof openGuidePath>[0]) => openGuidePath(t) as Href,
  };
  return (
    <>
      <PageTitle page={title} />
      <Screen bar={<TitleBar title={title} back="/" />} fills testID="open-guide">
        <GuideTopics guide={guide} open={topic ?? null} />
      </Screen>
    </>
  );
}

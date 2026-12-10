import { guideSections } from '@app/core';
import { useLocalSearchParams } from 'expo-router';

import { AskRow } from '@/components/guide/ask-row';
import { GuideTopics, type GuideOf } from '@/components/guide/guide-topics';
import { houseFacts } from '@/components/guide/topic-words';
import { HousePage } from '@/components/house/house-page';
import { useHouse, type HouseView } from '@/hooks/use-house';
import { useMembership } from '@/hooks/use-membership';
import { ListPageOutline } from '@/components/page-outlines';
import { useWords } from '@/hooks/use-words';

/**
 * The guide, from Help's Read the guide (and House's Help): how Jonz works,
 * page by page and rule by rule, in groups. Each opens its page, written
 * with this house's own numbers; Jonz reads the same words (how_it_works),
 * so reading and asking agree. On a phone a topic is a page of its own, and
 * Ask Jonz is at the list's foot for what isn't here. On a laptop the topic
 * you click (?topic=, the first to start) opens beside the list, with Ask
 * Jonz about this under its words, and stays in view as the list scrolls.
 */
export default function GuideScreen() {
  const words = useWords();
  const { session, house } = useMembership();
  const { topic } = useLocalSearchParams<{ topic?: string }>();
  // The layout's guard only shows the house's screens with a house and a session.
  const { query, view } = useHouse(house!.id, session!.user.id);
  return (
    <HousePage
      title={words('door.guide.title')}
      testID="guide"
      outline={<ListPageOutline sections={[4, 3]} />}
      ready={view !== null}
      failed={query.isError}
      onRetry={() => void query.refetch()}
      fills
    >
      {() => <Guide view={view!} open={topic ?? null} />}
    </HousePage>
  );
}

function Guide({ view, open }: { view: HouseView; open: string | null }) {
  const words = useWords();
  const facts = houseFacts(view);
  // A topic this house's guide doesn't have (a family's, in a house of housemates) opens the first.
  const guide: GuideOf = {
    sections: guideSections(facts.family, words),
    facts,
    lead: words('door.guide.lead'),
    topicHref: (topic) => `/house/guide/${topic}` as never,
    foot: (beside) => <AskRow me={view.me} title={words(beside ? 'door.guide.askAbout' : 'door.guide.ask')} />,
  };
  return <GuideTopics guide={guide} open={open} />;
}

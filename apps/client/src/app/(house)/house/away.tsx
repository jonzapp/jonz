import { myTrips } from '@app/core';

import type { AwayView } from '@/api/away';
import { HousePage } from '@/components/house/house-page';
import { AwayMonth, MyTrips } from '@/components/house/time-away';
import { Pair } from '@/components/page-columns';
import { Section } from '@/components/section';
import { useAway } from '@/hooks/use-away';
import { useHouse, type HouseView } from '@/hooks/use-house';
import { useMembership } from '@/hooks/use-membership';
import { usePull, useReadOnFocus } from '@/hooks/use-refresh';
import { RecordOutline } from '@/components/page-outlines';
import { useWords } from '@/hooks/use-words';

/**
 * Time away, pushed from House: who in the house is away on which days of
 * the month, with booking a trip in a sheet from under it, and your own
 * trips (cancel one, or say you're back), beside the calendar on a laptop
 * and over it on a phone. The days that suit you and the Johns you'd rather
 * are your own settings (you/prefs).
 */
export default function AwayScreen() {
  const { session, house } = useMembership();
  // The layout's guard only shows the house's screens with a house and a session.
  return <AwayFor houseId={house!.id} userId={session!.user.id} />;
}

function AwayFor({ houseId, userId }: { houseId: string; userId: string }) {
  const words = useWords();
  const { query, view } = useHouse(houseId, userId);
  const away = useAway(houseId, query.data);
  // Time away doesn't come over Realtime: read it again on the way back here.
  useReadOnFocus(away.refetch, { skipFirst: true });
  const { refreshing, pull } = usePull(houseId, () => Promise.all([query.refetch(), away.refetch()]));

  return (
    <HousePage
      title={words('common.title.away')}
      testID="away-screen" outline={<RecordOutline />}
      fills
      ready={view !== null && away.data !== undefined}
      failed={query.isError || away.isError}
      onRetry={() => void Promise.all([query.refetch(), away.refetch()])}
      refreshing={refreshing}
      onRefresh={pull}
    >
      {() => <AwayPage houseId={houseId} userId={userId} view={view!} away={away.data!} />}
    </HousePage>
  );
}

function AwayPage({
  houseId,
  userId,
  view,
  away,
}: {
  houseId: string;
  userId: string;
  view: HouseView;
  away: AwayView;
}) {
  const words = useWords();
  const { snapshot } = view;
  const { periods, today } = away;
  const mine = myTrips(periods, userId, today);
  const calendar = (
    <Section label={words('house.setup.whosAway')} testID="away-panel">
      <AwayMonth houseId={houseId} periods={periods} people={snapshot.members} me={userId} today={today} weekStarts={snapshot.rules.weekStarts} clock={{ zone: snapshot.rules.timezone, now: view.now }} />
    </Section>
  );
  // With no trips of your own the calendar has the page to itself.
  if (mine.length === 0) return calendar;
  return (
    <Pair
      testID="away-pair"
      endFirst
      start={calendar}
      end={
        <Section label={words('house.away.yours')} testID="my-trips">
          <MyTrips houseId={houseId} periods={mine} today={today} />
        </Section>
      }
    />
  );
}

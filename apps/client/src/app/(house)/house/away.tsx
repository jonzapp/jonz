import type { AwayView } from '@/api/away';
import { HousePage } from '@/components/house/house-page';
import { AwayMonth, HouseTrips } from '@/components/house/time-away';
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
 * the month, with its key and booking a trip under it, and everyone's
 * trips still to come (yours to cancel, or to say you're back), beside the
 * calendar on a laptop and over it on a phone. The days that suit you and the Johns you'd rather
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
  const calendar = (
    <Section label={words('house.setup.whosAway')} testID="away-panel">
      <AwayMonth houseId={houseId} periods={periods} people={snapshot.members} me={userId} today={today} weekStarts={snapshot.rules.weekStarts} clock={{ zone: snapshot.rules.timezone, now: view.now }} />
    </Section>
  );
  // Everyone's trips beside the calendar on a laptop, over it on a phone: who's away is the first thing you see.
  return (
    <Pair
      testID="away-pair"
      endFirst
      start={calendar}
      end={
        <Section label={words('house.away.comingUp')} testID="house-trips">
          <HouseTrips houseId={houseId} periods={periods} people={snapshot.members} me={userId} today={today} />
        </Section>
      }
    />
  );
}

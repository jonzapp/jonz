import { familyHides, hasPass } from '@app/core';

import { HistorySection } from '@/components/house-page/history-section';
import { PassLocked } from '@/components/house-page/pass-section';
import { PocketSection } from '@/components/house-page/pocket-section';
import { SettleUpSection } from '@/components/house-page/settle-up';
import { SetupSection } from '@/components/house-page/setup-section';
import { TableSection } from '@/components/house-page/table-section';
import { ColumnStacks } from '@/components/page-columns';
import { PageTitle } from '@/components/page-title';
import { ReadFailed } from '@/components/read-state';
import { Screen } from '@/components/screen';
import { PageName, TitleBar } from '@/components/title-bar';
import { TourSpot } from '@/components/tour/tour-spot';
import { useAway } from '@/hooks/use-away';
import { useHouse, type HouseView } from '@/hooks/use-house';
import { useMembership } from '@/hooks/use-membership';
import { usePocket } from '@/hooks/use-pocket';
import { usePull, useReadOnFocus } from '@/hooks/use-refresh';
import { useStake } from '@/hooks/use-stake';
import { useTable } from '@/hooks/use-table';
import { Waiting } from '@/components/waiting';
import { HouseOutline } from '@/components/page-outlines';
import { useWords } from '@/hooks/use-words';

/**
 * House, the third tab: one page in four parts, under plain headings, with
 * nothing behind a switch. Settling up, while there's any (pocket money in
 * a family); Standings, this week, this month or since you joined; History,
 * everyone's last few weeks with the money by month and the Wall; and The
 * house, a row to each of its own pages and the Pass. On a laptop they sit
 * in three columns. A kid's is the same, with how the family runs to read.
 * Each part is its own component in components/house-page. Without the
 * Pass, Standings gives way to a row to the Pass page. The pages it pushes
 * keep the tabs (house/_layout is a stack).
 */
export default function HouseScreen() {
  const { session, house } = useMembership();
  // The layout's guard only shows the house's screens with a house and a session.
  return <HouseFor houseId={house!.id} userId={session!.user.id} />;
}

function HouseFor({ houseId, userId }: { houseId: string; userId: string }) {
  const words = useWords();
  const { query, view } = useHouse(houseId, userId);
  const table = useTable(houseId, query.data);
  const stake = useStake(houseId, query.data);
  const away = useAway(houseId, query.data);
  const pocket = usePocket(houseId, query.data);
  // Who lives here, the rules and time away aren't sent over Realtime, so
  // read the house again each time House comes into view.
  useReadOnFocus(query.refetch);
  const { refreshing, pull } = usePull(houseId, () =>
    Promise.all([query.refetch(), table.refetch(), stake.refetch(), away.refetch(), pocket.refetch()]),
  );

  const snapshot = view?.snapshot;
  // The bar names the tab, short enough to sit on one line beside Help and the sparkles; the house's own name heads the page.
  const bar = <TitleBar title={words('common.title.house')} />;

  return (
    <Screen bar={bar} fills refreshing={refreshing} onRefresh={pull} testID="house-screen">
      <PageTitle page={words('common.title.house')} />
      {snapshot ? <PageName>{snapshot.house.name}</PageName> : null}
      <Waiting ready={view != null} failed={query.isError} onRetry={() => void query.refetch()} outline={<HouseOutline />}>
        {() => <HouseSections houseId={houseId} userId={userId} view={view!} table={table} stake={stake} away={away} pocket={pocket} />}
      </Waiting>
    </Screen>
  );
}

/**
 * House's four parts: settling up (or pocket money) and Standings in the
 * first column, History in the second and The house in the third, where a
 * laptop has room; one stack on a phone, in that order.
 */
function HouseSections({
  houseId,
  userId,
  view,
  table,
  stake,
  away,
  pocket,
}: {
  houseId: string;
  userId: string;
  view: HouseView;
  table: ReturnType<typeof useTable>;
  stake: ReturnType<typeof useStake>;
  away: ReturnType<typeof useAway>;
  pocket: ReturnType<typeof usePocket>;
}) {
  const words = useWords(view.snapshot.house.kind);
  const unlocked = hasPass(view.snapshot.house.pass, view.now);
  // A family has no Stake: no settling up and no money by month (familyHides). Pocket money in their place.
  const noStake = familyHides(view.snapshot.house.kind).stake;
  // A kid in a family: their parents run it, so its setup is theirs to read and the Pass isn't theirs to buy.
  const kid = view.snapshot.house.kind === 'family' && view.me?.role !== 'admin';
  const money = noStake || !unlocked ? null : stake.data ?? null;
  const top = noStake ? (
    <PocketSection houseId={houseId} userId={userId} view={view} pocket={pocket} />
  ) : unlocked ? (
    <>
      {stake.isError ? <ReadFailed message={words('house.page.stakeUnreadable')} onRetry={() => void stake.refetch()} /> : null}
      {stake.data ? <SettleUpSection houseId={houseId} userId={userId} view={view} stake={stake.data} /> : null}
    </>
  ) : null;
  const standings = unlocked ? (
    <TableSection userId={userId} view={view} table={table} stake={stake} away={away} pocket={pocket} />
  ) : (
    // Locked, the tour still lights where Standings would be.
    <TourSpot id="house.table">
      <PassLocked label={words('house.page.table')} feature={words('house.pass.table')} testID="table-locked" />
    </TourSpot>
  );
  return (
    <ColumnStacks
      testID="house-columns"
      columns={[
        [top, standings],
        [<HistorySection key="history" houseId={houseId} userId={userId} view={view} stake={money} />],
        [<SetupSection key="house" houseId={houseId} userId={userId} view={view} kid={kid} />],
      ]}
    />
  );
}

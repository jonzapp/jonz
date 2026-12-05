import { formatMoney, localDate, memberCan, moneyMonths, monthLabel } from '@app/core';
import { CoinsIcon, RotateCcwIcon } from 'lucide-react-native';
import { useState } from 'react';

import { EmptyState } from '@/components/empty-state';
import { MoneyCalendar } from '@/components/house-page/money-calendar';
import { PageTitle } from '@/components/page-title';
import { ReadFailed } from '@/components/read-state';
import { ResetSheet } from '@/components/reset-sheet';
import { Row, RowIcon } from '@/components/row';
import { Screen } from '@/components/screen';
import { TitleBar, TopLine } from '@/components/title-bar';
import { useHouse } from '@/hooks/use-house';
import { useMembership } from '@/hooks/use-membership';
import { usePull } from '@/hooks/use-refresh';
import { useStake } from '@/hooks/use-stake';
import { Waiting } from '@/components/waiting';
import { StakeOutline } from '@/components/page-outlines';
import { useWords } from '@/hooks/use-words';

/**
 * Money by month, pushed from House's History: the house's month calendar
 * (the one Who's away draws), each day marked for the Johns done late or
 * missed on it, paged back month by month, and beside it the month in
 * words: who lost what, the shares on one line, payments. The month so far
 * and settling up live on House. An admin can let everyone off one of the
 * last two months from the foot of its words, through the reset sheet.
 */
export default function StakeScreen() {
  const { session, house } = useMembership();
  // The layout's guard only shows the house's screens with a house and a session.
  return <StakeFor houseId={house!.id} userId={session!.user.id} />;
}

function StakeFor({ houseId, userId }: { houseId: string; userId: string }) {
  const words = useWords();
  const { query, view } = useHouse(houseId, userId);
  const stake = useStake(houseId, query.data);
  const { refreshing, pull } = usePull(houseId, () => Promise.all([query.refetch(), stake.refetch()]));
  const [letOff, setLetOff] = useState<string | null>(null);

  const rules = view?.snapshot.rules;
  const months =
    view && rules && stake.data
      ? moneyMonths({ ledger: stake.data.ledger, me: userId, members: view.snapshot.members, currency: rules.currency, zone: rules.timezone }, words)
      : null;
  const today = view && rules ? localDate(view.now, rules.timezone) : '';
  const empty = months?.length === 0;
  const nothingAtAll = stake.data?.ledger.length === 0;
  // The two latest months with forfeits in them, for an admin to let off.
  const forfeitMonths =
    memberCan(view?.me, 'history:write') && stake.data
      ? [...new Set(stake.data.ledger.filter((l) => l.kind === 'forfeit').map((l) => l.month))].sort().reverse().slice(0, 2)
      : [];

  // An admin's Let everyone off, as the last row of that month's card.
  const letOffRow = (month: string) =>
    forfeitMonths.includes(month) ? (
      <Row
        leading={<RowIcon icon={RotateCcwIcon} />}
        title={words('house.resets.letOff', { month: monthLabel(month, words).split(' ')[0] })}
        titleLines={2}
        meta={words('house.resets.letOffMeta')}
        onPress={() => setLetOff(month)}
        testID={`let-off-${month}`}
      />
    ) : null;

  return (
    <Screen
      bar={
        <TitleBar
          title={words('house.stake.title')}
          back="/house"
          backLabel={words('common.section.house')}
        />
      }
      refreshing={refreshing}
      onRefresh={pull}
      fills
      testID="stake-screen"
    >
      <PageTitle page={words('house.stake.title')} />
      {rules ? <TopLine>{words('house.stake.sub', { stake: formatMoney(rules.stakeMinor, rules.currency, words) })}</TopLine> : null}
      {!months ? (
        query.isError || stake.isError ? (
          <ReadFailed
            message={query.isError ? undefined : words('house.page.stakeUnreadable')}
            onRetry={() => void Promise.all([query.refetch(), stake.refetch()])}
          />
        ) : (
          <Waiting ready={false} label={words('house.page.readingStake')} outline={<StakeOutline />} />
        )
      ) : nothingAtAll || empty ? (
        <EmptyState icon={CoinsIcon} title={words('house.stake.empty')} body={words('house.stake.emptyBody')} />
      ) : (
        <MoneyCalendar months={months} weekStarts={rules?.weekStarts ?? 1} today={today} me={userId} footOf={letOffRow} />
      )}
      <ResetSheet
        ask={letOff ? { houseId, kind: 'letoff', month: letOff } : null}
        userId={userId}
        words={{ month: letOff ?? undefined }}
        onClose={() => setLetOff(null)}
      />
    </Screen>
  );
}

import { familyHides, hasPass, memberCan, monthLostLine, monthMoney, type MonthMoney, type MonthPerson } from '@app/core';
import { router, useLocalSearchParams } from 'expo-router';
import { CoinsIcon, RotateCcwIcon } from 'lucide-react-native';
import { useState } from 'react';

import { Avatar } from '@/components/avatar';
import { Money } from '@/components/house-page/money';
import { ResetSheet } from '@/components/reset-sheet';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { Sheet } from '@/components/sheet';
import type { StakeRead } from '@/api/stake';
import type { HouseView } from '@/hooks/use-house';
import { useStake } from '@/hooks/use-stake';
import { useWords } from '@/hooks/use-words';

/**
 * A closed month's money, as Track record shows it on Month (Glyn, 7 Dec
 * 2026: Money by month went into the one view): what each person lost and
 * got, or null while the month is open, in a family (no Stake) or without
 * the House Pass. With `month` null, the month the page shows is this one.
 */
export function useMonthMoney(view: HouseView, month: string | null): { money: MonthMoney; stake: StakeRead } | null {
  const words = useWords();
  const { snapshot } = view;
  const stake = useStake(snapshot.house.id, snapshot);
  const shown = familyHides(snapshot.house.kind).stake || !hasPass(snapshot.house.pass, view.now) ? null : stake.data;
  if (!shown || month === null || !shown.closedMonths.includes(month)) return null;
  const rules = snapshot.rules;
  const money = monthMoney(
    { ledger: shown.ledger, me: view.me?.userId ?? '', members: snapshot.members, currency: rules.currency, zone: rules.timezone },
    month,
    words,
  );
  return { money, stake: shown };
}

/**
 * The month's money as a section of its own above the month's Johns: one
 * row, saying who lost what, that opens the month's sheet (`?money=1`, so
 * a link can open it: the Wall's month post, a let-off's notice).
 */
export function MonthMoneySection({ view, money, stake }: { view: HouseView; money: MonthMoney; stake: StakeRead }) {
  const words = useWords();
  const { money: open } = useLocalSearchParams<{ money?: string }>();
  const name = money.label.split(' ')[0];
  return (
    <Section label={words('house.stake.moneyLabel')} right={words('house.stake.closed')} testID="month-money">
      <Row
        leading={<RowIcon icon={CoinsIcon} />}
        title={words('house.stake.monthMoney', { month: name })}
        meta={monthLostLine(money, words)}
        metaLines={2}
        chevron
        onPress={() => router.setParams({ money: '1' })}
        testID="month-money-row"
      />
      <MonthMoneySheet view={view} money={money} stake={stake} visible={open === '1'} />
    </Section>
  );
}

/**
 * The month's sheet: each person once, the most lost first, what they lost
 * and got and where that leaves them (up in good green, down in hazard);
 * then the month's payments and corrections; then, for an admin, Let
 * everyone off one of the last two months with forfeits, through the reset
 * sheet once this one has gone (a sheet never opens a second).
 */
function MonthMoneySheet({ view, money, stake, visible }: { view: HouseView; money: MonthMoney; stake: StakeRead; visible: boolean }) {
  const words = useWords();
  const userId = view.me?.userId ?? '';
  const [letOff, setLetOff] = useState<{ month: string; open: boolean } | null>(null);
  const name = money.label.split(' ')[0];
  // The two latest months with forfeits in them, for an admin to let off.
  const letOffMonths = memberCan(view.me, 'history:write')
    ? [...new Set(stake.ledger.filter((l) => l.kind === 'forfeit').map((l) => l.month))].sort().reverse().slice(0, 2)
    : [];
  const close = () => router.setParams({ money: undefined });
  return (
    <>
      <Sheet
        visible={visible}
        title={words('house.stake.monthMoney', { month: name })}
        onClose={close}
        onDismissed={() => setLetOff((was) => (was ? { ...was, open: true } : null))}
        flush
        testID="month-sheet"
      >
        <Section label={words('house.stake.whoLostGained')}>
          {money.people.map((p) => (
            <PersonRow key={p.userId} person={p} me={p.userId === userId} />
          ))}
          {money.others.map((line) => (
            <Row key={line.id} title={line.title} titleLines={2} meta={line.meta} trailing={line.amount !== null ? <Money value={line.amount} losing={line.losing} /> : undefined} testID="month-line" />
          ))}
          {money.people.length === 0 ? <Row title={words('house.stake.cleanMonth')} titleLines={2} /> : null}
          {letOffMonths.includes(money.month) ? (
            <Row
              leading={<RowIcon icon={RotateCcwIcon} />}
              title={words('house.resets.letOff', { month: name })}
              titleLines={2}
              meta={words('house.resets.letOffMeta')}
              onPress={() => {
                setLetOff({ month: money.month, open: false });
                close();
              }}
              testID={`let-off-${money.month}`}
            />
          ) : null}
        </Section>
      </Sheet>
      <ResetSheet
        ask={letOff?.open ? { houseId: view.snapshot.house.id, kind: 'letoff', month: letOff.month } : null}
        userId={userId}
        words={{ month: letOff?.month }}
        onClose={() => setLetOff(null)}
      />
    </>
  );
}

/** Someone's month in one row: their picture, what they lost and got, and where it leaves them. */
function PersonRow({ person, me }: { person: MonthPerson; me: boolean }) {
  return (
    <Row
      leading={<Avatar name={person.fullName} userId={person.userId} me={me} />}
      title={person.name}
      meta={person.meta}
      metaLines={2}
      trailing={<Money value={person.net} losing={person.trend === 'down'} gaining={person.trend === 'up'} />}
      testID="month-person"
    />
  );
}

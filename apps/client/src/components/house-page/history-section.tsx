import { monthLabel, monthOf, monthsInWords, startedWeeks } from '@app/core';
import { ChartNoAxesColumnIcon, CoinsIcon, MessageSquareIcon } from 'lucide-react-native';
import { View } from 'react-native';

import type { StakeRead } from '@/api/stake';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { TourSpot } from '@/components/tour/tour-spot';
import type { HouseView } from '@/hooks/use-house';
import { useRecord } from '@/hooks/use-record';
import { useWords } from '@/hooks/use-words';

/**
 * History on House: rows to the whole Track record (every week back to the
 * first, once there is one), to the money month by month (`stake`: none in a
 * family, which has no Stake, or without the Pass) and to the Wall,
 * everything that's happened. Everyone's last few weeks are Standings' (one
 * list, 5 Dec), so they aren't drawn here again.
 */
export function HistorySection({
  houseId,
  view,
  stake,
}: {
  houseId: string;
  view: HouseView;
  stake: StakeRead | null;
}) {
  const words = useWords(view.snapshot.house.kind);
  const read = useRecord(houseId);
  const first = read.data ? startedWeeks(read.data.weeks, view.now)[0] : undefined;
  // The last two months shared out, earliest first.
  const closed = stake ? [...stake.closedMonths].sort().slice(-2) : [];
  return (
    <TourSpot id="house.history">
      <View testID="history-section">
        <Section label={words('house.history.label')}>
          {first ? (
            <Row
              leading={<RowIcon icon={ChartNoAxesColumnIcon} />}
              title={words('house.history.record')}
              meta={words('house.history.recordMeta', { month: monthLabel(monthOf(new Date(first.starts_at), view.snapshot.rules.timezone), words) })}
              metaLines={3}
              href="/week/record"
              chevron
              testID="to-record"
            />
          ) : null}
          {stake ? (
            <Row
              leading={<RowIcon icon={CoinsIcon} />}
              title={words('house.history.money')}
              meta={closed.length > 0 ? words('house.history.moneyMeta', { months: monthsInWords(closed, words) }) : words('house.history.moneyNone')}
              href="/house/stake"
              chevron
              testID="to-stake"
            />
          ) : null}
          <Row
            leading={<RowIcon icon={MessageSquareIcon} />}
            title={words('wall.page.title')}
            meta={words('house.history.wallMeta')}
            href="/house/wall"
            chevron
            testID="to-wall"
          />
        </Section>
      </View>
    </TourSpot>
  );
}

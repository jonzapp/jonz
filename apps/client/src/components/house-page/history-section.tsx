import { monthLabel, monthOf, startedWeeks } from '@app/core';
import { ChartNoAxesColumnIcon, MessageSquareIcon } from 'lucide-react-native';
import { View } from 'react-native';

import type { StakeRead } from '@/api/stake';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { TourSpot } from '@/components/tour/tour-spot';
import type { HouseView } from '@/hooks/use-house';
import { useRecord } from '@/hooks/use-record';
import { useWords } from '@/hooks/use-words';

/**
 * History on House: two rows (7 Dec 2026), to the Track record (every week
 * back to the first, once there is one, its Johns and, with a Stake, each
 * closed month's money: `stake`, none in a family or without the Pass) and
 * to the Wall, everything that's happened. Everyone's last few weeks are
 * Standings' (one list, 5 Dec), so they aren't drawn here again.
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
  return (
    <TourSpot id="house.history">
      <View testID="history-section">
        <Section label={words('house.history.label')}>
          {first ? (
            <Row
              leading={<RowIcon icon={ChartNoAxesColumnIcon} />}
              title={words('house.history.record')}
              meta={words(stake ? 'house.history.recordMetaMoney' : 'house.history.recordMeta', {
                month: monthLabel(monthOf(new Date(first.starts_at), view.snapshot.rules.timezone), words),
              })}
              metaLines={3}
              href="/week/record"
              chevron
              testID="to-record"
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

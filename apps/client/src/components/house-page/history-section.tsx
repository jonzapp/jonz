import { monthLabel, monthOf, startedWeeks } from '@app/core';
import { ChartNoAxesColumnIcon, MessageSquareIcon } from 'lucide-react-native';
import { View } from 'react-native';

import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { TourSpot } from '@/components/tour/tour-spot';
import type { HouseView } from '@/hooks/use-house';
import { useRecord } from '@/hooks/use-record';
import { useWords } from '@/hooks/use-words';

/**
 * History on House: two rows (7 Dec 2026), to the Track record (every week
 * back to the first, once there is one) and to the Wall, everything that's
 * happened. Each says so in one line on a phone, so the two rows are one
 * height (Glyn, rows one height, 11 Dec). Everyone's last few weeks are
 * Standings' (one list, 5 Dec), so they aren't drawn here again.
 */
export function HistorySection({ houseId, view }: { houseId: string; view: HouseView }) {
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
              meta={words('house.history.recordMeta', {
                month: monthLabel(monthOf(new Date(first.starts_at), view.snapshot.rules.timezone), words),
              })}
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

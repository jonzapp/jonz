import { monthLabel, monthOf, monthsInWords, recentRecord, startedWeeks, type RecordMark } from '@app/core';
import { router } from 'expo-router';
import { ChartNoAxesColumnIcon, CoinsIcon, MessageSquareIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import type { StakeRead } from '@/api/stake';
import { Group } from '@/components/group';
import { RecordOutline } from '@/components/page-outlines';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { TourSpot } from '@/components/tour/tour-spot';
import { Waiting } from '@/components/waiting';
import { changedOther, RecordGrid, RecordKey } from '@/components/week/track-record';
import type { HouseView } from '@/hooks/use-house';
import { useRecord } from '@/hooks/use-record';
import { useWords } from '@/hooks/use-words';
import { SPACE } from '@/theme';

/** The key's colours, in the order they read. This week's outline is in its sentence. */
const KEY: readonly RecordMark[] = ['clean', 'late', 'missed', 'covered', 'letOff', 'skipped', 'away'];

/**
 * History on House: everyone's last few weeks (recentRecord), a bar a week
 * coloured by its worst John, best on time first, with the key as the
 * grid's last line, so standings over time sit beside this week's. A row
 * opens that person's track record. Under the grid, rows to the whole Track
 * record (every week back to the first, once there is one), to the money
 * month by month (`stake`: none in a family, which has no Stake, or without
 * the Pass) and to the Wall, everything that's happened.
 */
export function HistorySection({
  houseId,
  userId,
  view,
  stake,
}: {
  houseId: string;
  userId: string;
  view: HouseView;
  stake: StakeRead | null;
}) {
  const words = useWords(view.snapshot.house.kind);
  const read = useRecord(houseId);
  const members = view.snapshot.members;
  const nameOf = (id: string) => members.find((m) => m.userId === id)?.name ?? words('week.record.someoneGone');
  // In a family only the kids are scored, as in Standings.
  const scored = view.snapshot.house.kind === 'family' ? members.filter((m) => m.role !== 'admin') : members;
  const record = read.data
    ? recentRecord({ ...read.data, memberIds: scored.map((m) => m.userId), now: view.now, zone: view.snapshot.rules.timezone }, words)
    : null;
  const first = read.data ? startedWeeks(read.data.weeks, view.now)[0] : undefined;
  const shown = record ? KEY.filter((mark) => record.rows.some((r) => r.cells.some((c) => c.mark === mark))) : [];
  // A paler bar, a week an admin changed (a reset), is named in the key when one shows; a let-off one has its own word.
  const changed = record ? record.rows.some((r) => r.cells.some(changedOther)) : false;
  // The last two months shared out, earliest first.
  const closed = stake ? [...stake.closedMonths].sort().slice(-2) : [];
  return (
    <TourSpot id="house.history">
      <View testID="history-section">
        <Section label={words('house.history.label')} right={record?.range}>
          {record ? (
            <RecordGrid
              rows={record.rows}
              viewerId={userId}
              nameOf={nameOf}
              onOpen={(id) => router.push({ pathname: '/week/record/[userId]', params: { userId: id, span: 'year' } })}
              foot={<RecordKey about={words('week.record.intro')} marks={shown} changed={changed} />}
            />
          ) : (
            <Waiting ready={false} failed={read.isError} onRetry={() => void read.refetch()} outline={<RecordOutline />} />
          )}
        </Section>
        <View style={styles.rows}>
          <Group>
            {first ? (
              <Row
                leading={<RowIcon icon={ChartNoAxesColumnIcon} />}
                title={words('house.history.record')}
                meta={words('house.history.recordMeta', { month: monthLabel(monthOf(new Date(first.starts_at), view.snapshot.rules.timezone), words) })}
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
          </Group>
        </View>
      </View>
    </TourSpot>
  );
}

const styles = StyleSheet.create({
  // A step apart from the grid, as one section: the grid's label covers both.
  rows: { marginTop: SPACE.lg },
});

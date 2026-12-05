import { readSpan } from '@app/core';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useOpensBeside } from '@/components/page-columns';
import { PageTitle } from '@/components/page-title';
import { Screen } from '@/components/screen';
import { TitleBar, TopLine } from '@/components/title-bar';
import { PersonSections, RecordSpanPicker, TheirWeeks, usePersonRecord, type PersonSpan } from '@/components/week/person-record';
import { useMembership } from '@/hooks/use-membership';
import { INSET, SPACE } from '@/theme';
import { useWords } from '@/hooks/use-words';

/**
 * One person's track record on a phone, pushed from a row of it: the span,
 * their bars with which week, month or year beside the heading (`?at=`, back
 * to the house's first week), then where their points come from and what
 * happens next (PersonSections). On a laptop it opens beside the grid
 * instead, so the page never sits in one column with the room blank beside it.
 */
export default function RecordPersonScreen() {
  const { session, house } = useMembership();
  const { userId: personId, span, at } = useLocalSearchParams<{ userId: string; span?: string; at?: string }>();
  const beside = useOpensBeside();
  if (beside) return <Redirect href={{ pathname: '/week/record', params: { span: readSpan(span), open: personId, ...(at ? { at } : {}) } }} />;
  // The layout's guard only shows the house's screens with a house and a session.
  return <PersonRecordPage houseId={house!.id} userId={session!.user.id} of={{ personId, span: readSpan(span), at: at ?? null }} />;
}

function PersonRecordPage({ houseId, userId, of }: { houseId: string; userId: string; of: PersonSpan }) {
  const words = useWords();
  const { span } = of;
  const record = usePersonRecord(houseId, userId, of);
  return (
    <Screen
      bar={
        <TitleBar
          title={record.name}
          back={{ pathname: '/week/record', params: { span, ...(record.at ? { at: record.at } : {}) } }}
          backLabel={words('week.record.title')}
        />
      }
      refreshing={record.refreshing}
      onRefresh={record.pull}
      testID="record-person-screen"
    >
      <PageTitle page={record.name} />
      {record.range ? <TopLine>{record.range}</TopLine> : null}
      <View style={styles.top}>
        <RecordSpanPicker span={span} />
      </View>
      <TheirWeeks record={record} span={span} userId={userId} />
      <PersonSections record={record} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  // On the leading edge, where the sections' labels start.
  top: { paddingHorizontal: INSET, gap: SPACE.md },
});

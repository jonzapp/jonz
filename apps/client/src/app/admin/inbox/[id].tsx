import { Redirect, useLocalSearchParams } from 'expo-router';
import { useWindowDimensions } from 'react-native';

import { ReportPanel } from '@/components/admin/report-panel';
import { Screen } from '@/components/screen';
import { TitleBar } from '@/components/title-bar';
import { COLUMNS_MIN, WIDE } from '@/theme';
import { useRailWidth } from '@/hooks/use-rail';
import { useWords } from '@/hooks/use-words';

/** One report on a phone: the Inbox's side panel as a page of its own. */
export default function InboxReportPage() {
  const words = useWords();
  const { id } = useLocalSearchParams<{ id: string }>();
  // On a laptop it opens beside the list, so the page never sits in one column with the room blank beside it.
  const windowWidth = useWindowDimensions().width;
  const rail = useRailWidth();
  const laptop = windowWidth >= WIDE && windowWidth - rail >= COLUMNS_MIN;
  if (laptop) return <Redirect href={{ pathname: '/admin/inbox', params: { open: id } }} />;
  return (
    <Screen bar={<TitleBar title={words('common.report.inbox')} back="/admin/inbox" backLabel={words('common.report.inbox')} />} testID="admin-inbox-report">
      <ReportPanel id={id} />
    </Screen>
  );
}

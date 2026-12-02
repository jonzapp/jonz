import { HousePage } from '@/components/house/house-page';
import { PrefsForm } from '@/components/house/prefs-form';
import { SettingsOutline } from '@/components/page-outlines';
import { useHouse } from '@/hooks/use-house';
import { useJohnList } from '@/hooks/use-john-list';
import { useMembership } from '@/hooks/use-membership';
import { usePull, useReadOnFocus } from '@/hooks/use-refresh';
import { useWords } from '@/hooks/use-words';

/**
 * Preferences, pushed from Settings: the days that suit you,
 * your best time and the Johns you'd rather or rather not, which the deal
 * goes by each Monday. They're yours alone, so they're with your own
 * settings, not on House's Time away (where they were, and where an old
 * link to /house/prefs no longer lands).
 */
export default function YourPrefsScreen() {
  const { session, house } = useMembership();
  // The layout's guard only shows the house's screens with a house and a session.
  return <YourPrefsFor houseId={house!.id} userId={session!.user.id} />;
}

function YourPrefsFor({ houseId, userId }: { houseId: string; userId: string }) {
  const words = useWords();
  const { query, view } = useHouse(houseId, userId);
  const list = useJohnList(houseId);
  // The John list doesn't come over Realtime: read it again on the way back here.
  useReadOnFocus(list.refetch, { skipFirst: true });
  const { refreshing, pull } = usePull(houseId, () => Promise.all([query.refetch(), list.refetch()]));
  // Read here, not in the callback below: the React Compiler can hoist a field read out of it, before it's ready.
  const prefs = view?.snapshot.members.find((m) => m.userId === userId)?.prefs ?? null;
  const johns = list.data ?? null;

  return (
    <HousePage
      title={words('common.title.prefs')}
      back="/you"
      backLabel={words('common.section.you')}
      testID="your-prefs-screen"
      outline={<SettingsOutline sections={[1, 1, 3]} />}
      fills
      ready={prefs !== null && johns !== null}
      failed={query.isError || list.isError}
      onRetry={() => void Promise.all([query.refetch(), list.refetch()])}
      refreshing={refreshing}
      onRefresh={pull}
    >
      {() => <PrefsForm houseId={houseId} saved={prefs!} list={johns!} />}
    </HousePage>
  );
}

import { BellIcon, ShareIcon, SquarePlusIcon } from 'lucide-react-native';

import { CardRows } from '@/components/group';
import { Row, RowIcon } from '@/components/row';
import { Sheet } from '@/components/sheet';
import { useWords } from '@/hooks/use-words';

/**
 * Putting Jonz on an iPhone's or iPad's home screen, a tap to a row: the only
 * way reminders reach one from the web. The app there keeps its own sign-in,
 * so its last step says to sign in once more. Rows for a sheet, under its words.
 */
export function HomeScreenSteps() {
  const words = useWords();
  return (
    <CardRows testID="home-screen-steps">
      <Row leading={<RowIcon icon={ShareIcon} />} title={words('house.reminders.homeShare')} meta={words('house.reminders.homeShareMeta')} />
      <Row leading={<RowIcon icon={SquarePlusIcon} />} title={words('house.reminders.homeAdd')} titleLines={2} meta={words('house.reminders.homeAddMeta')} />
      <Row leading={<RowIcon icon={BellIcon} />} title={words('house.reminders.homeOpen')} meta={words('house.reminders.homeOpenMeta')} />
    </CardRows>
  );
}

/** The steps in a sheet of their own, from Today's offer and a new house's setup. */
export function HomeScreenSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const words = useWords();
  return (
    <Sheet visible={visible} onClose={onClose} title={words('house.reminders.homeTitle')} description={words('house.reminders.homeAbout')} testID="home-screen-sheet">
      <HomeScreenSteps />
    </Sheet>
  );
}

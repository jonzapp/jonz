import { useLocalSearchParams, useRouter } from 'expo-router';
import { ImagesIcon } from 'lucide-react-native';

import { PicturePanel, useListedPicture } from '@/components/admin/picture-panel';
import { useOwnerMay } from '@/components/admin/use-owner-may';
import { EmptyState } from '@/components/empty-state';
import { Screen } from '@/components/screen';
import { TitleBar } from '@/components/title-bar';
import { useWords } from '@/hooks/use-words';

/**
 * One picture as its own page: a phone's way in from Pictures. It's the
 * picture the list was showing; opened from anywhere else, it points back
 * to Pictures. Saving or deleting goes back there.
 */
export default function PicturePage() {
  const words = useWords();
  const router = useRouter();
  const may = useOwnerMay('site:write');
  const { id } = useLocalSearchParams<{ id: string }>();
  const picture = useListedPicture(id);
  const back = () => router.dismissTo('/admin/site/pictures' as never);
  return (
    <Screen
      bar={<TitleBar title={picture?.name ?? words('admin.pictures.page')} back={'/admin/site/pictures' as never} backLabel={words('admin.pictures.page')} />}
      testID="admin-picture"
    >
      {picture ? (
        <PicturePanel picture={picture} may={may} onGone={back} onSaved={back} />
      ) : (
        <EmptyState icon={ImagesIcon} title={words('admin.pictures.notListed')} body={words('admin.pictures.notListedBody')} />
      )}
    </Screen>
  );
}

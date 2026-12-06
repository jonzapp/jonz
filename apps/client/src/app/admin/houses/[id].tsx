import { useQuery } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useWindowDimensions } from 'react-native';

import { ownerHouse } from '@/api/houses';
import { HOUSES_KEY, HousePanel } from '@/components/admin/house-panel';
import { Screen } from '@/components/screen';
import { TitleBar } from '@/components/title-bar';
import { COLUMNS_MIN, WIDE } from '@/theme';
import { useRailWidth } from '@/hooks/use-rail';
import { useWords } from '@/hooks/use-words';

/**
 * One house on a phone: the Houses side panel as a page of its own, titled
 * by the house's name once it's read (the panel's read, shared), so the
 * name isn't said twice under a page called Houses.
 */
export default function HousePage() {
  const words = useWords();
  const { id } = useLocalSearchParams<{ id: string }>();
  const house = useQuery({ queryKey: [...HOUSES_KEY, 'house', id], queryFn: () => ownerHouse(id) });
  // On a laptop it opens beside the list, so the page never sits in one column with the room blank beside it.
  const windowWidth = useWindowDimensions().width;
  const rail = useRailWidth();
  const laptop = windowWidth >= WIDE && windowWidth - rail >= COLUMNS_MIN;
  if (laptop) return <Redirect href={{ pathname: '/admin/houses', params: { open: id } }} />;
  return (
    <Screen
      bar={<TitleBar title={house.data?.name ?? words('admin.houses.page')} back="/admin/houses" backLabel={words('admin.houses.page')} />}
      testID="admin-house"
    >
      <HousePanel id={id} titled />
    </Screen>
  );
}

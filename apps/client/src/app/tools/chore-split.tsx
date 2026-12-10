import { sampleSplit } from '@app/core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SplitChores } from '@/components/chore-split/split-chores';
import { SplitPeople } from '@/components/chore-split/split-people';
import { SplitResult } from '@/components/chore-split/split-result';
import { SplitStart } from '@/components/chore-split/split-start';
import { Door, DoorSmallPrint, Sign, SignHeading } from '@/components/front-door/door';
import { PageTitle } from '@/components/page-title';
import { useWords } from '@/hooks/use-words';
import { CONTENT_MAX, SECTION_GAP } from '@/theme';

/**
 * jonz.app/tools/chore-split, open to anyone: a free fair chore split. It
 * opens on an example house, already split, so the page says what it does
 * before anything is typed. Change who lives here and the chores, and the
 * split below follows; "Start this house" carries the chores into a new
 * house. Nothing is saved anywhere until then.
 */
export default function ChoreSplit() {
  const words = useWords();
  const [list, setList] = useState(sampleSplit);
  return (
    <Door maxWidth={CONTENT_MAX} testID="chore-split-screen">
      <PageTitle page={words('door.split.title')} />
      <Sign>
        <SignHeading title={words('door.split.heading')} body={words('door.split.intro')} />
      </Sign>
      <View style={styles.sections}>
        <SplitPeople list={list} onChange={(people) => setList((was) => ({ ...was, people }))} />
        <SplitChores chores={list.chores} onChange={(chores) => setList((was) => ({ ...was, chores }))} />
        <SplitResult list={list} />
        <SplitStart chores={list.chores} from="split" />
      </View>
      <DoorSmallPrint />
    </Door>
  );
}

const styles = StyleSheet.create({
  // Sections sit SECTION_GAP apart, as on every page of them.
  sections: { gap: SECTION_GAP },
});

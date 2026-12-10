import { sampleAgreement } from '@app/core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SplitChores } from '@/components/chore-split/split-chores';
import { SplitPeople } from '@/components/chore-split/split-people';
import { SplitStart } from '@/components/chore-split/split-start';
import { Door, DoorSmallPrint, Sign, SignHeading } from '@/components/front-door/door';
import { RulesBills, RulesExtra, RulesGuests, RulesQuiet } from '@/components/rules-maker/rules-choices';
import { RulesWritten } from '@/components/rules-maker/rules-written';
import { PageTitle } from '@/components/page-title';
import { useWords } from '@/hooks/use-words';
import { CONTENT_MAX, SECTION_GAP } from '@/theme';

/**
 * jonz.app/tools/house-rules, open to anyone: a free house rules maker, the
 * agreement a group makes before signing a lease. It opens on the chore
 * split's example house with a choice made for everything, its rules already
 * written, so the page says what it does before anything is picked. Who
 * lives here and the chores are the chore split's own sections; guests,
 * bills, quiet hours and anything else follow; the rules below follow every
 * change, with Copy the rules. "Start this house" carries the chores into a
 * new house. Nothing is saved anywhere until then.
 */
export default function HouseRulesMaker() {
  const words = useWords();
  const [agreement, setAgreement] = useState(sampleAgreement);
  const set = (patch: Partial<typeof agreement>) => setAgreement((was) => ({ ...was, ...patch }));
  return (
    <Door maxWidth={CONTENT_MAX} testID="house-rules-screen">
      <PageTitle page={words('door.rules.title')} />
      <Sign>
        <SignHeading title={words('door.rules.heading')} body={words('door.rules.intro')} />
      </Sign>
      <View style={styles.sections}>
        <SplitPeople list={agreement} onChange={(people) => set({ people })} />
        <SplitChores chores={agreement.chores} onChange={(chores) => set({ chores })} />
        <RulesGuests guests={agreement.guests} onChange={(guests) => set({ guests })} />
        <RulesBills bills={agreement.bills} onChange={(bills) => set({ bills })} />
        <RulesQuiet quiet={agreement.quiet} onChange={(quiet) => set({ quiet })} />
        <RulesExtra extra={agreement.extra} onChange={(extra) => set({ extra })} />
        <RulesWritten agreement={agreement} />
        <SplitStart chores={agreement.chores} from="rules" />
      </View>
      <DoorSmallPrint />
    </Door>
  );
}

const styles = StyleSheet.create({
  // Sections sit SECTION_GAP apart, as on every page of them.
  sections: { gap: SECTION_GAP },
});

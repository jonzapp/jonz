import {
  BILL_PAYER,
  BILL_SPLIT,
  BILL_WITHIN,
  GUEST_NIGHTS,
  GUEST_TELL,
  guestNightsLabel,
  QUIET_TIMES,
  quietLabel,
  RULES_EXTRA_MAX,
  SUPPLIES,
  type HouseAgreement,
} from '@app/core';

import { Field } from '@/components/field';
import { GroupItem } from '@/components/group';
import { Section } from '@/components/section';
import { Select } from '@/components/select';
import { useWords } from '@/hooks/use-words';

type Guests = HouseAgreement['guests'];
type Bills = HouseAgreement['bills'];
type Quiet = HouseAgreement['quiet'];

/**
 * Guests, for the house rules maker: how many nights a week a guest can
 * stay, and when to tell everyone, which isn't asked when everyone must be
 * asked first anyway.
 */
export function RulesGuests({ guests, onChange }: { guests: Guests; onChange: (guests: Guests) => void }) {
  const words = useWords();
  const set = (patch: Partial<Guests>) => onChange({ ...guests, ...patch });
  return (
    <Section label={words('door.rules.guests')} testID="rules-guests">
      <GroupItem>
        <Select
          label={words('door.rules.guestNights')}
          options={GUEST_NIGHTS.map((n) => ({ value: n, label: guestNightsLabel(n, words) }))}
          value={guests.nights}
          onChange={(nights) => set({ nights })}
          testID="guest-nights"
        />
      </GroupItem>
      {guests.nights === 0 ? null : (
        <GroupItem>
          <Select
            label={words('door.rules.guestTell')}
            options={GUEST_TELL.map((tell) => ({ value: tell, label: words(`door.rules.guestTell.${tell}`) }))}
            value={guests.tell}
            onChange={(tell) => set({ tell })}
            testID="guest-tell"
          />
        </GroupItem>
      )}
    </Section>
  );
}

/**
 * Bills, for the house rules maker: how rent and bills are split, who pays
 * them, how soon, and the house's supplies. Each choice is said short, so
 * it isn't cut off on a small phone, with a line under it in the list
 * where it needs one.
 */
export function RulesBills({ bills, onChange }: { bills: Bills; onChange: (bills: Bills) => void }) {
  const words = useWords();
  const set = (patch: Partial<Bills>) => onChange({ ...bills, ...patch });
  return (
    <Section label={words('door.rules.bills')} testID="rules-bills">
      <GroupItem>
        <Select
          label={words('door.rules.billSplit')}
          options={BILL_SPLIT.map((split) => ({
            value: split,
            label: words(`door.rules.billSplit.${split}`),
            meta: split === 'room' ? words('door.rules.billSplitMeta.room') : undefined,
          }))}
          value={bills.split}
          onChange={(split) => set({ split })}
          testID="bill-split"
        />
      </GroupItem>
      <GroupItem>
        <Select
          label={words('door.rules.billPayer')}
          options={BILL_PAYER.map((payer) => ({ value: payer, label: words(`door.rules.billPayer.${payer}`), meta: words(`door.rules.billPayerMeta.${payer}`) }))}
          value={bills.payer}
          onChange={(payer) => set({ payer })}
          testID="bill-payer"
        />
      </GroupItem>
      <GroupItem>
        <Select
          label={words('door.rules.billWithin')}
          options={BILL_WITHIN.map((within) => ({ value: within, label: words(`door.rules.billWithin.${within}`) }))}
          value={bills.within}
          onChange={(within) => set({ within })}
          testID="bill-within"
        />
      </GroupItem>
      <GroupItem>
        <Select
          label={words('door.rules.supplies')}
          hint={words('door.rules.suppliesHint')}
          options={SUPPLIES.map((supplies) => ({
            value: supplies,
            label: words(`door.rules.supplies.${supplies}`),
            meta: supplies === 'kitty' ? words('door.rules.suppliesMeta.kitty') : undefined,
          }))}
          value={bills.supplies}
          onChange={(supplies) => set({ supplies })}
          testID="supplies"
        />
      </GroupItem>
    </Section>
  );
}

/** Quiet hours, for the house rules maker: Sunday to Thursday nights, and Friday and Saturday nights, each its own. */
export function RulesQuiet({ quiet, onChange }: { quiet: Quiet; onChange: (quiet: Quiet) => void }) {
  const words = useWords();
  const options = QUIET_TIMES.map((q) => ({ value: q, label: quietLabel(q, words) }));
  return (
    <Section label={words('door.rules.quiet')} testID="rules-quiet">
      <GroupItem>
        <Select label={words('door.rules.quietWeek')} options={options} value={quiet.week} onChange={(week) => onChange({ ...quiet, week })} testID="quiet-week" />
      </GroupItem>
      <GroupItem>
        <Select
          label={words('door.rules.quietWeekend')}
          options={options}
          value={quiet.weekend}
          onChange={(weekend) => onChange({ ...quiet, weekend })}
          testID="quiet-weekend"
        />
      </GroupItem>
    </Section>
  );
}

/** Anything else the house agrees, in its own words: one rule a line. */
export function RulesExtra({ extra, onChange }: { extra: string; onChange: (extra: string) => void }) {
  const words = useWords();
  return (
    <Section label={words('door.rules.extra')} testID="rules-extra">
      <GroupItem>
        <Field
          label={words('door.rules.extraLabel')}
          placeholder={words('door.rules.extraPlaceholder')}
          hint={words('door.rules.extraHint')}
          value={extra}
          onChangeText={onChange}
          maxLength={RULES_EXTRA_MAX}
          multiline
          testID="rules-extra-field"
        />
      </GroupItem>
    </Section>
  );
}

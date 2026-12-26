import { CREW_CHOICES, crewLine, CURRENCY_SYMBOL, kindOf, kindsInOrder, moneyInput, parseMinAge, parseMoney, pointsLabel, type GroupDef, type HouseRules, type JohnDef, type KindDef, type Words } from '@app/core';
import { Trash2Icon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { archiveJohn, saveJohn } from '@/api/settings';
import { Alert } from '@/components/alert';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Field } from '@/components/field';
import { Group, GroupItem } from '@/components/group';
import { Select } from '@/components/select';
import { Slider } from '@/components/slider';
import { TimingSentence, type TimingWord } from '@/components/house/john-timing';
import { TimingPicker } from '@/components/house/john-timing-picker';
import { ChoiceRow } from '@/components/setup/choice-row';
import { Meta } from '@/components/text';
import { useMove } from '@/hooks/use-move';
import { useWords } from '@/hooks/use-words';
import { INSET, LABEL_GAP, SECTION_GAP, SPACE, WIDE } from '@/theme';

/** A John being added (no id yet) or edited. */
export type Draft = Omit<JohnDef, 'id'> & { id?: string };

type SetDraft = (patch: Partial<Draft>) => void;

/** The most effort a John can be, and the points the slider marks. */
const EFFORT_MOST = 20;
const EFFORT_MARKS = [1, 5, 20];
const effort = (words: Words) => Array.from({ length: EFFORT_MOST }, (_, i) => ({ value: i + 1, label: pointsLabel(i + 1, words) }));

/**
 * One John's details: its name; what it is and who shares it, with a line on
 * what sharing means; then when, as a sentence under a switch between on a
 * schedule and on call ("Every 3 months from November on the first Saturday
 * by 21:00"), each of whose words opens its choices in place of the form;
 * then how much effort, how many do it (a John on a set day: one, 2 to 6, or
 * everyone home, with what that adds up to under it), whether it keeps its
 * day (always dealt on it, whatever the budget), and whether the tick needs a
 * photo. Save is the sheet's one amber button.
 */
export function JohnForm({
  houseId,
  rules,
  initial,
  kinds,
  groups,
  pace = null,
  family = false,
  onDone,
}: {
  houseId: string;
  rules: HouseRules;
  initial: Draft;
  /** The house's own kinds of John, to pick from. */
  kinds: KindDef[];
  groups: GroupDef[];
  /** How often it really comes round, in weeks, when the deal is slower than it's set to. */
  pace?: number | null;
  family?: boolean;
  onDone: () => void;
}) {
  const words = useWords();
  const move = useMove(houseId);
  // Which of the two buttons is waiting: they share one move.
  const [doing, setDoing] = useState<'save' | 'remove'>('save');
  const [v, setV] = useState(initial);
  const kid = useKidFields(initial);
  const [picking, setPicking] = useState<TimingWord | null>(null);
  const set: SetDraft = (patch) => setV((old) => ({ ...old, ...patch }));

  async function save() {
    setDoing('save');
    const typed = family ? kid.read() : {};
    if (typed && (await move.run(() => saveJohn(houseId, rules, { ...v, ...typed }, new Date())))) onDone();
  }

  async function remove() {
    setDoing('remove');
    if (v.id && (await move.run(() => archiveJohn(houseId, v.id!, new Date())))) onDone();
  }

  // A word of the timing sentence, pressed: its choices in place of the form until Done.
  if (picking) {
    return (
      <View style={styles.form} testID="john-form">
        <TimingPicker word={picking} value={v} rules={rules} now={new Date()} onChange={set} onDone={() => setPicking(null)} />
      </View>
    );
  }

  return (
    <View style={styles.form} testID="john-form">
      <Group>
        <GroupItem>
          <Field
            label={words('house.johns.name')}
            placeholder={words('house.johns.namePlaceholder')}
            value={v.name}
            onChangeText={(name) => set({ name })}
            maxLength={60}
            testID="john-name"
          />
        </GroupItem>
      </Group>
      <WhatAndWho value={v} kinds={kinds} groups={groups} onChange={set} />
      <TimingSentence value={v} rules={rules} now={new Date()} onChange={set} onPick={setPicking} />
      <HowItsDone value={v} pace={sameTiming(v, initial) ? pace : null} onChange={set}>
        {family ? <KidFields kid={kid} rules={rules} /> : null}
      </HowItsDone>
      <View style={styles.actions}>
        {move.problem ? <Alert message={move.problem} /> : null}
        <ButtonRow stacked>
          <Button
            label={v.id ? words('house.johns.save') : words('house.johns.create')}
            busyLabel={words('house.johns.saving')}
            busy={move.pending && doing === 'save'}
            disabled={!v.name.trim()}
            onPress={() => void save()}
            testID="save-john"
          />
          {v.id ? (
            <Button variant="hazard" icon={Trash2Icon} label={words('house.johns.remove')} busy={move.pending && doing === 'remove'} busyLabel={words('common.busy.removing')} onPress={() => void remove()} />
          ) : null}
        </ButtonRow>
      </View>
    </View>
  );
}

/** Whether a John still comes round as often as it did when it was opened: then what the deal makes of that still holds. */
const sameTiming = (a: Draft, b: Draft) => a.when === b.when && a.everyWeeks === b.everyWeeks && a.everyMonths === b.everyMonths;

/** What kind of John it is (one of the house's own, or No kind) and who shares it, with a line on what sharing means. */
function WhatAndWho({ value: v, kinds, groups, onChange: set }: { value: Draft; kinds: KindDef[]; groups: GroupDef[]; onChange: SetDraft }) {
  const words = useWords();
  const ordered = kindsInOrder(kinds);
  const kind = kindOf(v, kinds);
  // No kind is always the last choice: a John can sit in none of them on
  // purpose. A kind changes nothing in the deal.
  const options = [...ordered.map((k) => ({ value: k.id, label: k.name })), { value: '', label: words('house.kinds.none') }];
  const pickKind = (id: string) => set({ kindId: ordered.some((k) => k.id === id) ? id : null });
  const sharers = [{ value: '', label: words('house.johns.everyone') }, ...groups.map((g) => ({ value: g.id, label: g.name }))];
  // What "Shared by" means, under it: how to share with fewer when there's no
  // group yet, and what a group's John does once one is picked.
  const sharing = groups.length === 0 ? words('house.johns.noGroups') : v.groupId ? words('house.johns.groupOnly') : null;
  return (
    <View style={styles.noted}>
      <Group>
        <GroupItem>
          <Select label={words('house.johns.kind')} options={options} value={kind?.id ?? ''} onChange={pickKind} testID="john-kind" />
        </GroupItem>
        <GroupItem>
          <Select label={words('house.johns.sharedBy')} options={sharers} value={v.groupId ?? ''} onChange={(id) => set({ groupId: id || null })} />
        </GroupItem>
      </Group>
      {sharing ? (
        <Meta style={styles.note} testID="sharing-note">
          {sharing}
        </Meta>
      ) : null}
    </View>
  );
}

/**
 * How much effort a John is, 1 to 20 points: a Slider on a laptop, marked
 * where the John list's hint puts the bins (1), a deep clean (5) and a whole
 * day (20); a Select on a phone, where dragging a thin knob is fiddly.
 */
function Effort({ points, onChange }: { points: number; onChange: (points: number) => void }) {
  const words = useWords();
  const wide = useWindowDimensions().width >= WIDE;
  return wide ? (
    <Slider
      label={words('house.johns.effort')}
      value={points}
      min={1}
      max={EFFORT_MOST}
      marks={EFFORT_MARKS}
      shown={pointsLabel(points, words)}
      onChange={onChange}
      testID="john-effort"
    />
  ) : (
    <Select label={words('house.johns.effort')} options={effort(words)} value={points} onChange={onChange} testID="john-effort" />
  );
}

/**
 * How much effort it is, how many do it, whether it keeps its day and
 * whether the tick needs a photo. `children` are a family's fields, after
 * the effort. Under them, `pace`: how often it really comes round, when the
 * deal is slower than its schedule and it doesn't keep its day.
 */
function HowItsDone({ value: v, pace, onChange: set, children }: { value: Draft; pace: number | null; onChange: SetDraft; children?: ReactNode }) {
  const words = useWords();
  // Done together: what its points add up to, and who shares them.
  const line = v.when === 'day' ? crewLine(v.crewCount, v.points, words) : null;
  const together = line ? `${line}. ${words('john.crew.hint')}` : null;
  return (
    <View style={styles.noted}>
      <Group>
        <GroupItem>
          <Effort points={v.points} onChange={(points) => set({ points })} />
        </GroupItem>
        {children}
        {/* On call stays one person: whoever is on call. */}
        {v.when === 'day' ? (
          <GroupItem>
            <Select label={words('john.crew.doneBy')} options={CREW_CHOICES.map((n) => ({ value: n, label: words('john.crew.choice', { crew: n }) }))} value={v.crewCount} onChange={(crewCount) => set({ crewCount })} testID="john-crew" />
          </GroupItem>
        ) : null}
        {/* On call has no day to keep. */}
        {v.when === 'day' ? (
          <ChoiceRow
            role="checkbox"
            label={words('week.steady.keepDay')}
            meta={words('week.steady.keepDayMeta')}
            metaLines={2}
            checked={v.keepsDay}
            onPress={() => set({ keepsDay: !v.keepsDay })}
            testID="john-keep-day"
          />
        ) : null}
        <ChoiceRow
          role="checkbox"
          label={words('house.johns.photo')}
          meta={words('house.setup.photoMeta')}
          checked={v.needsPhoto}
          onPress={() => set({ needsPhoto: !v.needsPhoto })}
          testID="john-photo"
        />
      </Group>
      {together ? (
        <Meta style={styles.note} testID="crew-note">
          {together}
        </Meta>
      ) : null}
      {pace && !v.keepsDay ? (
        <Meta style={styles.note} testID="pace-note">
          {words('house.johns.paceNote', { weeks: pace })}
        </Meta>
      ) : null}
    </View>
  );
}

/**
 * A family's two extra answers, as typed: what the John earns a kid, and the
 * youngest a kid can be to be dealt it (empty for anyone). `read` gives them
 * as saved, or null (saying which is wrong) when one can't be read.
 */
function useKidFields(initial: Draft) {
  const words = useWords();
  const [pay, setPay] = useState(() => moneyInput(initial.payMinor ?? 0));
  const [payProblem, setPayProblem] = useState<string | null>(null);
  const [age, setAge] = useState(() => (initial.minAge == null ? '' : String(initial.minAge)));
  const [ageProblem, setAgeProblem] = useState<string | null>(null);

  function read(): { payMinor: number; minAge: number | null } | null {
    const payMinor = parseMoney(pay);
    if (payMinor === null || payMinor < 0) {
      setPayProblem(words('house.rules.badAmount'));
      return null;
    }
    const minAge = parseMinAge(age);
    if (minAge === undefined) {
      setAgeProblem(words('people.kids.problems.minAge'));
      return null;
    }
    return { payMinor, minAge };
  }

  return {
    pay,
    payProblem,
    age,
    ageProblem,
    typePay: (text: string) => {
      setPay(text);
      setPayProblem(null);
    },
    typeAge: (text: string) => {
      setAge(text);
      setAgeProblem(null);
    },
    read,
  };
}

function KidFields({ kid, rules }: { kid: ReturnType<typeof useKidFields>; rules: HouseRules }) {
  const words = useWords();
  return (
    <>
      <GroupItem>
        <Field
          label={`${words('house.pocket.johnField')} (${CURRENCY_SYMBOL[rules.currency]})`}
          value={kid.pay}
          onChangeText={kid.typePay}
          keyboardType="decimal-pad"
          hint={words('house.pocket.johnFieldMeta')}
          problem={kid.payProblem ?? undefined}
          testID="john-pay"
        />
      </GroupItem>
      <GroupItem>
        <Field
          label={words('people.kids.minAgeField')}
          value={kid.age}
          onChangeText={kid.typeAge}
          keyboardType="number-pad"
          maxLength={2}
          hint={words('people.kids.minAgeMeta')}
          problem={kid.ageProblem ?? undefined}
          testID="john-min-age"
        />
      </GroupItem>
    </>
  );
}

const styles = StyleSheet.create({
  // A line under a group, on the leading edge.
  note: { paddingHorizontal: INSET },
  noted: { gap: LABEL_GAP },
  form: { gap: SECTION_GAP },
  actions: { paddingHorizontal: INSET, gap: SPACE.sm },
});

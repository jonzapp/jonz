import {
  type Currency,
  CURRENCY_CHOICES,
  dayChoices,
  DOOR,
  FAMILY_OPEN,
  foundChoices,
  type FoundAnswer,
  houseDefaults,
  type HouseKind,
  type IsoDow,
  kindParam,
  newHouseWords,
  startMoney,
  zonePlace,
} from '@app/core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { keepSplit } from '@/api/draft';
import { visitSource } from '@/api/first-touch';
import { createHouse } from '@/api/house';
import { startHouseFrom } from '@/api/moving';
import { Alert } from '@/components/alert';
import { Button } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { Field, FieldLabel } from '@/components/field';
import { DefaultsLine } from '@/components/front-door/defaults-line';
import { Door, DoorFoot, Sign, SignHeading } from '@/components/front-door/door';
import { KindChoice } from '@/components/front-door/kind-choice';
import { PageTitle } from '@/components/page-title';
import { Select } from '@/components/select';
import { Body, Meta } from '@/components/text';
import { TextButton } from '@/components/text-button';
import { useMembership } from '@/hooks/use-membership';
import { useMovingOn } from '@/hooks/use-moving-on';
import { rememberedKind } from '@/door-kind';
import { carriedSplit, dropSplit } from '@/split-carry';
import { deviceCurrency, deviceTimeZone } from '@/locale';
import { SPACE } from '@/theme';
import { useWords } from '@/hooks/use-words';

/**
 * Starting a house: its name, then, for housemates, "Play for money?" as a
 * plain yes or no, the stake and fines said in the house's own currency.
 * The rest starts from this phone (its time zone, and the currency of the
 * zone's country) and Monday, said in one line under the name with "Change"
 * to open the currency and the first day of the week. Create with no name
 * says so, rather than sitting pale. Once the house exists, the root
 * layout's guard moves on to Today.
 *
 * Above the name, "Who lives here?": housemates or a family, picked already
 * from the front door's switch (`?kind=`, or what this device remembers).
 * Until families open (FAMILY_OPEN) the question shows only to a link that
 * asks for a family.
 *
 * From the Moving on screen (`?from=` the house you left) it's your new
 * place, and the old house's John list comes with it. From the chore
 * split's "Start this house", its chores come with it as the house's
 * Johns, said under the heading with "Leave them out".
 *
 * Last, "How did you find Jonz?", optional, and not asked of a move, which
 * came from Jonz. The answer and where this visit came from go with the new
 * house (docs/specs/house-sources.md).
 */
export default function NewHouse() {
  const words = useWords();
  const { refresh } = useMembership();
  const { from, kind: asked } = useLocalSearchParams<{ from?: string; kind?: string }>();
  const moving = useMovingOn().data ?? null;
  const copying = moving && moving.fromHouse === from && moving.johns > 0 ? moving : null;
  const [kind, setKind] = useState<HouseKind>(
    () => kindParam(asked) ?? (FAMILY_OPEN ? rememberedKind() : null) ?? 'housemates',
  );
  // A move keeps the old house's kind, so there's nothing to ask.
  const asking = !copying && (FAMILY_OPEN || kindParam(asked) === 'family');
  const sign = newHouseWords(kind, words);
  const [timezone] = useState(deviceTimeZone);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<Currency>(deviceCurrency);
  const [money, setMoney] = useState(true);
  // A family never plays for money. A move starts as it always has, on the
  // usual stake, its kind the old house's; Rules changes either.
  const askMoney = kind === 'housemates' && !copying;
  const [weekStarts, setWeekStarts] = useState<IsoDow>(1);
  const [found, setFound] = useState<FoundAnswer | ''>('');
  const [split, setSplit] = useState(() => carriedSplit(new Date()));
  // A move brings the old house's list, so the split's chores wait.
  const bringing = copying ? null : split;
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit() {
    if (!name.trim()) {
      setProblem(words('door.newHouse.nameFirst'));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const input = { name, timezone, currency, weekStarts };
      const source = visitSource();
      const told = { ...(source ? { source } : {}), ...(found && found !== 'none' ? { foundBy: found } : {}) };
      const houseId = await (copying ? startHouseFrom(copying.fromHouse, input) : createHouse({ ...input, kind, ...(askMoney ? { money } : {}), ...told }));
      try {
        if (bringing) {
          await keepSplit({ houseId, timezone, currency, weekStarts, now: new Date() }, bringing, words);
          dropSplit();
        }
      } finally {
        // The house is there either way: into it, where the John list takes anything that didn't come.
        await refresh();
      }
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  }

  return (
    <Door testID="new-house-screen">
      <PageTitle page={sign.title} />
      <Sign>
        {copying ? (
          <SignHeading title={words('house.moving.newHeading')} body={words('house.moving.newIntro', { house: copying.houseName, johns: copying.johns })} />
        ) : (
          <SignHeading title={sign.heading} body={sign.intro} />
        )}
        {bringing ? (
          <View style={styles.bringing} testID="house-from-split">
            <Body>{words('door.newHouse.fromSplit', { n: bringing.length })}</Body>
            <TextButton
              label={words('door.newHouse.leaveSplit')}
              onPress={() => {
                dropSplit();
                setSplit(null);
              }}
              align="start"
              testID="leave-split"
            />
          </View>
        ) : null}
        {asking ? (
          <View style={styles.pick}>
            <FieldLabel>{words('house.family.whoLivesHere')}</FieldLabel>
            <KindChoice value={kind} onChange={setKind} />
          </View>
        ) : null}
        <View style={styles.name}>
          <Field
            label={words('door.welcome.name')}
            placeholder={words('door.newHouse.namePlaceholder')}
            value={name}
            onChangeText={setName}
            onSubmitEditing={() => {
              if (!busy) void submit();
            }}
            maxLength={60}
            autoFocus
            returnKeyType="done"
            testID="house-name"
          />
          <DefaultsLine
            parts={houseDefaults({ currency, weekStarts, timezone, kind, words })}
            open={changing}
            onToggle={() => setChanging((was) => !was)}
          />
        </View>
        {askMoney ? (
          <View style={styles.pick}>
            <FieldLabel>{words('door.newHouse.moneyLabel')}</FieldLabel>
            <ChoiceCards
              options={startMoney(currency, words).map((option) => ({ ...option, testID: option.value ? 'house-money-yes' : 'house-money-no' }))}
              value={money}
              onChange={setMoney}
              label={words('door.newHouse.moneyLabel')}
              testID="house-money"
            />
          </View>
        ) : null}
        {changing ? (
          <View style={styles.rest} testID="house-defaults-fields">
            <Select label={words('door.newHouse.currency')} options={CURRENCY_CHOICES} value={currency} onChange={setCurrency} testID="house-currency" />
            <Select
              label={words('door.newHouse.weekStarts')}
              options={dayChoices(words).map((day) => ({ value: day.value, label: day.spoken }))}
              value={weekStarts}
              onChange={setWeekStarts}
              testID="house-week-starts"
            />
            <Meta>{words('door.welcome.zoneNote', { zone: zonePlace(timezone, words) })}</Meta>
          </View>
        ) : null}
        {copying ? null : (
          <Select<FoundAnswer | ''>
            label={words('door.newHouse.foundLabel')}
            hint={words('door.newHouse.foundHint')}
            placeholder={words('door.newHouse.foundPick')}
            options={foundChoices(words)}
            value={found}
            onChange={setFound}
            testID="house-found"
          />
        )}
        {problem ? <Alert message={problem} /> : null}
        <Button
          label={sign.submit}
          busyLabel={words('door.newHouse.busy')}
          onPress={() => void submit()}
          busy={busy}
          testID="create-house"
        />
      </Sign>
      <DoorFoot>
        <TextButton href={DOOR.invite} label={words('door.welcome.invite')} chevron align="start" />
      </DoorFoot>
    </Door>
  );
}

const styles = StyleSheet.create({
  // The defaults read as the field's hint, right under it.
  name: { gap: SPACE.xs },
  rest: { gap: SPACE.xl },
  // Labelled as a field is.
  pick: { gap: SPACE.sm },
  // The chores coming with it, and the way to leave them out right under them.
  bringing: { gap: SPACE.xs },
});

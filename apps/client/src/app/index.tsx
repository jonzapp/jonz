import { DOOR, DOOR_POINTS, FAMILY_OPEN, frontDoorWords, type Words, HOUSE_KINDS, type HouseKind, SIGN_IN, signInPath } from '@app/core';
import { useEffect, useState } from 'react';
import { CoinsIcon, ListTodoIcon, ShuffleIcon, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { Button } from '@/components/button';
import { Door, DoorSmallPrint, Sign } from '@/components/front-door/door';
import { PageTitle } from '@/components/page-title';
import { Body, Heading } from '@/components/text';
import { TextButton } from '@/components/text-button';
import { ButtonRow } from '@/components/button-row';
import { Segmented } from '@/components/segmented';
import { rememberedKind, rememberKind } from '@/door-kind';
import { openSiteDoor, siteDoorElsewhere } from '@/api/site-door';
import { StartSign } from '@/components/start-sign';
import { CONTENT_MAX, LEADING, ROW_GAP, SPACE, useTheme } from '@/theme';
import { useWords } from '@/hooks/use-words';

type Point = (typeof DOOR_POINTS)[number];

const ICON: Record<Point, LucideIcon> = {
  list: ListTodoIcon,
  share: ShuffleIcon,
  stake: CoinsIcon,
};

/** From this width the two ways in sit side by side. */
const SIDE_BY_SIDE = 560;

const kindChoices = (words: Words) => HOUSE_KINDS.map((kind) => ({ value: kind, label: words(`house.family.forKind.${kind}` as const) }));

/**
 * The front door, signed out: the wordmark, the taped sign with the big caps
 * headline, three plain sentences, and the two ways in. Each way in goes
 * through sign-in carrying where it leads (`next`), so starting a house lands
 * on naming it, and an invite on pasting it.
 *
 * Once families are open (FAMILY_OPEN), a Housemates / Family switch sits
 * above the headline: it changes the words and which kind of house Start
 * makes, and this device remembers it for next time.
 *
 * On the web the front door is the site's (docs/specs/site.md): reached from
 * inside the app, this loads the address afresh so the site serves it.
 */
export default function FrontDoor() {
  const [elsewhere] = useState(siteDoorElsewhere);
  useEffect(() => {
    if (elsewhere) openSiteDoor();
  }, [elsewhere]);
  if (elsewhere) return <StartSign />;
  return <AppFrontDoor />;
}

/** The app's own front door: the phone apps', and a laptop's own build. */
function AppFrontDoor() {
  const words = useWords();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const sideBySide = width >= SIDE_BY_SIDE;
  const [kind, setKind] = useState<HouseKind>(() => (FAMILY_OPEN ? (rememberedKind() ?? 'housemates') : 'housemates'));
  const sign = frontDoorWords(kind, words);
  const start = kind === 'family' ? DOOR.startFamily : DOOR.start;

  return (
    <Door
      home
      maxWidth={CONTENT_MAX}
      right={<TextButton href={SIGN_IN} label={words('door.front.signIn')} align="end" testID="sign-in" />}
      testID="front-door"
    >
      <PageTitle />
      <Sign>
        {FAMILY_OPEN ? (
          <Segmented
            equal
            label={words('house.family.switchLabel')}
            options={kindChoices(words)}
            value={kind}
            onChange={(next) => {
              setKind(next);
              rememberKind(next);
            }}
            testID="door-kind"
          />
        ) : null}
        <Heading>{sign.headline}</Heading>
        <View style={styles.points}>
          {sign.points.map(({ key, body }) => {
            const Icon = ICON[key];
            return (
              <View key={key} style={styles.point}>
                <View style={styles.icon}>
                  <Icon size={24} color={colors.foreground} aria-hidden />
                </View>
                <Body style={styles.words}>{body}</Body>
              </View>
            );
          })}
        </View>
        <ButtonRow stacked={!sideBySide}>
          <Button href={signInPath(start)} label={sign.start} testID="start" />
          <Button href={signInPath(DOOR.invite)} label={words('door.welcome.invite')} variant="outline" testID="invite" />
        </ButtonRow>
      </Sign>
      <DoorSmallPrint />
    </Door>
  );
}

const styles = StyleSheet.create({
  points: { gap: SPACE.lg },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: ROW_GAP },
  // The icon sits on the first line's middle, in the row's leading slot.
  icon: { width: LEADING, alignItems: 'center' },
  words: { flex: 1 },
});

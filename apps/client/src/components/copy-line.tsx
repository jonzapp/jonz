import * as Clipboard from 'expo-clipboard';
import { CheckIcon, CopyIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FieldLabel } from '@/components/field';
import { InputBox, InputButton } from '@/components/input-group';
import { Body } from '@/components/text';
import { useToastIfAny } from '@/components/toast';
import { useWords } from '@/hooks/use-words';
import { FONT, SPACE, useTheme } from '@/theme';

/** How long Copy says Copied after a tap. */
const DONE_MS = 2000;

/**
 * Words to copy exactly, like an address to paste into another app: set in
 * bold in a box edged as a text box is (an InputBox), with Copy at its end
 * that says Copied for a moment (and shows the house's toast, where there is
 * one). `spoken` is what a screen reader hears for the button, when "Copy"
 * and the whole value would be too long to hear. `shown` is what the box
 * says when that isn't quite what it copies, like £19 for an amount box
 * that wants 19. With a `label`, it sits above the box as a Field's does,
 * to say which of several things this one is. `fit` keeps it on one line,
 * for an address someone may copy by hand (Help's connector address): Copy
 * is its icon alone, and the words shrink on a phone too narrow for them,
 * never breaking mid-word.
 */
export function CopyLine({
  value,
  shown,
  label,
  spoken,
  fit = false,
  testID,
}: {
  value: string;
  shown?: string;
  label?: string;
  spoken?: string;
  fit?: boolean;
  testID?: string;
}) {
  const words = useWords();
  const toast = useToastIfAny();
  const [done, setDone] = useState(false);
  // For `fit`: the room beside Copy, and the words' own width on one line.
  const [room, setRoom] = useState(0);
  const [natural, setNatural] = useState(0);
  const { type } = useTheme();
  const size = type.body.fontSize ?? 16;
  const shrunk = fit && room > 0 && natural > room ? Math.max(FIT_SMALLEST, Math.floor((size * room) / natural)) : null;
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), DONE_MS);
    return () => clearTimeout(timer);
  }, [done]);
  const copy = async () => {
    await Clipboard.setStringAsync(value);
    setDone(true);
    toast?.show(words('house.page.copied', { plain: value }));
  };
  const box = (
    <InputBox
      testID={testID}
      end={
        <InputButton
          icon={done ? CheckIcon : CopyIcon}
          label={fit ? undefined : words(done ? 'common.copy.done' : 'common.copy.label')}
          // Copy as its icon alone says Copied aloud, as its check can't.
          spoken={fit && done ? words('common.copy.done') : (spoken ?? words('common.copy.spoken', { plain: value }))}
          onPress={() => void copy()}
          testID={testID ? `${testID}-copy` : undefined}
        />
      }
    >
      {fit ? (
        <View style={styles.room} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
          <Body
            numberOfLines={1}
            style={[styles.words, shrunk !== null && { fontSize: shrunk, lineHeight: Math.round(shrunk * 1.5) }]}
            testID={testID ? `${testID}-value` : undefined}
          >
            {shown ?? value}
          </Body>
          {/* The words at their own size on one line, unseen, to measure. */}
          <Text
            aria-hidden
            numberOfLines={1}
            style={[type.body, styles.words, styles.measure]}
            onLayout={(event) => setNatural(event.nativeEvent.layout.width)}
          >
            {shown ?? value}
          </Text>
        </View>
      ) : (
        <Body style={styles.words} testID={testID ? `${testID}-value` : undefined}>
          {shown ?? value}
        </Body>
      )}
    </InputBox>
  );
  if (!label) return box;
  return (
    <View style={styles.labelled}>
      <FieldLabel>{label}</FieldLabel>
      {box}
    </View>
  );
}

/** The smallest a `fit` line's words shrink to: just under a phone's caption size, so the connector address fits at 320. */
const FIT_SMALLEST = 11;

const styles = StyleSheet.create({
  // The same gap as a Field's label and box.
  labelled: { gap: SPACE.sm },
  words: { flex: 1, minWidth: 0, fontFamily: FONT.bold, paddingVertical: SPACE.sm },
  room: { flex: 1, minWidth: 0, overflow: 'hidden' },
  // Out of the flow and unbounded, so it lays out at its own width.
  measure: { position: 'absolute', left: 0, top: 0, flex: 0, opacity: 0, alignSelf: 'flex-start' },
});

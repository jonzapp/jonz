import * as Clipboard from 'expo-clipboard';
import { CheckIcon, CopyIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FieldLabel } from '@/components/field';
import { InputBox, InputButton } from '@/components/input-group';
import { Body } from '@/components/text';
import { useToastIfAny } from '@/components/toast';
import { useWords } from '@/hooks/use-words';
import { FONT, SPACE } from '@/theme';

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
 * to say which of several things this one is.
 */
export function CopyLine({
  value,
  shown,
  label,
  spoken,
  testID,
}: {
  value: string;
  shown?: string;
  label?: string;
  spoken?: string;
  testID?: string;
}) {
  const words = useWords();
  const toast = useToastIfAny();
  const [done, setDone] = useState(false);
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
          label={words(done ? 'common.copy.done' : 'common.copy.label')}
          spoken={spoken ?? words('common.copy.spoken', { plain: value })}
          onPress={() => void copy()}
          testID={testID ? `${testID}-copy` : undefined}
        />
      }
    >
      <Body style={styles.words} testID={testID ? `${testID}-value` : undefined}>
        {shown ?? value}
      </Body>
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

const styles = StyleSheet.create({
  // The same gap as a Field's label and box.
  labelled: { gap: SPACE.sm },
  words: { flex: 1, minWidth: 0, fontFamily: FONT.bold, paddingVertical: SPACE.sm },
});

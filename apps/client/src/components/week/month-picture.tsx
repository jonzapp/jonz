// DRAFT for the end-of-month picture options (not for merging as is).
import { DownloadIcon, Share2Icon } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Card } from '@/components/card';
import { Sheet } from '@/components/sheet';
import { Body, SectionLabel } from '@/components/text';
import { HAIR, INSET, RADIUS, SPACE, useTheme } from '@/theme';

const PICTURE = '/month-draft.png';

/** The month's picture in a sheet: Share picture, and on a laptop Save picture. */
export function MonthPictureSheet({ visible, onClose, month }: { visible: boolean; onClose: () => void; month: string }) {
  const { colors } = useTheme();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={`How ${month} went`}
      description="A picture of the house's month for your group chat. Money stays out of it."
      testID="month-picture-sheet"
    >
      <View style={[styles.frame, { borderColor: colors.border }]}>
        <Image source={{ uri: PICTURE }} style={styles.picture} resizeMode="contain" accessibilityLabel={`How ${month} went, a bar a week for each housemate`} />
      </View>
      <View style={styles.buttons}>
        <ButtonRow stacked>
          <Button icon={Share2Icon} label="Share picture" onPress={() => undefined} testID="month-picture-share" />
          {Platform.OS === 'web' ? <Button variant="outline" icon={DownloadIcon} label="Save picture" onPress={() => undefined} /> : null}
        </ButtonRow>
      </View>
    </Sheet>
  );
}

/** Under a past month's grid on the Track record. */
export function MonthPictureButton({ month }: { month: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.under} testID="month-picture-under">
      <ButtonRow atEdge>
        <Button variant="outline" icon={Share2Icon} label={`Share ${month}`} onPress={() => setOpen(true)} testID="month-picture-open" />
      </ButtonRow>
      <MonthPictureSheet visible={open} onClose={() => setOpen(false)} month={month} />
    </View>
  );
}

/** Today, in the month's first week: as the Someone moving in? card. */
export function MonthPictureAsk({ month, houseName }: { month: string; houseName: string }) {
  const [open, setOpen] = useState(false);
  const heading = `How ${month} went`;
  const body = `${houseName}'s ${month} in a picture, for your group chat. Money stays out of it.`;
  return (
    <>
      <Card testID="month-picture-ask">
        <SectionLabel style={styles.label}>{heading}</SectionLabel>
        <Body style={styles.body}>{body}</Body>
        <View style={styles.action}>
          <ButtonRow atEdge>
            <Button label={`Share ${month}`} icon={Share2Icon} variant="outline" onPress={() => setOpen(true)} testID="month-picture-ask-open" />
          </ButtonRow>
        </View>
      </Card>
      <MonthPictureSheet visible={open} onClose={() => setOpen(false)} month={month} />
    </>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: HAIR, borderRadius: RADIUS, overflow: 'hidden', alignSelf: 'center', width: '100%', maxWidth: 340 },
  picture: { width: '100%', aspectRatio: 1080 / 1350 },
  buttons: { marginTop: SPACE.sm },
  under: { paddingHorizontal: INSET },
  label: { paddingTop: HAIR },
  body: { marginTop: SPACE.sm },
  action: { marginTop: SPACE.lg },
});

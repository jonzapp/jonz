import { monthNameOf, type Words } from '@app/core';
import { useQuery } from '@tanstack/react-query';
import { DownloadIcon, Share2Icon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';

import { loadMonthPicture, type MonthPictureFile } from '@/api/month-picture';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Card } from '@/components/card';
import { OutlineBar, OutlineButton } from '@/components/outline';
import { Sheet } from '@/components/sheet';
import { Body, SectionLabel } from '@/components/text';
import { Waiting } from '@/components/waiting';
import { canSharePicture, pictureFile, savePicture, sharePicture } from '@/components/week/share-picture';
import { monthPictureKey } from '@/hooks/keys';
import { useWords } from '@/hooks/use-words';
import { HAIR, INSET, RADIUS, SPACE, useTheme } from '@/theme';

/**
 * The house's month as a picture for its group chat (docs/specs/month-picture.md,
 * Glyn's pick on 13 Dec 2026: "Who did what"): Who did what as the monthly
 * report draws it, drawn by the API, with no money. Offered on Today in
 * the month's first week (`MonthPictureAsk`) and under a past month on the
 * Track record (`MonthPictureButton`); both open `MonthPictureSheet`.
 */

/** The picture's width over its height before it has come: the 4:5 a group chat shows whole. */
const FIRST_SHAPE = 1080 / 1350;

/** "November", for `yyyy-MM`, in your language. */
const monthName = (month: string, words: Words) => monthNameOf(Number(month.slice(5)) - 1, words);

/** The month's picture in a sheet: it reads when opened, then Share picture and, on the web, Save picture. */
function MonthPictureSheet({ visible, onClose, houseId, month }: { visible: boolean; onClose: () => void; houseId: string; month: string }) {
  const words = useWords();
  const read = useQuery({ queryKey: monthPictureKey(houseId, month), queryFn: () => loadMonthPicture(houseId, month), enabled: visible });
  const title = words('email.month.headline', { month: monthName(month, words) });
  return (
    <Sheet visible={visible} onClose={onClose} title={title} description={words('week.picture.about')} testID="month-picture-sheet">
      <Waiting
        ready={!!read.data}
        failed={read.isError}
        onRetry={() => void read.refetch()}
        outline={<PictureOutline />}
        testID="month-picture-waiting"
      >
        {() => (read.data ? <Picture picture={read.data} title={title} /> : null)}
      </Waiting>
    </Sheet>
  );
}

/** The picture's own shape in blank while it's drawn, with its button under it. */
function PictureOutline() {
  return (
    <View style={styles.column}>
      <OutlineBar width="100%" height="auto" radius={RADIUS} style={[styles.frame, { aspectRatio: FIRST_SHAPE }]} />
      <OutlineButton onCard />
    </View>
  );
}

/** The picture, and what can be done with it here: shared where the share sheet takes a file, else saved. */
function Picture({ picture, title }: { picture: MonthPictureFile; title: string }) {
  const words = useWords();
  const { colors } = useTheme();
  const file = useMemo(() => pictureFile(picture), [picture]);
  const canShare = canSharePicture(file);
  const share = async () => {
    try {
      await sharePicture(picture, file, title);
    } catch {
      // A browser that turned the share down after all: the picture goes to its downloads instead.
      if (Platform.OS === 'web') savePicture(picture);
    }
  };
  return (
    <View style={styles.column}>
      <View style={[styles.frame, { borderColor: colors.border }]}>
        <Image
          source={{ uri: picture.image }}
          style={[styles.picture, { aspectRatio: picture.width / picture.height }]}
          resizeMode="contain"
          accessibilityLabel={picture.alt}
          testID="month-picture-image"
        />
      </View>
      <ButtonRow stacked>
        {canShare ? (
          <Button icon={Share2Icon} label={words('week.picture.sharePicture')} onPress={() => void share()} testID="month-picture-share" />
        ) : null}
        {Platform.OS === 'web' ? (
          <Button
            variant={canShare ? 'outline' : 'primary'}
            icon={DownloadIcon}
            label={words('week.picture.save')}
            onPress={() => savePicture(picture)}
            testID="month-picture-save"
          />
        ) : null}
      </ButtonRow>
    </View>
  );
}

/** Under a past month's grid on the Track record: Share November. */
export function MonthPictureButton({ houseId, month }: { houseId: string; month: string }) {
  const words = useWords();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.under} testID="month-picture-under">
      <ButtonRow atEdge>
        <Button
          variant="outline"
          icon={Share2Icon}
          label={words('week.picture.share', { month: monthName(month, words) })}
          onPress={() => setOpen(true)}
          testID="month-picture-open"
        />
      </ButtonRow>
      <MonthPictureSheet visible={open} onClose={() => setOpen(false)} houseId={houseId} month={month} />
    </View>
  );
}

/**
 * Today, in the month's first week (core pictureMonth): last month as a
 * picture, in a card as Someone moving in? is, in outline so Today's amber
 * stays on your own next John.
 */
export function MonthPictureAsk({ houseId, month, houseName }: { houseId: string; month: string; houseName: string }) {
  const words = useWords();
  const [open, setOpen] = useState(false);
  const name = monthName(month, words);
  return (
    <>
      <Card testID="month-picture-ask">
        <SectionLabel style={styles.label}>{words('email.month.headline', { month: name })}</SectionLabel>
        <Body style={styles.body}>{words('week.picture.cardBody', { house: houseName, month: name })}</Body>
        <View style={styles.action}>
          <ButtonRow atEdge>
            <Button
              label={words('week.picture.share', { month: name })}
              icon={Share2Icon}
              variant="outline"
              onPress={() => setOpen(true)}
              testID="month-picture-ask-open"
            />
          </ButtonRow>
        </View>
      </Card>
      <MonthPictureSheet visible={open} onClose={() => setOpen(false)} houseId={houseId} month={month} />
    </>
  );
}

const styles = StyleSheet.create({
  column: { gap: SPACE.sm },
  // Narrow enough on a laptop's sheet that its buttons stay in view under it.
  frame: { borderWidth: HAIR, borderRadius: RADIUS, overflow: 'hidden', alignSelf: 'center', width: '100%', maxWidth: 340 },
  picture: { width: '100%' },
  under: { paddingHorizontal: INSET },
  // Overpass's caps sit high in their line.
  label: { paddingTop: HAIR },
  body: { marginTop: SPACE.sm },
  action: { marginTop: SPACE.lg },
});

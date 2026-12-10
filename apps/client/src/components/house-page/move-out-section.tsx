import { hasPass } from '@app/core';
import { ExternalLinkIcon, FileTextIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { makeMoveOutRecord, type MoveOutRecordLink } from '@/api/moving';
import { Alert } from '@/components/alert';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { GroupItem } from '@/components/group';
import { PassLocked } from '@/components/house-page/pass-section';
import { Section } from '@/components/section';
import { Body, Meta } from '@/components/text';
import type { HouseView } from '@/hooks/use-house';
import { useWords } from '@/hooks/use-words';
import { SPACE } from '@/theme';

/**
 * How long a made record's link is offered: a little under the hour it
 * works for, so Open never lands on a link that's just run out.
 */
export const RECORD_OFFER_MS = 55 * 60_000;

/**
 * The move-out record on Moving out, once a day is set (docs/specs/house-pass.md,
 * "Move-out record"): one PDF of the house's record since you moved in, with
 * every photo taken as proof. A House Pass extra, so without the Pass it's the
 * Pass's own locked row.
 */
export function MoveOutSection({ houseId, view }: { houseId: string; view: HouseView }) {
  const words = useWords();
  if (!hasPass(view.snapshot.house.pass, view.now)) {
    return <PassLocked label={words('house.moveOut.title')} feature={words('house.moveOut.feature')} view={view} testID="move-out-locked" />;
  }
  return <MoveOutMaker houseId={houseId} />;
}

/**
 * Get, then Open: the record is made on a tap and opened on a second one,
 * since a browser blocks a page opened after a wait.
 */
function MoveOutMaker({ houseId }: { houseId: string }) {
  const words = useWords();
  const [made, setMade] = useState<MoveOutRecordLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Its link stops working within the hour: then it's Get again.
  useEffect(() => {
    if (!made) return;
    const stale = setTimeout(() => setMade(null), RECORD_OFFER_MS);
    return () => clearTimeout(stale);
  }, [made]);

  async function make() {
    setBusy(true);
    setProblem(null);
    try {
      setMade(await makeMoveOutRecord(houseId));
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section label={words('house.moveOut.title')} testID="move-out">
      <GroupItem>
        <Body>{words('house.moveOut.about')}</Body>
        {made ? <Meta testID="move-out-ready">{words('house.moveOut.ready', { photos: made.photos })}</Meta> : null}
        {problem ? <Alert message={problem} /> : null}
        <View style={styles.action}>
          <ButtonRow>
            {made ? (
              <Button variant="outline" icon={ExternalLinkIcon} label={words('house.moveOut.open')} onPress={() => void Linking.openURL(made.url)} testID="move-out-open" />
            ) : (
              <Button
                variant="outline"
                icon={FileTextIcon}
                label={words('house.moveOut.make')}
                busy={busy}
                busyLabel={words('house.moveOut.making')}
                onPress={() => void make()}
                testID="move-out-make"
              />
            )}
          </ButtonRow>
        </View>
      </GroupItem>
    </Section>
  );
}

const styles = StyleSheet.create({
  action: { marginTop: SPACE.sm },
});

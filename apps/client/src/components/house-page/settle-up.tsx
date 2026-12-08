import { settleRows, type SettleRow } from '@app/core';
import { CheckIcon, ExternalLinkIcon } from 'lucide-react-native';
import { Linking, StyleSheet, View } from 'react-native';

import { confirmPayment, markPaid, type StakeRead } from '@/api/stake';
import { MoveProblem } from '@/components/house-page/move-problem';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { CopyLine } from '@/components/copy-line';
import { GroupItem, useRowInset } from '@/components/group';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import type { HouseView } from '@/hooks/use-house';
import { useMove } from '@/hooks/use-move';
import { useUndoOffer } from '@/hooks/use-undo-offer';
import { SPACE } from '@/theme';
import { useWords } from '@/hooks/use-words';

/** Where "Open Splitwise" goes: its web app, which hands over to the Splitwise app where it's installed. */
const SPLITWISE_URL = 'https://secure.splitwise.com/';

/**
 * Settling up, on the Overview while anything from a closed month is still
 * to settle: each settle-up between you and a housemate, what's owed to
 * you with its "Mark received" (the first one the page's amber button). A
 * house that settles up in Splitwise gets each amount to copy across and
 * "Added to Splitwise" in place of "Mark received", with Open Splitwise
 * under them. Nothing to settle, it isn't there: a closed month's money is
 * on the Track record's Month.
 */
export function SettleUpSection({
  houseId,
  userId,
  view,
  stake,
}: {
  houseId: string;
  userId: string;
  view: HouseView;
  stake: StakeRead;
}) {
  const words = useWords();
  const { rules, members } = view.snapshot;
  const rows = settleRows({
    transfers: stake.transfers,
    me: userId,
    members,
    currency: rules.currency,
    ledger: stake.ledger,
    closedMonths: stake.closedMonths,
    settleIn: view.snapshot.house.settleIn,
  }, words);
  if (rows.length === 0) return null;
  const toSplitwise = rows.some((row) => row.splitwise);

  return (
    <Section label={words('house.page.settleUp')} testID="settle-up">
      {rows.map((row) => (
        <SettleUp key={row.key} houseId={houseId} userId={userId} row={row} />
      ))}
      {toSplitwise ? (
        <GroupItem>
          <Button
            variant="outline"
            icon={ExternalLinkIcon}
            iconAfter
            label={words('house.page.openSplitwise')}
            onPress={() => void Linking.openURL(SPLITWISE_URL)}
            testID="open-splitwise"
          />
        </GroupItem>
      ) : null}
    </Section>
  );
}

/**
 * One settle-up, from your side: the row, and for what's owed to you the
 * button that says it arrived, or in a Splitwise house its description
 * and amount, each in a CopyLine, then the button that says it's been
 * added there. What you owe someone who moved out has the button that says
 * you paid them.
 */
function SettleUp({ houseId, userId, row }: { houseId: string; userId: string; row: SettleRow }) {
  const words = useWords();
  const move = useMove(houseId);
  const offer = useUndoOffer(houseId);
  const splitwise = row.splitwise;
  const inset = useRowInset();
  return (
    <View testID="transfer">
      {/* The months it's from are in the title: two lines, so it isn't cut off. */}
      <Row leading={<Avatar name={row.name} userId={row.userId} />} title={row.title} titleLines={2} meta={row.meta} />
      {splitwise ? (
        <View style={[styles.copy, { paddingHorizontal: inset }]} testID="splitwise-line">
          {/* What Splitwise's expense asks for, each labelled as Splitwise labels it, with Copy at its end. */}
          <CopyLine
            label={words('house.page.splitwiseDescriptionLabel')}
            value={splitwise.description}
            testID="copy-description"
          />
          <CopyLine
            label={words('house.page.splitwiseAmountLabel')}
            value={splitwise.amount}
            shown={splitwise.shown}
            spoken={splitwise.spoken}
            testID="copy-amount"
          />
        </View>
      ) : null}
      {row.action ? (
        <View style={[styles.action, { paddingHorizontal: inset }]}>
          <ButtonRow>
            <Button
              variant={row.primary ? 'primary' : 'outline'}
              icon={CheckIcon}
              label={row.action}
              busyLabel={words('house.page.marking')}
              spoken={row.spoken ?? undefined}
              busy={move.pending}
              onPress={() =>
                void move
                  .run(() =>
                    !row.owedToYou
                      ? markPaid(houseId, { from: userId, to: row.userId, amount: row.amount })
                      : splitwise
                        ? confirmPayment(houseId, row.userId, row.amount, 'splitwise')
                        : confirmPayment(houseId, row.userId, row.amount),
                  )
                  .then((done) => {
                    const said = !row.owedToYou ? 'wall.history.sent' : splitwise ? 'wall.history.inSplitwise' : 'wall.history.paid';
                    if (done) offer(words(said), 'payment', row.userId);
                  })
              }
            />
          </ButtonRow>
        </View>
      ) : null}
      <MoveProblem message={move.problem} inset={inset} />
    </View>
  );
}

const styles = StyleSheet.create({
  action: { marginTop: SPACE.xs, marginBottom: SPACE.lg },
  // Labelled boxes sit SPACE.md apart; SPACE.xs here and the action's own SPACE.xs leave SPACE.sm above the button.
  copy: { gap: SPACE.md, marginTop: SPACE.xs, marginBottom: SPACE.xs },
});

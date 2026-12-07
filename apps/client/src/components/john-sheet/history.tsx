import { johnHistory, type BoardItem } from '@app/core';

import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { useWords } from '@/hooks/use-words';
import { useHistory } from '@/hooks/use-undoable';

import type { JohnSheetContext } from './body';
import { SheetSection } from './parts';
import { viewingOf } from './viewing';

/**
 * The John's History, once anything has happened to it: each move about it,
 * newest first (who did it for whom, a swap, a question), then who it was
 * dealt to and when. Nothing on a John nobody has touched yet, and nothing
 * until the house's history is read: it's what happened, not what to do.
 */
export function HistoryPart({ item, context }: { item: BoardItem; context: JohnSheetContext }) {
  const words = useWords();
  const history = useHistory(context.houseId);
  if (!history.data) return null;
  // Dealt when its week began; one carried from last week, some day before.
  const dealtOn = item.carried ? null : (context.board.week?.startsAt ?? null);
  const lines = johnHistory(item, { moves: history.data, dealtOn }, viewingOf(context, words));
  // Who it was dealt to alone says nothing new; one done early was dealt to nobody.
  if (lines.length <= (item.doneEarly ? 0 : 1)) return null;
  return (
    <SheetSection>
      <Section label={words('john.sheet.history')} testID="john-history">
        {lines.map((line) => (
          <Row key={line.id} title={line.title} meta={line.meta || undefined} testID="john-history-line" />
        ))}
      </Section>
    </SheetSection>
  );
}

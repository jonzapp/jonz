import { pointsLabel, undealtId, type JohnDef, type RecordWeek } from '@app/core';
import { CircleDashedIcon } from 'lucide-react-native';

import { Fold } from '@/components/fold';
import { useJohnSheet } from '@/components/john-sheet';
import { Row, RowIcon } from '@/components/row';
import { useWords } from '@/hooks/use-words';

/**
 * The Johns on the list nobody was dealt in a week (claims.md, part 4;
 * Glyn, 7 Dec 2026), folded at the week's foot: "Not dealt that week (2)",
 * a row each with a dashed circle, as nobody's, and its points. Each opens
 * its John sheet, where saying you did it is done (one move, one place).
 * Nothing when every John was dealt.
 */
export function UndealtFold({ week, johns, now }: { week: RecordWeek; johns: readonly JohnDef[]; now: Date }) {
  const words = useWords();
  const sheet = useJohnSheet();
  if (johns.length === 0) return null;
  const thisWeek = Date.parse(week.ends_at) > now.getTime();
  return (
    <Fold label={words('week.record.undealt', { thisWeek, n: johns.length })} testID="undealt-fold">
      {johns.map((john) => (
        <Row
          key={john.id}
          leading={<RowIcon icon={CircleDashedIcon} />}
          title={john.name}
          titleLines={2}
          trailing={pointsLabel(john.points, words)}
          onPress={() => sheet.open(undealtId(week.id, john.id))}
          testID="undealt-row"
        />
      ))}
    </Fold>
  );
}

import { useState } from 'react';

import { setPassSplit } from '@/api/pass';
import { Row } from '@/components/row';
import { Switch } from '@/components/switch';
import { useToast } from '@/components/toast';
import { useWords } from '@/hooks/use-words';

/**
 * The buyer's switch for Split the Pass (docs/specs/house-pass.md): on, the
 * House Pass's cost goes into each month's money and everyone here owes
 * them a part, in Settle up; off, they pay for it on their own. It saves at
 * once (a Switch), and a save that fails puts it back and says so.
 */
export function PassSplitRow({
  houseId,
  splits,
  lineOf,
  onSaved,
}: {
  houseId: string;
  /** Whether the house splits it now, as last read. */
  splits: boolean;
  /** What on or off means for the buyer (passSplitView), said for the switch as shown. */
  lineOf: (on: boolean) => string;
  /** Reads the house again, so the switch shows what was saved. */
  onSaved: () => Promise<unknown>;
}) {
  const words = useWords();
  const toast = useToast();
  const [shown, setShown] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const on = shown ?? splits;

  async function change(next: boolean) {
    setShown(next);
    setSaving(true);
    try {
      await setPassSplit(houseId, next);
      await onSaved();
      setShown(null);
    } catch {
      setShown(null);
      toast.show(words('house.pass.split.failed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Row
      title={words('house.pass.split.title')}
      meta={lineOf(on)}
      metaLines={3}
      trailing={
        <Switch value={on} onChange={(next) => void change(next)} label={words('house.pass.split.title')} disabled={saving} testID="pass-split" />
      }
      testID="pass-split-row"
    />
  );
}

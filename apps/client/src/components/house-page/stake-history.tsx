import type { HistoryKind, HistoryMonth } from '@app/core';
import type { ReactNode } from 'react';
import { BanknoteIcon, ClockIcon, CoinsIcon, RotateCcwIcon, TriangleAlertIcon, Undo2Icon, XIcon, type LucideIcon } from 'lucide-react-native';

import { Money } from '@/components/house-page/money';
import { Flow, type FlowItem } from '@/components/page-columns';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { useTheme } from '@/theme';

/** Each kind of entry's icon: the late and missed marks for a forfeit, in hazard; the rest in ink. */
const KIND_ICON: Record<HistoryKind, LucideIcon> = {
  late: ClockIcon,
  missed: XIcon,
  forfeit: TriangleAlertIcon,
  share: CoinsIcon,
  cap_refund: Undo2Icon,
  payment: BanknoteIcon,
  correction: RotateCcwIcon,
  other: CoinsIcon,
};

/** A month of the ledger: a section with a row for each entry. */
function LedgerMonth({ month, foot }: { month: HistoryMonth; foot?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Section label={month.label} testID="ledger-month">
      {month.lines.map((line) => {
        const Icon = KIND_ICON[line.kind];
        const hazard = line.kind === 'late' || line.kind === 'missed' || line.kind === 'forfeit';
        return (
          <Row
            key={line.id}
            leading={<Icon size={24} color={hazard ? colors.hazard : colors.foreground} aria-hidden />}
            title={line.title}
            // A John's name, or what came to you, shows whole on a phone too.
            titleLines={2}
            meta={line.meta}
            trailing={line.amount != null ? <Money value={line.amount} losing={line.losing} marked={!hazard} /> : undefined}
            testID="ledger-entry"
          />
        );
      })}
      {foot}
    </Section>
  );
}

/**
 * The ledger by month, newest first: a section for each month, a row for
 * each entry. A forfeit names its John, with the late or missed mark and
 * its amount in hazard; shares and refunds are said in words, signed in
 * ink. A payment says who paid whom, its amount in ink without a sign
 * (core's HistoryLine says why); one between two others has no amount:
 * it's theirs. `footOf` adds a month's last rows (an admin's Let everyone
 * off, inside its own month's card). On a laptop the months sit in columns (`Flow`), newest at the
 * top left; on a phone, one under another.
 */
export function StakeHistory({
  months,
  footOf,
}: {
  months: readonly HistoryMonth[];
  footOf?: (month: string) => ReactNode;
}) {
  const items: FlowItem[] = months.map((month) => {
    const foot = footOf?.(month.month);
    return { key: month.month, weight: month.lines.length + (foot ? 2 : 1), node: <LedgerMonth month={month} foot={foot} /> };
  });
  return <Flow items={items} testID="ledger-months" />;
}

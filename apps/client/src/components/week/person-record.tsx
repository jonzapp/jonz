import { RECORD_SPANS, recordBreakdown, signedPoints, type BreakdownLine, type RecordInput, type RecordMark, type RecordRow, type RecordSpan, type Words } from '@app/core';
import { router } from 'expo-router';

import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { TourSpot } from '@/components/tour/tour-spot';
import { Segmented } from '@/components/segmented';
import { recordThen } from '@/components/week/record-period';
import { useWords } from '@/hooks/use-words';

/** Whose record, over which span, and where it ends (a page's `?at=`: null for now), seen by whom. */
export interface PersonSpan {
  personId: string;
  span: RecordSpan;
  at: string | null;
  /** Who's looking: their own record says "you". */
  userId: string;
  /** Anyone's whole name, or that they've left. */
  nameOf: (id: string) => string;
}

/**
 * One person's points over a span, now or back in time, for under the
 * Track record's grid (beside it on a laptop): their name ("Glyn (you)" for
 * you) and where their points come from. Where they stand against their
 * fair share is Week's to say, once (5 Dec).
 */
export function personRecord(input: RecordInput, of: PersonSpan, words: Words) {
  const { personId, span, userId, nameOf } = of;
  const you = personId === userId;
  const called = (id: string) => (id === userId ? words('week.record.you', { name: nameOf(id) }) : nameOf(id));
  const then = recordThen(input, { span, param: of.at }, words);
  const breakdown = recordBreakdown(then.input, span, personId, called, words);
  return {
    you,
    name: called(personId),
    total: you ? words('week.record.totalYou') : words('week.record.total', { name: nameOf(personId) }),
    breakdown,
    range: then.label ?? breakdown.range,
  };
}

export type PersonRecord = ReturnType<typeof personRecord>;

/**
 * Where a person's points come from over the span, line by line in the order
 * they add up (their share off first, then each kind of John, a miss adding
 * nothing), and the sum at the bottom, with whose it is at the section's
 * right. Their Johns themselves are the Track record's list under the grid,
 * so a line doesn't open onto them again.
 */
export function PersonSections({ record }: { record: PersonRecord }) {
  const words = useWords();
  const { you, name, total, breakdown } = record;
  return (
    <TourSpot id="record.person">
      <Section label={words('week.record.whereFrom')} right={name} testID="record-breakdown">
        {breakdown.lines.map((line) => (
          <Row key={line.key} title={lineTitle(line, you, words)} meta={lineMeta(line, { you, weeks: breakdown.weeks }, words)} trailing={signedPoints(line.points)} testID={`record-line-${line.key}`} />
        ))}
        <Row title={total} meta={record.range} trailing={signedPoints(breakdown.total)} testID="record-total" />
      </Section>
    </TourSpot>
  );
}

function lineTitle(line: BreakdownLine, you: boolean, words: Words): string {
  return line.key === 'share' && you ? words('week.record.yourShare') : words(`week.record.lines.${line.key}` as const);
}

/** A line's meta: the share's weeks, or how many Johns, with what a miss or an open John means. */
function lineMeta(line: BreakdownLine, { you, weeks }: { you: boolean; weeks: number }, words: Words): string {
  const johns = words('week.record.lineMeta', { johns: line.johns.length });
  if (line.key === 'share') return words(you ? 'week.record.shareMetaYou' : 'week.record.shareMeta', { weeks });
  if (line.key === 'missed') return `${johns}, ${words('week.record.missedMeta')}`;
  if (line.key === 'open') return `${johns}, ${words(you ? 'week.record.openMetaYou' : 'week.record.openMeta')}`;
  return johns;
}

/** The record's span picker (Week, Month): it sets the page's `span`, from the one going on now. */
export function RecordSpanPicker({ span }: { span: RecordSpan }) {
  const words = useWords();
  return (
    <Segmented
      options={RECORD_SPANS.map((value) => ({ value, label: words(`week.record.spans.${value}` as const) }))}
      value={span}
      onChange={(value) => router.setParams({ span: value, at: undefined })}
      label={words('week.record.span')}
      equal
      testID="record-span"
    />
  );
}

/** The key's marks, in the order they read. */
const KEY: readonly RecordMark[] = ['clean', 'late', 'missed', 'covered', 'letOff', 'skipped', 'away', 'open'];

/** The key's sentence for a span: on Month, whether this week is in it, outlined. */
export function keyAbout(span: RecordSpan, past: boolean): 'week.record.introWeek' | 'week.record.introPast' | 'week.record.intro' {
  if (span === 'week') return 'week.record.introWeek';
  return past ? 'week.record.introPast' : 'week.record.intro';
}

/** The marks a grid's rows show, for its key: "Not done yet" only on Week, whose sentence doesn't say it. */
export function keyMarks(rows: readonly RecordRow[], span: RecordSpan): RecordMark[] {
  return KEY.filter((mark) => (span === 'week' || mark !== 'open') && rows.some((r) => r.cells.some((c) => c.mark === mark)));
}

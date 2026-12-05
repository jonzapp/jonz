import { RECORD_SPANS, recordBreakdown, shareLine, signedPoints, trackRecord, type BreakdownLine, type RecordMark, type RecordRow, type RecordSpan } from '@app/core';
import { router } from 'expo-router';
import { useState } from 'react';

import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { TourSpot } from '@/components/tour/tour-spot';
import { Segmented } from '@/components/segmented';
import { Meta } from '@/components/text';
import { Waiting } from '@/components/waiting';
import { RecordOutline } from '@/components/page-outlines';
import { recordInput, RecordPeriodSelect, recordThen } from '@/components/week/record-period';
import { changedOther, RecordGrid, RecordKey } from '@/components/week/track-record';
import { useHouse } from '@/hooks/use-house';
import { usePull } from '@/hooks/use-refresh';
import { useRecord } from '@/hooks/use-record';
import { useTable } from '@/hooks/use-table';
import { useWords } from '@/hooks/use-words';

/** Whose record, over which span, and where it ends (a page's `?at=`: null for now). */
export interface PersonSpan {
  personId: string;
  span: RecordSpan;
  at: string | null;
}

/**
 * One person's track record over a span, now or back in time, read for
 * their page on a phone or for beside the grid on a laptop: their name
 * ("Glyn (you)" for you), their row of the grid, where their points come
 * from, and what the deal does about where they stand.
 */
export function usePersonRecord(houseId: string, userId: string, { personId, span, at: param }: PersonSpan) {
  const words = useWords();
  const { query, view } = useHouse(houseId, userId);
  const rows = useRecord(houseId);
  const table = useTable(houseId, query.data);
  const { refreshing, pull } = usePull(houseId, () => Promise.all([query.refetch(), rows.refetch(), table.refetch()]));

  const members = view?.snapshot.members ?? [];
  const you = personId === userId;
  const nameOf = (id: string) => members.find((m) => m.userId === id)?.name ?? words('week.record.someoneGone');
  const name = you ? words('week.record.you', { name: nameOf(personId) }) : nameOf(personId);
  const input = view && rows.data ? recordInput(rows.data, view) : null;
  const then = input ? recordThen(input, { span, param }, words) : null;
  const breakdown =
    input && then
      ? recordBreakdown(then.input, span, personId, (id) => (id === userId ? words('week.record.you', { name: nameOf(id) }) : nameOf(id)), words)
      : null;
  const row = then ? (trackRecord(then.input, span, words).rows.find((r) => r.userId === personId) ?? null) : null;
  const balance = table.data?.balances.find((b) => b.userId === personId) ?? null;
  const next = table.data ? shareLine(balance, you, words) : null;
  return {
    you,
    name,
    nameOf,
    total: you ? words('week.record.totalYou') : words('week.record.total', { name: nameOf(personId) }),
    breakdown,
    range: then?.label ?? breakdown?.range,
    row,
    input,
    at: then?.at ?? null,
    next,
    failed: query.isError || rows.isError,
    retry: () => void Promise.all([query.refetch(), rows.refetch()]),
    refreshing,
    pull,
  };
}

export type PersonRecord = ReturnType<typeof usePersonRecord>;

/**
 * Where a person's points come from over the span, line by line in the order
 * they add up (their share off first, then each kind of John, a miss adding
 * nothing), each line opening onto its Johns, and the sum at the bottom.
 * Then what the deal does about where they stand over the weeks it
 * remembers. Beside the grid on a laptop, the first section names whose it
 * is at its right, as the grid's names "On time".
 */
export function PersonSections({ record, beside = false }: { record: PersonRecord; beside?: boolean }) {
  const words = useWords();
  const { you, name, total, breakdown, next } = record;
  if (!breakdown) {
    return <Waiting ready={false} failed={record.failed} onRetry={record.retry} outline={<RecordOutline />} />;
  }
  const whereFrom = (
    <Section label={words('week.record.whereFrom')} right={beside ? name : undefined} testID="record-breakdown">
      {breakdown.lines.map((line) => (
        <LineRows key={line.key} line={line} you={you} weeks={breakdown.weeks} />
      ))}
      <Row title={total} meta={record.range} trailing={signedPoints(breakdown.total)} testID="record-total" />
    </Section>
  );
  return (
    <>
      {/* Beside the grid, Track record's tour lights it; on a person's own page it's the page. */}
      {beside ? <TourSpot id="record.person">{whereFrom}</TourSpot> : whereFrom}
      {next ? (
        <Section label={words('week.record.next')} testID="record-next">
          <Row title={next.title} meta={next.meta.map((m) => m.text).join(', ')} titleLines={2} metaLines={2} />
        </Section>
      ) : null}
    </>
  );
}

/** A line of the breakdown, which opens onto its Johns (the share has none). */
function LineRows({ line, you, weeks }: { line: BreakdownLine; you: boolean; weeks: number }) {
  const words = useWords();
  const [open, setOpen] = useState(false);
  const title = line.key === 'share' && you ? words('week.record.yourShare') : words(`week.record.lines.${line.key}` as const);
  const meta =
    line.key === 'share'
      ? words('week.record.shareMeta', { weeks })
      : line.key === 'missed'
        ? `${words('week.record.lineMeta', { johns: line.johns.length })}, ${words('week.record.missedMeta')}`
        : line.key === 'open'
          ? `${words('week.record.lineMeta', { johns: line.johns.length })}, ${words('week.record.openMeta')}`
          : words('week.record.lineMeta', { johns: line.johns.length });
  return (
    <>
      <Row
        title={title}
        meta={meta}
        trailing={signedPoints(line.points)}
        onPress={line.johns.length > 0 ? () => setOpen((was) => !was) : undefined}
        testID={`record-line-${line.key}`}
      />
      {open
        ? line.johns.map((j) => (
            <Row
              key={j.id}
              title={j.name}
              meta={[j.day, j.note].filter(Boolean).join(', ')}
              trailing={<Meta>{String(j.points)}</Meta>}
              testID="record-john"
            />
          ))
        : null}
    </>
  );
}

/** The record's span picker (Week, Month, Year): it sets the page's `span`, from the one going on now. */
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
export function keyAbout(span: RecordSpan, past: boolean): 'week.record.introWeek' | 'week.record.introYear' | 'week.record.introPast' | 'week.record.intro' {
  if (span === 'week') return 'week.record.introWeek';
  if (span === 'year') return 'week.record.introYear';
  return past ? 'week.record.introPast' : 'week.record.intro';
}

/** The marks a grid's rows show, for its key: on Year, as parts of a month's bar; "Not done yet" only on Week, whose sentence doesn't say it. */
export function keyMarks(rows: readonly RecordRow[], span: RecordSpan): RecordMark[] {
  const shows = (row: RecordRow, mark: RecordMark) =>
    row.months ? row.months.some((m) => (m.parts as Partial<Record<RecordMark, number>>)[mark]) : row.cells.some((c) => c.mark === mark);
  return KEY.filter((mark) => (span === 'week' || mark !== 'open') && rows.some((r) => shows(r, mark)));
}

/**
 * One person's bars over the span, on their page on a phone, with which
 * week, month or year beside the heading, and the key as the card's last line.
 */
export function TheirWeeks({ record, span, userId }: { record: PersonRecord; span: RecordSpan; userId: string }) {
  const words = useWords();
  const { row, input } = record;
  if (!row || !input) return null;
  return (
    <Section
      label={words('week.record.theirWeeks')}
      right={<RecordPeriodSelect span={span} at={record.at} input={input} />}
      testID="their-weeks"
    >
      <RecordGrid
        rows={[row]}
        viewerId={userId}
        nameOf={record.nameOf}
        foot={
          <RecordKey
            about={words(keyAbout(span, record.at !== null))}
            marks={keyMarks([row], span)}
            changed={span !== 'year' && row.cells.some(changedOther)}
          />
        }
      />
    </Section>
  );
}

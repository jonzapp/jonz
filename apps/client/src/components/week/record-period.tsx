import { periodChoices, periodLabel, readAt, recordAt, type RecordInput, type RecordSpan, type Words } from '@app/core';
import { router } from 'expo-router';

import { Select } from '@/components/select';
import type { HouseView } from '@/hooks/use-house';
import type { RecordRows } from '@/api/record';
import { useWords } from '@/hooks/use-words';

/** The record's rows with the house's people, clock and zone, for core to add up. */
export function recordInput(rows: RecordRows, view: HouseView): RecordInput {
  return { ...rows, memberIds: view.snapshot.members.map((m) => m.userId), now: view.now, zone: view.snapshot.rules.timezone };
}

/**
 * The record as it stood at the end of the span a page's `?at=` names: the
 * input to add up, the span it names (null for the one going on now), and
 * what a past one is called ("September 2026", "2025").
 */
export function recordThen(input: RecordInput, { span, param }: { span: RecordSpan; param: string | null }, words: Words) {
  const at = readAt(span, param, input);
  return { input: recordAt(input, span, at), at, label: periodLabel(periodChoices(span, input, words), at) };
}

/**
 * Which week, month or year the record shows, as a small Select beside its
 * heading: every one the house has had, newest first. It sets the page's
 * `at`. Nothing while there's only the one going on now.
 */
export function RecordPeriodSelect({ span, at, input }: { span: RecordSpan; at: string | null; input: RecordInput }) {
  const words = useWords();
  const options = periodChoices(span, input, words).map((c) => ({ value: c.at, label: c.label }));
  if (options.length < 2) return null;
  return (
    <Select
      small
      options={options}
      value={at ?? ''}
      onChange={(value) => router.setParams({ at: value || undefined })}
      label={words(`week.record.which.${span}` as const)}
      testID="record-at"
    />
  );
}

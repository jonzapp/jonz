import { sampleSplit } from '@app/core';

import { authStorage } from '@/api/storage';
import { carriedSplit, carrySplit, dropSplit } from '@/split-carry';
import { NOW } from '@/testing/clock';

const DAY = 24 * 60 * 60 * 1000;
const chores = sampleSplit().chores;
const daysOn = (days: number) => new Date(NOW.getTime() + days * DAY);

beforeEach(() => authStorage?.clear());

it('keeps the chores on this device for starting the house', () => {
  carrySplit(chores, NOW);
  expect(carriedSplit(daysOn(1))).toEqual(chores);
});

it('forgets them after a week, and when they are dropped', () => {
  carrySplit(chores, NOW);
  expect(carriedSplit(daysOn(8))).toBeNull();
  carrySplit(chores, NOW);
  dropSplit();
  expect(carriedSplit(NOW)).toBeNull();
});

it('reads nothing from an empty list or something that is not a split', () => {
  carrySplit([], NOW);
  expect(carriedSplit(NOW)).toBeNull();
  authStorage?.setItem('jonz.chore-split', 'not json');
  expect(carriedSplit(NOW)).toBeNull();
  authStorage?.setItem('jonz.chore-split', JSON.stringify({ chores: [{ id: 'c1', name: '', points: 99 }], savedAt: NOW.getTime() }));
  expect(carriedSplit(NOW)).toBeNull();
});

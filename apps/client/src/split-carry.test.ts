import { sampleSplit } from '@app/core';

import { authStorage } from '@/api/storage';
import { carriedSplit, carrySplit, dropSplit } from '@/split-carry';
import { NOW } from '@/testing/clock';

const DAY = 24 * 60 * 60 * 1000;
const chores = sampleSplit().chores;
const daysOn = (days: number) => new Date(NOW.getTime() + days * DAY);

beforeEach(() => authStorage?.clear());

it('keeps the chores on this device for starting the house, with the tool they came from', () => {
  carrySplit(chores, NOW, 'split');
  expect(carriedSplit(daysOn(1))).toEqual({ chores, from: 'split' });
  carrySplit(chores, NOW, 'rules');
  expect(carriedSplit(daysOn(1))).toEqual({ chores, from: 'rules' });
});

it('reads chores kept before the house rules maker came as the chore split’s', () => {
  authStorage?.setItem('jonz.chore-split', JSON.stringify({ chores, savedAt: NOW.getTime() }));
  expect(carriedSplit(NOW)).toEqual({ chores, from: 'split' });
});

it('forgets them after a week, and when they are dropped', () => {
  carrySplit(chores, NOW, 'split');
  expect(carriedSplit(daysOn(8))).toBeNull();
  carrySplit(chores, NOW, 'split');
  dropSplit();
  expect(carriedSplit(NOW)).toBeNull();
});

it('reads nothing from an empty list or something that is not a split', () => {
  carrySplit([], NOW, 'split');
  expect(carriedSplit(NOW)).toBeNull();
  authStorage?.setItem('jonz.chore-split', 'not json');
  expect(carriedSplit(NOW)).toBeNull();
  authStorage?.setItem('jonz.chore-split', JSON.stringify({ chores: [{ id: 'c1', name: '', points: 99 }], savedAt: NOW.getTime() }));
  expect(carriedSplit(NOW)).toBeNull();
});

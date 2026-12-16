import test from 'node:test';
import assert from 'node:assert/strict';
import { weekStreak } from '../src/lib/stats.js';

const a = (d) => ({ start_date_local: d + 'T07:00:00' });

test('weekStreak counts consecutive active weeks', () => {
  // 2026-12-16 is a Wednesday; weeks start 12-14, 12-07, 11-30, 11-23
  const acts = [a('2026-11-24'), a('2026-12-01'), a('2026-12-09'), a('2026-12-15')];
  assert.equal(weekStreak(acts, '2026-12-16'), 4);
});
test('an empty current week keeps last week\'s streak alive', () => {
  assert.equal(weekStreak([a('2026-12-01'), a('2026-12-09')], '2026-12-16'), 2);
});
test('a missed week breaks the streak', () => {
  assert.equal(weekStreak([a('2026-11-24'), a('2026-12-15')], '2026-12-16'), 1);
  assert.equal(weekStreak([a('2026-11-24')], '2026-12-16'), 0);
});

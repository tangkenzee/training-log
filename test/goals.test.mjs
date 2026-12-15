import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalProgress, goalFor, goalId } from '../src/lib/goals.js';
import { cleanGoal } from '../src/lib/sanitize.js';
import { mergeData } from '../src/lib/syncmerge.js';

test('halfway through the year with half the goal done is on pace', () => {
  const p = goalProgress(1000, 500, '2026-07-01'); // 182 of 365 days used
  assert.ok(Math.abs(p.frac - 182 / 365) < 1e-9);
  assert.ok(Math.abs(p.ahead - (500 - 1000 * 182 / 365)) < 1e-9);
  assert.equal(p.remaining, 500);
  assert.ok(Math.abs(p.perWeek - 500 / (183 / 7)) < 1e-9);
  assert.equal(p.done, false);
});

test('behind, reached and last day', () => {
  assert.ok(goalProgress(1200, 100, '2026-03-31').ahead < 0);
  const done = goalProgress(1000, 1010, '2026-10-01');
  assert.equal(done.done, true); assert.equal(done.remaining, 0); assert.equal(done.perWeek, 0);
  const last = goalProgress(1000, 990, '2026-12-31');
  assert.equal(last.frac, 1); assert.equal(last.perWeek, 10);
});

test('cleanGoal keeps sane goals and fixes the id', () => {
  assert.deepEqual(cleanGoal({ id: 'x', year: '2026', group: 'Run', km: '1500.4' }), { id: goalId(2026, 'Run'), year: 2026, group: 'Run', km: 1500 });
  assert.equal(cleanGoal({ year: 2026, group: '<b>', km: 10 }), null);
  assert.equal(cleanGoal({ year: 2026, group: 'Run', km: 0 }), null);
  assert.equal(cleanGoal({ year: 99, group: 'Run', km: 10 }), null);
});

test('goals merge by id and honour deletions', () => {
  const remote = { goals: [{ id: 'goal_2026_Run', year: 2026, group: 'Run', km: 1000 }, { id: 'goal_2026_Ride', year: 2026, group: 'Ride', km: 3000 }] };
  const local = { goals: [{ id: 'goal_2026_Run', year: 2026, group: 'Run', km: 1200 }], deleted_goals: ['goal_2026_Ride'] };
  const m = mergeData(remote, local);
  assert.deepEqual(m.goals, [{ id: 'goal_2026_Run', year: 2026, group: 'Run', km: 1200 }]);
  assert.equal(goalFor(m.goals, '2026', 'Run').km, 1200);
});

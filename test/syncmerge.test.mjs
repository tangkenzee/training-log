import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeData } from '../src/lib/syncmerge.js';

const act = (id, day, km = 5) => ({ id, name: id, sport_type: 'Run', start_date: `${day}T07:00:00Z`, start_date_local: `${day}T07:00:00Z`, distance: km * 1000, moving_time: km * 330 });

test('merge: activities from both devices, de-duplicated', () => {
  const remote = { activities: [act('a', '2026-01-01'), act('b', '2026-01-02')], plans: [], meta: { last_sync: '2026-01-02' } };
  const local = { activities: [act('b2', '2026-01-02'), act('c', '2026-01-03')], plans: [], meta: { last_sync: '2026-01-03' } };
  const m = mergeData(remote, local);
  assert.deepEqual(m.activities.map((a) => a.id), ['a', 'b', 'c'], 'same run imported twice counts once');
  assert.equal(m.meta.last_sync, '2026-01-03');
  assert.equal(m.meta.count, 3);
});

test('merge: plans by id, this device wins, deletions stick', () => {
  const remote = { activities: [], plans: [{ id: 'p1', name: 'old' }, { id: 'p2', name: 'keep' }, { id: 'p3', name: 'gone' }] };
  const local = { activities: [], plans: [{ id: 'p1', name: 'edited' }, { id: 'p4', name: 'new' }], deleted_plans: ['p3'] };
  const m = mergeData(remote, local);
  assert.deepEqual(m.plans.map((p) => `${p.id}:${p.name}`).sort(), ['p1:edited', 'p2:keep', 'p4:new']);
});

test('merge: empty or missing sides', () => {
  assert.equal(mergeData(null, { activities: [act('a', '2026-01-01')] }).activities.length, 1);
  assert.equal(mergeData({ activities: [act('a', '2026-01-01')] }, {}).activities.length, 1);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanActivity, cleanPlan, cleanRace, cleanData } from '../src/lib/sanitize.js';

const evil = '"><img src=x onerror=alert(1)>';

test('plans from a shared file lose anything that is not plain data', () => {
  const p = cleanPlan({ id: evil, name: 'Half', goal: evil, workouts: [
    { id: 'w1', date: '2027-01-02', type: evil, distance_km: evil, description: 'easy' },
    { id: 'w2', date: evil, type: 'easy', distance_km: 5 },
  ] });
  assert.match(p.id, /^[\w.:-]+$/);
  assert.doesNotMatch(p.goal, /[<>"= ]/);
  assert.equal(p.workouts.length, 1, 'workout with a bad date dropped');
  assert.equal(p.workouts[0].distance_km, 0);
  assert.doesNotMatch(p.workouts[0].type, /[<>"]/);
  assert.equal(p.start_date, '2027-01-02');
});

test('races keep only valid fields', () => {
  assert.equal(cleanRace({ name: 'X', date: evil }), null);
  const r = cleanRace({ id: evil, name: 'City 10K', date: '2027-03-01', distance_km: '10', goal_time: evil });
  assert.match(r.id, /^[\w.:-]+$/);
  assert.equal(r.distance_km, 10);
  assert.equal(r.goal_time, null);
});

test('activities: numbers are numbers, links are https only, feedback kinds are known', () => {
  const a = cleanActivity({ id: '123', name: evil, sport_type: 'Run', start_date: '2026-05-01T07:00:00Z', start_date_local: `2026-05-01T${evil}`, distance: evil, url: 'javascript:alert(1)', feedback: { headline: 'h', items: [{ kind: evil, title: 't', text: 'x' }, { kind: 'good', title: 't', text: 'x' }] } });
  assert.equal(a.distance, 0);
  assert.equal(a.url, undefined);
  assert.equal(a.start_date_local, '2026-05-01T07:00:00Z');
  assert.equal(a.name, evil, 'names stay as text; the page escapes them');
  assert.deepEqual(a.feedback.items.map((i) => i.kind), ['good']);
  assert.equal(cleanActivity({ id: '1', start_date: 'nope' }), null);
  assert.equal(cleanActivity({ id: '1', start_date: '2026-05-01T07:00:00Z', url: 'https://www.strava.com/activities/1' }).url, 'https://www.strava.com/activities/1');
});

test('a whole dataset keeps its extra keys', () => {
  const d = cleanData({ activities: [], plans: null, races: [{ date: '2027-01-01', name: 'A' }], remote: { id: 'f' }, dirty: true, deleted_races: ['ok', evil] });
  assert.deepEqual(d.remote, { id: 'f' });
  assert.equal(d.dirty, true);
  assert.equal(d.races.length, 1);
  assert.deepEqual(d.deleted_races, ['ok']);
  assert.deepEqual(d.plans, []);
});

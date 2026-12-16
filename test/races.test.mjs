import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, formatTime, daysUntil, countdownText, weeksText, splitRaces, resultFor, goalPace } from '../src/lib/races.js';
import { mergeData } from '../src/lib/syncmerge.js';

test('goal times parse and format', () => {
  assert.equal(parseTime('1:45:00'), 6300);
  assert.equal(parseTime('25:30'), 1530);
  assert.equal(parseTime(''), null);
  assert.equal(parseTime('1:75'), null);
  assert.equal(parseTime('fast'), null);
  assert.equal(formatTime(6300), '1:45:00');
  assert.equal(formatTime(1530), '25:30');
  assert.equal(goalPace({ goal_time: 6330, distance_km: 21.1 }), 300);
});

test('countdown wording', () => {
  assert.equal(daysUntil({ date: '2027-01-10' }, '2026-12-14'), 27);
  assert.equal(countdownText(0), 'Today');
  assert.equal(countdownText(1), 'Tomorrow');
  assert.equal(countdownText(27), '27 days');
  assert.equal(weeksText(10), '');
  assert.equal(weeksText(14), '2 weeks');
  assert.equal(weeksText(27), '3 weeks, 6 days');
  assert.equal(weeksText(22), '3 weeks, 1 day');
});

test('races split into upcoming (race day included) and past', () => {
  const races = [{ id: 'a', date: '2026-12-01' }, { id: 'b', date: '2027-03-01' }, { id: 'c', date: '2026-12-14' }, { id: 'd', date: '2026-11-01' }];
  const { upcoming, past } = splitRaces(races, '2026-12-14');
  assert.deepEqual(upcoming.map((r) => r.id), ['c', 'b']);
  assert.deepEqual(past.map((r) => r.id), ['a', 'd']);
});

test('the race result is the activity that day closest to the race distance', () => {
  const acts = [
    { id: 1, start_date_local: '2026-10-05T07:00:00Z', distance: 3000, moving_time: 1000 },
    { id: 2, start_date_local: '2026-10-05T09:00:00Z', distance: 10100, moving_time: 2700 },
    { id: 3, start_date_local: '2026-10-06T09:00:00Z', distance: 10000, moving_time: 2600 },
  ];
  assert.equal(resultFor({ date: '2026-10-05', distance_km: 10 }, acts).id, 2);
  assert.equal(resultFor({ date: '2026-10-05' }, acts).id, 2);
  assert.equal(resultFor({ date: '2026-10-07' }, acts), null);
});

test('races merge across devices like plans', () => {
  const remote = { activities: [], races: [{ id: 'r1', name: 'Old' }, { id: 'r2', name: 'Gone' }, { id: 'r3', name: 'Other device' }] };
  const local = { activities: [], races: [{ id: 'r1', name: 'Renamed' }], deleted_races: ['r2'] };
  const m = mergeData(remote, local);
  assert.deepEqual(m.races.map((r) => `${r.id}:${r.name}`).sort(), ['r1:Renamed', 'r3:Other device']);
  assert.deepEqual(mergeData({ activities: [] }, { activities: [] }).races, []);
});

test('race report: time, goal and prediction, fair to GPS distance', async () => {
  const { raceReport, latestResult } = await import('../src/lib/races.js');
  const { predict } = await import('../src/lib/predict.js');
  const run = (day, km, sec) => ({ id: day + km, sport_type: 'Run', start_date: `${day}T07:00:00Z`, start_date_local: `${day}T07:00:00Z`, distance: km * 1000, moving_time: sec });
  const acts = [run('2026-11-20', 5, 1500), run('2026-12-06', 10.1, 2900), run('2026-12-06', 2, 700)];
  const race = { id: 'r', name: 'Harbour 10K', date: '2026-12-06', distance_km: 10, goal_time: 3000 };
  const r = raceReport(race, acts, predict);
  assert.equal(r.activity.distance, 10100, 'the run closest to 10 km, not the warm-up');
  assert.equal(r.time, 2900);
  assert.ok(Math.abs(r.equivalent - 2900 * (10 / 10.1) ** 1.06) < 1e-6);
  assert.ok(r.vsGoal > 100 && r.vsGoal < 140, `beat the goal by ~2 min, got ${r.vsGoal}`);
  assert.equal(Math.round(r.predicted), 3127, 'predicted from the 25:00 5K, not from race day itself');
  assert.ok(r.vsPredicted > 0);
  assert.equal(raceReport({ ...race, date: '2026-12-07' }, acts, predict), null, 'no run that day');
  assert.equal(raceReport({ ...race, goal_time: null, distance_km: null }, acts, predict).vsGoal, null);
  assert.equal(latestResult([race], acts, '2026-12-16').id, 'r');
  assert.equal(latestResult([race], acts, '2026-12-25'), null, 'older than two weeks');
  assert.equal(latestResult([{ ...race, date: '2026-12-20' }], acts, '2026-12-16'), null, 'not run yet');
});

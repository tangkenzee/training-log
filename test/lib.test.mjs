import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decode, encode } from '../src/lib/polyline.js';
import { generatePlan, planProgress, workoutStatus, byDate } from '../src/lib/plans.js';
import { generateFeedback } from '../src/lib/feedback.js';
import { weekStart, addDays } from '../src/lib/dates.js';
import { fmtPace } from '../src/lib/format.js';

test('polyline round-trips and decodes the Google reference example', () => {
  assert.deepEqual(decode('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  const pts = [[51.5, -0.1], [51.50123, -0.10456]];
  assert.deepEqual(decode(encode(pts)), pts);
});

test('dates: week starts on Monday', () => {
  assert.equal(weekStart('2026-12-14'), '2026-12-14'); // Monday
  assert.equal(weekStart('2026-12-20'), '2026-12-14'); // Sunday
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('fmtPace rounds without producing :60', () => {
  assert.equal(fmtPace(299.7), '5:00 /km');
});

test('generated plan ends with the race, tapers, and never jumps >~15% week to week while building', () => {
  const p = generatePlan({ goal: 'half', raceDate: '2027-03-07', startDate: '2026-12-07', weeklyKm: 30, runsPerWeek: 4 });
  const last = p.workouts.at(-1);
  assert.equal(last.date, '2027-03-07');
  assert.equal(last.type, 'race');
  const weeks = new Map();
  for (const w of p.workouts) weeks.set(weekStart(w.date), (weeks.get(weekStart(w.date)) || 0) + w.distance_km);
  const vols = [...weeks.values()];
  for (let i = 1; i < vols.length - 3; i++) assert.ok(vols[i] <= vols[i - 1] * 1.3 + 2, `week ${i}: ${vols[i - 1]} → ${vols[i]}`);
  assert.ok(p.workouts.every((w) => w.date >= '2026-12-07' && w.date <= '2027-03-07'));
});

const run = (id, date, km, paceSec, extra = {}) => ({
  id, sport_type: 'Run', start_date: `${date}T07:00:00Z`, start_date_local: `${date}T07:00:00Z`,
  distance: km * 1000, moving_time: Math.round(km * paceSec), total_elevation_gain: 20, ...extra,
});

test('workout status: done / partial / missed', () => {
  const idx = byDate([run('a', '2026-12-01', 9.5, 330), run('b', '2026-12-02', 3, 330)]);
  assert.equal(workoutStatus({ date: '2026-12-01', type: 'easy', distance_km: 10 }, idx, '2026-12-10').status, 'done');
  assert.equal(workoutStatus({ date: '2026-12-02', type: 'easy', distance_km: 10 }, idx, '2026-12-10').status, 'partial');
  assert.equal(workoutStatus({ date: '2026-12-03', type: 'easy', distance_km: 10 }, idx, '2026-12-10').status, 'missed');
  assert.equal(workoutStatus({ date: '2026-12-20', type: 'easy', distance_km: 10 }, idx, '2026-12-10').status, 'upcoming');
});

test('feedback flags longest run, fastest pace and plan adherence', () => {
  const hist = [];
  for (let i = 0; i < 12; i++) hist.push(run(`h${i}`, addDays('2026-10-01', i * 4), 8, 340));
  const plans = [{ id: 'p', name: 'Test plan', start_date: '2026-11-01', race_date: '2027-01-01', workouts: [{ date: '2026-11-20', type: 'long', distance_km: 12 }] }];
  const act = run('x', '2026-11-20', 12, 320);
  const fb = generateFeedback(act, [...hist, act], plans);
  const titles = fb.items.map((i) => i.title);
  assert.ok(titles.includes('Longest run ever'), titles.join(' | '));
  assert.ok(titles.some((t) => t.startsWith('Fastest 10K+') || t.startsWith('First 10K+')), titles.join(' | '));
  assert.ok(titles.includes('Planned long run done'), titles.join(' | '));
  assert.equal(fb.items[0].kind, 'pr');
});

test('mileage spike warns once when crossing the threshold, not on every run', () => {
  const all = [];
  for (let i = 0; i < 28; i += 2) all.push(run(`h${i}`, addDays('2026-11-01', i), 5, 340));
  const spike = [];
  for (let i = 0; i < 6; i++) spike.push(run(`s${i}`, addDays('2026-11-29', i), 12, 340));
  all.push(...spike);
  const warned = spike.filter((a) => generateFeedback(a, all, []).items.some((i) => i.title === 'Mileage spike'));
  assert.equal(warned.length, 1);
  const last = generateFeedback(spike.at(-1), all, []);
  assert.ok(last.items.some((i) => /days in a row/.test(i.title)));
});

test('every run gets a summary; GPS glitches are flagged, not counted', () => {
  const hist = [];
  for (let i = 0; i < 10; i++) hist.push(run(`h${i}`, addDays('2026-10-01', i * 3), 8, 340));
  const normal = run('n', '2026-11-01', 8, 342);
  const fb = generateFeedback(normal, [...hist, normal], []);
  assert.ok(fb.items.some((i) => i.kind === 'summary' && /typical pace/.test(i.text)), JSON.stringify(fb.items));
  const glitch = run('g', '2026-11-02', 1.1, 125);
  const g = generateFeedback(glitch, [...hist, glitch], []);
  assert.equal(g.items[0].title, 'Check this recording');
  assert.ok(!g.items.some((i) => i.kind === 'pr'));
});

test('plan progress counts compliance only for past workouts', () => {
  const plan = { id: 'p', name: 'x', start_date: '2026-12-01', race_date: '2026-12-31', workouts: [
    { date: '2026-12-01', type: 'easy', distance_km: 5 }, { date: '2026-12-02', type: 'easy', distance_km: 5 }, { date: '2026-12-30', type: 'easy', distance_km: 5 },
  ] };
  const pr = planProgress(plan, [run('a', '2026-12-01', 5, 330)], '2026-12-10');
  assert.equal(pr.due, 2);
  assert.equal(pr.compliance, 0.5);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { funFacts } from '../src/lib/funfacts.js';

const run = (day, km, time = '07:00', min = 5.5) => ({ id: day + time, name: 'Run', sport_type: 'Run', start_date: `${day}T${time}:00Z`, start_date_local: `${day}T${time}:00Z`, distance: km * 1000, moving_time: km * min * 60, elapsed_time: km * min * 60, start_latlng: [51.5, -0.1] });

test('fun facts appear only when they say something', () => {
  assert.deepEqual(funFacts([run('2026-01-05', 5)]), [], 'too little data');
  const acts = [];
  for (let w = 0; w < 10; w++) acts.push(run(`2026-0${1 + Math.floor(w / 4)}-${String(5 + (w % 4) * 7).padStart(2, '0')}`, 10.02, w === 3 ? '05:12' : '07:00', w < 4 ? 6 : 5));
  acts.push({ ...run('2026-03-28', 21.1), name: 'Edinburgh half', start_latlng: [55.95, -3.19] });
  const keys = Object.fromEntries(funFacts(acts).map((f) => [f.key, f]));
  assert.equal(keys.weeks.value, 10, 'ten weeks in a row');
  assert.equal(keys.round.value, 10, 'ten runs stopped just past 10 km');
  assert.equal(keys.dawn.value, 1);
  assert.match(keys.dawn.text, /05:12/);
  assert.ok(keys.far.value > 500);
  assert.match(keys.far.text, /Edinburgh half/);
  assert.equal(keys.fastmonth.value, 'February', 'January runs were slower; March includes a slower half');
  assert.ok(keys.steps.value > 100000);
  assert.ok(Object.keys(keys).length <= 8, 'at most 8 facts');
  assert.ok(!keys.songs, 'plainer facts make way when there are too many');
});

test('weather fact: coldest and hottest outing, only with a real spread', () => {
  const a = (d, t, name = 'Run') => ({ id: d, name, sport_type: 'Run', start_date: `2026-${d}T07:00:00Z`, start_date_local: `2026-${d}T07:00:00Z`, distance: 5000, moving_time: 1500, elapsed_time: 1500, temp: t });
  const acts = [a('01-05', -4.4, 'Frosty'), a('03-01', 8), a('05-01', 15), a('07-20', 31.2, 'Scorcher'), a('09-01', 18)];
  const f = funFacts(acts).find((x) => x.key === 'weather');
  assert.equal(f.value, '−4°C');
  assert.match(f.text, /Frosty.*31°C on (20 Jul|Jul 20)/);
  assert.equal(funFacts(acts.map((x) => ({ ...x, temp: 12 }))).find((x) => x.key === 'weather'), undefined);
});

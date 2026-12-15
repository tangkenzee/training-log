import { test } from 'node:test';
import assert from 'node:assert/strict';
import { riegel, predict } from '../src/lib/predict.js';

const run = (day, km, sec, extra = {}) => ({ id: day + km, sport_type: 'Run', start_date: `${day}T07:00:00Z`, start_date_local: `${day}T07:00:00Z`, distance: km * 1000, moving_time: sec, ...extra });

test('Riegel: a 25:00 5K predicts about 52:07 for 10K and 1:55:00 for a half', () => {
  assert.equal(Math.round(riegel(1500, 5, 10)), 3127);
  assert.ok(Math.abs(riegel(1500, 5, 21.0975) - 6900) < 15);
  assert.equal(riegel(1500, 5, 5), 1500, 'same distance, same time');
});

test('uses the fastest recent prediction, ignores old, short, glitchy and too-short-to-stretch runs', () => {
  const acts = [
    run('2026-11-20', 5, 1500),                  // 25:00 5K
    run('2026-11-25', 10, 3300),                 // easy 10K: predicts a slower 5K
    run('2026-08-01', 5, 1200),                  // fast, but older than 12 weeks
    run('2026-11-30', 2, 400),                   // too short to count
    run('2026-12-01', 6, 600),                   // 1:40/km: a GPS glitch
    { ...run('2026-12-02', 5, 1000), sport_type: 'Ride' },
  ];
  const p5 = predict(5, acts, '2026-12-14');
  assert.equal(p5.time, 1500);
  assert.equal(p5.from.id, '2026-11-205');
  const p10 = predict(10, acts, '2026-12-14');
  assert.equal(Math.round(p10.time), 3127, 'the 5K beats the easy 10K');
  assert.equal(predict(42.195, acts, '2026-12-14')?.from.distance, undefined, 'a 10K cannot stretch to a marathon');
  assert.equal(predict(42.195, [...acts, run('2026-12-10', 12, 3900)], '2026-12-14').from.distance, 12000);
  assert.equal(predict(5, [], '2026-12-14'), null);
});

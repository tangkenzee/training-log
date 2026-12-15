import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { parseCsv, parseStravaDate, buildActivities, parseFit } from '../src/lib/archive.js';
import { mergeActivities } from '../src/lib/merge.js';
import { decode } from '../src/lib/polyline.js';
import { makeArchive } from './fixtures.mjs';

test('CSV parser handles quotes, escaped quotes and commas', () => {
  assert.deepEqual(parseCsv('a,b\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
});

test('Strava export dates (UTC) in both locales', () => {
  assert.equal(parseStravaDate('Nov 2, 2026, 8:30:00 PM'), Date.UTC(2026, 10, 2, 20, 30));
  assert.equal(parseStravaDate('2 Nov 2026, 20:30:00'), Date.UTC(2026, 10, 2, 20, 30));
  assert.equal(parseStravaDate('Jan 1, 2026, 12:05:00 AM'), Date.UTC(2026, 0, 1, 0, 5));
});

test('builds activities from an export: CSV metrics win, GPX/TCX(.gz) give routes + HR', async () => {
  const files = unzipSync(makeArchive());
  const res = await buildActivities(strFromU8(files['activities.csv']), (p) => files[p]);
  assert.equal(res.activities.length, 4);
  assert.equal(res.withGps, 3);
  assert.equal(res.failed, 0);
  const [run, tempo, watch, gym] = res.activities;
  // FIT: blank CSV metrics, so everything comes from the file (300 pts × ~11 m ≈ 3.3 km, 5 s apart).
  assert.equal(watch.id, '444');
  assert.ok(Math.abs(watch.distance - 3325) < 60, `fit distance ${watch.distance}`);
  assert.ok(Math.abs(watch.moving_time - 1495) < 10, `fit moving ${watch.moving_time}`);
  assert.ok(watch.average_heartrate >= 150 && watch.average_heartrate <= 155);
  assert.ok(watch.total_elevation_gain > 0);
  assert.equal(decode(watch.polyline)[0][0].toFixed(3), '-33.900');
  assert.equal(run.id, '111');
  assert.equal(run.distance, 5013); // metres column, not the km one
  assert.equal(run.moving_time, 1200);
  assert.equal(run.gear, 'Pegasus 40, blue');
  assert.equal(tempo.gear, null);
  assert.equal(run.temp, -2.5);
  assert.equal(tempo.temp, null);
  assert.equal(run.average_heartrate, 150.5);
  assert.equal(run.start_date, '2026-11-02T20:30:00Z');
  assert.ok(decode(run.polyline).length > 100);
  assert.equal(tempo.sport_type, 'Run');
  assert.ok(tempo.average_heartrate > 140, 'HR from TCX when CSV is blank');
  assert.ok(tempo.polyline);
  assert.equal(gym.sport_type, 'WeightTraining');
  assert.equal(gym.polyline, null);
});

test('merge: same id updates, same start time from another source is skipped', () => {
  const a = { id: '111', source: 'strava-archive', start_date: '2026-11-02T20:30:00Z', distance: 5000, feedback: { headline: 'x' } };
  const dupe = { id: 'icu_9', source: 'intervals', start_date: '2026-11-02T20:31:10Z', distance: 5050 };
  const fresh = { id: 'icu_10', source: 'intervals', start_date: '2026-11-09T20:30:00Z', distance: 8000 };
  const updated = { ...a, name: 'renamed', feedback: undefined };
  const r = mergeActivities([a], [dupe, fresh, updated]);
  assert.equal(r.duplicates, 1);
  assert.deepEqual(r.newIds, ['icu_10']);
  assert.equal(r.all.length, 2);
  assert.equal(r.all[0].name, 'renamed');
  assert.equal(r.all[0].feedback.headline, 'x', 'feedback kept on update');
});

test('FIT parser fails cleanly on garbage', async () => {
  await assert.rejects(() => parseFit(new Uint8Array([1, 2, 3, 4])));
});

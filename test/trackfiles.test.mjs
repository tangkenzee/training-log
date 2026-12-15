import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync, strToU8, unzipSync, strFromU8 } from 'fflate';
import { buildFromTrackFiles, buildActivities, TRACK_FILE } from '../src/lib/archive.js';
import { mergeActivities } from '../src/lib/merge.js';
import { fit, gpx, makeArchive } from './fixtures.mjs';

const pts = (startMs, n) => Array.from({ length: n }, (_, i) => ({ lat: 51.5 + i * 0.0001, lng: -0.1, t: new Date(startMs + i * 5000).toISOString(), ele: 10, hr: 150 }));

test('single watch files become activities', async () => {
  const t = Date.UTC(2026, 11, 1, 7, 0, 0);
  const g = gpx(pts(t, 200)).replace('<trk>', '<trk><type>running</type>');
  const res = await buildFromTrackFiles([
    { name: 'coros.fit', bytes: fit(Date.UTC(2026, 11, 2, 18, 0, 0)) },
    { name: 'walk.gpx.gz', bytes: gzipSync(strToU8(g)) },
    { name: 'broken.fit', bytes: new Uint8Array([1, 2, 3]) },
  ]);
  assert.equal(res.failed, 1);
  assert.equal(res.withGps, 2);
  const [f, w] = res.activities;
  assert.equal(f.id, `file_${Date.UTC(2026, 11, 2, 18, 0, 0) / 1000}`);
  assert.equal(f.sport_type, 'Run');
  assert.equal(f.source, 'file');
  assert.ok(f.distance > 3000 && f.distance < 3500, `fit distance ${f.distance}`);
  assert.ok(f.moving_time > 1400);
  assert.match(f.name, /run$/);
  assert.equal(w.sport_type, 'Run');
  assert.equal(w.start_date, '2026-12-01T07:00:00Z');
  assert.ok(w.distance > 2000);
});

test('a watch file already in the Strava export is not added twice', async () => {
  const files = unzipSync(makeArchive());
  const { activities } = await buildActivities(strFromU8(files['activities.csv']), (p) => files[p]);
  const res = await buildFromTrackFiles([{ name: 'same.fit', bytes: fit(Date.UTC(2026, 10, 6, 19, 0, 0)) }]);
  const m = mergeActivities(activities, res.activities);
  assert.equal(m.newIds.length, 0);
  assert.equal(m.duplicates, 1);
  const again = mergeActivities(m.all, res.activities);
  assert.equal(again.all.length, activities.length);
});

test('which names count as activity files', () => {
  for (const n of ['a.fit', 'B.GPX', 'c.tcx.gz', 'd.fit.gz']) assert.ok(TRACK_FILE.test(n), n);
  for (const n of ['export.zip', 'backup.json', 'fit.txt']) assert.ok(!TRACK_FILE.test(n), n);
});

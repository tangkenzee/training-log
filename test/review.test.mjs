import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yearReview, routeArt, yearsWithData } from '../src/lib/review.js';
import { encode } from '../src/lib/polyline.js';

const run = (id, day, km, hour = 7, extra = {}) => ({
  id, sport_type: 'Run', start_date: `${day}T${String(hour).padStart(2, '0')}:00:00Z`, start_date_local: `${day}T${String(hour).padStart(2, '0')}:00:00Z`,
  distance: km * 1000, moving_time: km * 330, total_elevation_gain: 10 * km, ...extra,
});

test('year review: totals, streaks, best month, rhythm, comparison', () => {
  const acts = [
    run('a', '2026-03-01', 5), run('b', '2026-03-02', 10), run('c', '2026-03-03', 8, 18),
    run('d', '2026-03-10', 21.1), run('e', '2026-07-04', 6, 6),
    { id: 'r', sport_type: 'Ride', start_date: '2026-07-05T08:00:00Z', start_date_local: '2026-07-05T08:00:00Z', distance: 40000, moving_time: 5400 },
    run('p1', '2025-05-01', 5), run('p2', '2025-05-03', 5),
    run('g', '2026-08-01', 1.1, 7, { moving_time: 120 }), // GPS glitch
  ];
  const r = yearReview(acts, '2026', 'Run');
  assert.equal(r.totals.count, 6);
  assert.equal(Math.round(r.totals.distance), 51200);
  assert.equal(r.streak.len, 3);
  assert.equal(r.streak.start, '2026-03-01');
  assert.equal(r.bestMonth.month, 2);
  assert.equal(r.activeDays, 6);
  assert.ok(r.rhythm.early > 0.8);
  assert.equal(r.prev.count, 2);
  assert.equal(r.prevToDate.count, 2, 'no cutoff → full year');
  assert.equal(yearReview(acts, '2026', 'Run', { asOf: '2026-05-02' }).prevToDate.count, 1, 'same-date comparison');
  assert.equal(r.highlights.longest.id, 'd');
  assert.notEqual(r.highlights.fastest5k?.id, 'g', 'glitch excluded from fastest');
  assert.equal(r.mix.length, 2);
  assert.equal(r.longestBreak.start, '2026-03-11'); // 10 Mar → 4 Jul
  assert.deepEqual(yearsWithData(acts), ['2026', '2025']);
  assert.equal(yearReview(acts, '2026', 'All').totals.count, 7);
});

test('route art projects into the requested box', () => {
  const pts = [[-33.9, 151.2], [-33.91, 151.21], [-33.92, 151.2]];
  const art = routeArt([{ polyline: encode(pts) }], 300, 10);
  assert.equal(art.paths.length, 1);
  assert.ok(art.width <= 300 && art.height <= 300);
  const nums = art.paths[0].match(/-?\d+(\.\d+)?/g).map(Number);
  assert.ok(nums.every((n) => n >= 0 && n <= 300), art.paths[0]);
});

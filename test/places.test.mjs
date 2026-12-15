import { test } from 'node:test';
import assert from 'node:assert/strict';
import { favouriteSpots, goToRoutes, metres } from '../src/lib/places.js';
import { locate, inMultiPolygon, flag } from '../src/lib/geo.js';
import { applyFilters, DEFAULT_FILTERS, activeCount, totalsOf, typeOptions, periodOptions } from '../src/lib/filters.js';
import { encode } from '../src/lib/polyline.js';

// A ~2.5 km square loop around a park, starting at its south-west corner.
const C = [-33.9, 151.23];
const square = (laps, off = 0) => {
  const d = 0.0055;
  const corners = [[0, 0], [d, 0], [d, d], [0, d]];
  const pts = [];
  for (let l = 0; l < laps; l++) for (const [a, b] of corners) pts.push([C[0] + a + off, C[1] + b]);
  pts.push([C[0] + off, C[1]]);
  return pts;
};
let n = 0;
const act = (pts, extra = {}) => {
  const id = `a${++n}`;
  let dist = 0;
  for (let i = 1; i < pts.length; i++) dist += metres(pts[i - 1], pts[i]);
  return { id, name: `Run ${id}`, sport_type: 'Run', start_date: `2026-03-${String(n).padStart(2, '0')}T07:00:00Z`, start_date_local: `2026-03-${String(n).padStart(2, '0')}T07:00:00Z`, distance: dist, moving_time: dist * 0.33, polyline: encode(pts), ...extra };
};

test('favourite spots count every lap as a pass', () => {
  const acts = [act(square(3)), act(square(1)), act(square(1))];
  const [top] = favouriteSpots(acts);
  assert.ok(top, 'found a spot');
  assert.equal(top.acts, 3);
  assert.equal(top.most, 3, '3 laps in the first run');
  assert.equal(top.passes, 5);
  assert.equal(top.mostAct.id, acts[0].id);
});

test('go-to routes group the same loop, not different lap counts', () => {
  const acts = [act(square(1)), act(square(1)), act(square(1)), act(square(2)), act(square(1, 0.05))];
  const routes = goToRoutes(acts);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].count, 3);
});

test('geo: point in polygon with holes, and the coastline fallback', () => {
  const box = [[[[150, -35], [152, -35], [152, -33], [150, -33], [150, -35]], [[150.9, -34.1], [151.1, -34.1], [151.1, -33.9], [150.9, -33.9], [150.9, -34.1]]]];
  assert.equal(inMultiPolygon([-34.5, 151], box), true);
  assert.equal(inMultiPolygon([-34.0, 151], box), false, 'inside the hole');
  const countries = [{ c: 'AU', n: 'Australia', b: [[149, -36, 153, -32]] }];
  const admin = new Map([['AU', [{ n: 'New South Wales', t: 'State', b: [150, -35, 152, -33], g: box }]]]);
  assert.equal(locate([-34.5, 151], countries, admin).state, 'New South Wales');
  assert.equal(locate([-34.5, 152.05], countries, admin)?.state, 'New South Wales', 'just offshore snaps to the coast');
  assert.equal(locate([-34.5, 152.5], countries, admin), null);
  assert.equal(flag('au'), '🇦🇺');
});

test('activity filters: type, period, distance, feedback, search, sort', () => {
  const mk = (id, day, km, type = 'Run', fb = []) => ({ id, name: `${type} ${id}`, sport_type: type, start_date: `${day}T07:00:00Z`, start_date_local: `${day}T07:00:00Z`, distance: km * 1000, moving_time: km * 330, total_elevation_gain: km, feedback: { items: fb.map((kind) => ({ kind })) } });
  const acts = [
    mk('a', '2026-12-10', 5.5, 'Run', ['pr']),
    { ...mk('b', '2026-11-01', 12), gear: 'Nike Pegasus 40' },
    mk('c', '2025-06-01', 22, 'Run', ['warn']),
    mk('d', '2026-12-12', 8, 'Hike'),
    mk('e', '2026-12-13', 3, 'Ride'),
  ];
  const today = '2026-12-14';
  const ids = (f) => applyFilters(acts, { ...DEFAULT_FILTERS, ...f }, { today, newIds: new Set(['e']) }).map((a) => a.id);
  assert.deepEqual(ids({}), ['e', 'd', 'a', 'b', 'c']);
  assert.deepEqual(ids({ type: 'Run' }), ['a', 'b', 'c']);
  assert.deepEqual(ids({ type: 'Walk' }), ['d']);
  assert.deepEqual(ids({ period: 'd7' }), ['e', 'd', 'a']);
  assert.deepEqual(ids({ period: '2025' }), ['c']);
  assert.deepEqual(ids({ dist: '5-10' }), ['d', 'a']);
  assert.deepEqual(ids({ dist: '21+' }), ['c']);
  assert.deepEqual(ids({ fb: 'pr' }), ['a']);
  assert.deepEqual(ids({ fb: 'new' }), ['e']);
  assert.deepEqual(ids({ q: 'hike' }), ['d']);
  assert.deepEqual(ids({ q: 'pegasus' }), ['b']);
  assert.deepEqual(ids({ sort: 'dist' }), ['c', 'b', 'd', 'a', 'e']);
  assert.equal(activeCount({ ...DEFAULT_FILTERS, type: 'Run', q: 'x', sort: 'dist' }), 2);
  assert.equal(totalsOf(acts).distance, 50500);
  assert.deepEqual(typeOptions(acts).map((t) => t.value), ['Run', 'Walk', 'Ride']);
  assert.deepEqual(periodOptions(acts).slice(-2).map(([v]) => v), ['2026', '2025']);
});

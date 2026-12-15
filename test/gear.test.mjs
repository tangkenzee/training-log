import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gearSummary, wear, SHOE_LIMIT } from '../src/lib/gear.js';
import { cleanGearPref, gearId, cleanActivity } from '../src/lib/sanitize.js';

const act = (day, type, km, gear) => ({ id: day + type + km, sport_type: type, start_date: `${day}T07:00:00Z`, distance: km * 1000, gear });

test('sums each piece of gear and tells shoes from bikes', () => {
  const acts = [act('2026-01-02', 'Run', 10, 'Pegasus 40'), act('2026-03-02', 'Run', 5, 'Pegasus 40'), act('2026-02-01', 'Hike', 8, 'Pegasus 40'),
    act('2026-02-03', 'Ride', 60, 'Canyon'), act('2026-02-04', 'Run', 7, null)];
  const [shoe, bike] = gearSummary(acts, [{ id: gearId('Canyon'), name: 'Canyon', limit_km: null, retired: true }]);
  assert.equal(shoe.name, 'Pegasus 40'); assert.equal(shoe.km, 23); assert.equal(shoe.count, 3);
  assert.equal(shoe.kind, 'Run'); assert.equal(shoe.isShoe, true); assert.equal(shoe.limit, SHOE_LIMIT);
  assert.equal(shoe.first, '2026-01-02T07:00:00Z'); assert.equal(shoe.last, '2026-03-02T07:00:00Z');
  assert.equal(bike.kind, 'Ride'); assert.equal(bike.isShoe, false); assert.equal(bike.limit, null); assert.equal(bike.retired, true);
  assert.equal(gearSummary(acts)[0].name, 'Pegasus 40', 'newest-used first');
});

test('wear levels', () => {
  assert.equal(wear({ km: 100, limit: 700 }), 'ok');
  assert.equal(wear({ km: 640, limit: 700 }), 'soon');
  assert.equal(wear({ km: 700, limit: 700 }), 'done');
  assert.equal(wear({ km: 9000, limit: null }), 'ok');
});

test('gear names and settings are cleaned', () => {
  assert.equal(gearId('  Nike Pegasus 40 (blue) '), 'gear_nike-pegasus-40-blue');
  assert.deepEqual(cleanGearPref({ name: 'Nike <b>', limit_km: '800', retired: 'yes' }), { id: 'gear_nike-b', name: 'Nike <b>', limit_km: 800, retired: false });
  assert.equal(cleanGearPref({ name: '  ' }), null);
  assert.equal(cleanActivity({ start_date: '2026-01-01T00:00:00Z', gear: '   ' }).gear, null);
  assert.equal(cleanActivity({ start_date: '2026-01-01T00:00:00Z', gear: 42 }).gear, null);
});

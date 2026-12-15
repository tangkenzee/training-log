// Pure filtering / sorting for the Activities list (kept DOM-free so it can be tested).
import { localDate, addDays } from './dates.js';
import { groupOf, typeOf } from './activity-types.js';
import { plausibleRun } from './feedback.js';

export const DEFAULT_FILTERS = { q: '', type: 'all', period: 'all', dist: 'any', fb: 'all', sort: 'new' };

export const TYPE_LABEL = { Run: 'Runs', Walk: 'Hikes & walks', Ride: 'Rides', Other: 'Other' };

export const DIST = {
  any: { label: 'Any distance', min: 0, max: Infinity },
  lt5: { label: 'Under 5 km', min: 0, max: 5000 },
  '5-10': { label: '5–10 km', min: 5000, max: 10000 },
  '10-21': { label: '10–21 km', min: 10000, max: 21000 },
  '21+': { label: 'Half marathon +', min: 21000, max: Infinity },
};

export const FEEDBACK = { all: 'Any feedback', pr: 'Records & milestones', warn: 'Cautions', good: 'Positives', new: 'New (last 3 days)' };

export const SORTS = {
  new: 'Newest first',
  old: 'Oldest first',
  dist: 'Longest distance',
  time: 'Longest time',
  pace: 'Fastest pace',
  climb: 'Most climbing',
};

const RELATIVE = { d7: ['Last 7 days', 7], d30: ['Last 30 days', 30], d90: ['Last 3 months', 91], d365: ['Last 12 months', 365] };

/** Period options for a dataset: relative windows plus each year that has data. */
export function periodOptions(acts) {
  const years = [...new Set(acts.map((a) => localDate(a).slice(0, 4)))].sort().reverse();
  return [['all', 'All time'], ...Object.entries(RELATIVE).map(([k, [l]]) => [k, l]), ...years.map((y) => [y, y])];
}

/** Types present in the data, in a fixed order, with counts. */
export function typeOptions(acts) {
  const counts = {};
  for (const a of acts) counts[groupOf(a)] = (counts[groupOf(a)] || 0) + 1;
  return ['Run', 'Walk', 'Ride', 'Other'].filter((g) => counts[g]).map((g) => ({ value: g, label: TYPE_LABEL[g], count: counts[g] }));
}

function inPeriod(a, period, today) {
  if (period === 'all') return true;
  const d = localDate(a);
  if (RELATIVE[period]) return d > addDays(today, -RELATIVE[period][1]) && d <= today;
  return d.startsWith(period);
}

const paceKey = (a) => (a.distance > 0 && (groupOf(a) !== 'Run' || plausibleRun(a)) ? a.moving_time / a.distance : Infinity);

const SORTERS = {
  new: (a, b) => b.start_date.localeCompare(a.start_date),
  old: (a, b) => a.start_date.localeCompare(b.start_date),
  dist: (a, b) => (b.distance || 0) - (a.distance || 0),
  time: (a, b) => (b.moving_time || 0) - (a.moving_time || 0),
  pace: (a, b) => paceKey(a) - paceKey(b),
  climb: (a, b) => (b.total_elevation_gain || 0) - (a.total_elevation_gain || 0),
};

/**
 * @param acts     all activities
 * @param f        filter state (see DEFAULT_FILTERS)
 * @param opts     { today: 'YYYY-MM-DD', newIds: Set }
 */
export function applyFilters(acts, f, { today, newIds = new Set() } = {}) {
  const q = f.q.trim().toLowerCase();
  const dist = DIST[f.dist] || DIST.any;
  return acts
    .filter((a) => f.type === 'all' || groupOf(a) === f.type)
    .filter((a) => inPeriod(a, f.period, today))
    .filter((a) => f.dist === 'any' || ((a.distance || 0) >= dist.min && (a.distance || 0) < dist.max))
    .filter((a) => {
      if (f.fb === 'all') return true;
      if (f.fb === 'new') return newIds.has(a.id);
      return a.feedback?.items?.some((i) => i.kind === f.fb);
    })
    .filter((a) => !q || a.name.toLowerCase().includes(q) || typeOf(a).toLowerCase().includes(q) || (a.gear || '').toLowerCase().includes(q))
    .sort(SORTERS[f.sort] || SORTERS.new);
}

/** How many filters differ from the defaults (search and sort excluded). */
export const activeCount = (f) => ['type', 'period', 'dist', 'fb'].filter((k) => f[k] !== DEFAULT_FILTERS[k]).length + (f.q.trim() ? 1 : 0);

export function totalsOf(list) {
  return list.reduce(
    (t, a) => ({ count: t.count + 1, distance: t.distance + (a.distance || 0), time: t.time + (a.moving_time || 0), elevation: t.elevation + (a.total_elevation_gain || 0) }),
    { count: 0, distance: 0, time: 0, elevation: 0 },
  );
}

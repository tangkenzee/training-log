// Shoes and bikes, from the "Activity Gear" column of the Strava export.
import { gearId } from './sanitize.js';
import { groupOf } from './activity-types.js';

/** Most running shoes are good for 500–800 km; past this we suggest a look at the soles. */
export const SHOE_LIMIT = 700;

/**
 * One entry per piece of gear: distance, use count, first/last use, and its settings.
 * `kind` is the sport it's mostly used for, so a bike isn't treated like a shoe.
 * Newest-used first.
 */
export function gearSummary(acts, prefs = []) {
  const by = new Map();
  for (const a of acts) {
    if (!a.gear) continue;
    const id = gearId(a.gear);
    let g = by.get(id);
    if (!g) by.set(id, (g = { id, name: a.gear, km: 0, count: 0, first: a.start_date, last: a.start_date, uses: {} }));
    g.km += (a.distance || 0) / 1000;
    g.count++;
    if (a.start_date < g.first) g.first = a.start_date;
    if (a.start_date > g.last) g.last = a.start_date;
    const grp = groupOf(a);
    g.uses[grp] = (g.uses[grp] || 0) + 1;
  }
  const pref = new Map(prefs.map((p) => [p.id, p]));
  return [...by.values()].map(({ uses, ...g }) => {
    const kind = Object.entries(uses).sort((a, b) => b[1] - a[1])[0][0];
    const p = pref.get(g.id);
    const isShoe = kind !== 'Ride';
    return { ...g, kind, isShoe, limit: p?.limit_km || (isShoe ? SHOE_LIMIT : null), customLimit: !!p?.limit_km, retired: !!p?.retired };
  }).sort((a, b) => b.last.localeCompare(a.last));
}

/** How worn it is: 'ok', 'soon' (90% of its limit) or 'done'. */
export function wear(g) {
  if (!g.limit) return 'ok';
  return g.km >= g.limit ? 'done' : g.km >= g.limit * 0.9 ? 'soon' : 'ok';
}

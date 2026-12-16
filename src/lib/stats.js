import { addDays, localDate, weekStart, today } from './dates.js';
import { groupOf } from './activity-types.js';
import { paceOf } from './format.js';

export const filterGroup = (acts, group) => (group === 'All' ? acts : acts.filter((a) => groupOf(a) === group));

export function sumDist(acts) { return acts.reduce((s, a) => s + a.distance, 0); }

export function inRange(acts, from, to) {
  return acts.filter((a) => { const d = localDate(a); return d >= from && d <= to; });
}

/** Weekly totals for the last n weeks (oldest first), including empty weeks. */
export function weeklyTotals(acts, n, day = today()) {
  const thisWeek = weekStart(day);
  const weeks = [];
  for (let i = n - 1; i >= 0; i--) weeks.push({ week: addDays(thisWeek, -7 * i), distance: 0, time: 0, count: 0, elev: 0 });
  const idx = new Map(weeks.map((w) => [w.week, w]));
  for (const a of acts) {
    const w = idx.get(weekStart(localDate(a)));
    if (w) { w.distance += a.distance; w.time += a.moving_time; w.count++; w.elev += a.total_elevation_gain || 0; }
  }
  return weeks;
}

export function monthlyTotals(acts, year) {
  const months = Array.from({ length: 12 }, () => ({ distance: 0, count: 0 }));
  for (const a of acts) {
    const d = localDate(a);
    if (d.startsWith(String(year))) { const m = Number(d.slice(5, 7)) - 1; months[m].distance += a.distance; months[m].count++; }
  }
  return months;
}

export function rollingMedian(values, window) {
  return values.map((_, i) => {
    const s = values.slice(Math.max(0, i - window + 1), i + 1).filter(Number.isFinite).sort((a, b) => a - b);
    if (!s.length) return null;
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  });
}

export function personalBests(runs) {
  const best = (arr, f, cmp) => arr.reduce((b, a) => (b == null || cmp(f(a), f(b)) ? a : b), null);
  const out = [];
  const longest = best(runs, (a) => a.distance, (x, y) => x > y);
  if (longest) out.push({ label: 'Longest run', act: longest, value: 'distance' });
  for (const [km, label] of [[5, '5K'], [10, '10K'], [21.0975, 'Half marathon'], [42.195, 'Marathon']]) {
    const q = runs.filter((a) => a.distance >= km * 980);
    const f = best(q, paceOf, (x, y) => x < y);
    if (f) out.push({ label: `Fastest ${label}+ (avg pace)`, act: f, value: 'pace', est: paceOf(f) * km });
  }
  const climb = best(runs, (a) => a.total_elevation_gain || 0, (x, y) => x > y);
  if (climb?.total_elevation_gain) out.push({ label: 'Most climbing', act: climb, value: 'elev' });
  return out;
}

export function biggestWeek(acts) {
  const m = new Map();
  for (const a of acts) { const w = weekStart(localDate(a)); m.set(w, (m.get(w) || 0) + a.distance); }
  let best = null;
  for (const [w, d] of m) if (!best || d > best.distance) best = { week: w, distance: d };
  return best;
}

// Weeks in a row (Mon–Sun) with at least one activity. This week counts once
// it has one; until then the streak is still alive from last week.
export function weekStreak(acts, day) {
  const weeks = new Set(acts.map((a) => weekStart(localDate(a))));
  let wk = weekStart(day);
  if (!weeks.has(wk)) wk = addDays(wk, -7);
  let n = 0;
  while (weeks.has(wk)) { n++; wk = addDays(wk, -7); }
  return n;
}

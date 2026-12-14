// Computations for the "Year in review" page. Pure functions (no DOM) so they're testable.
import { localDate, addDays, daysBetween, weekStart } from './dates.js';
import { groupOf, isRun } from './activity-types.js';
import { paceOf } from './format.js';
import { plausibleRun } from './feedback.js';
import { decode } from './polyline.js';

const median = (xs) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const maxBy = (arr, f) => arr.reduce((b, a) => (b == null || f(a) > f(b) ? a : b), null);
const minBy = (arr, f) => arr.reduce((b, a) => (b == null || f(a) < f(b) ? a : b), null);
const hourOf = (a) => Number((a.start_date_local || a.start_date).slice(11, 13));

export function yearsWithData(acts) {
  return [...new Set(acts.map((a) => localDate(a).slice(0, 4)))].sort().reverse();
}

/** Which activities a review covers: 'Run' or 'All'. */
export const focusFilter = (focus) => (a) => focus === 'All' || groupOf(a) === focus;

function streaks(days) {
  const sorted = [...days].sort();
  let best = { len: 0 }, cur = null;
  let gap = { len: 0 };
  for (let i = 0; i < sorted.length; i++) {
    if (cur && daysBetween(sorted[i - 1], sorted[i]) === 1) cur.len++, (cur.end = sorted[i]);
    else {
      if (i > 0) { const g = daysBetween(sorted[i - 1], sorted[i]) - 1; if (g > gap.len) gap = { len: g, start: addDays(sorted[i - 1], 1), end: addDays(sorted[i], -1) }; }
      cur = { len: 1, start: sorted[i], end: sorted[i] };
    }
    if (cur.len > best.len) best = { ...cur };
  }
  return { longest: best, longestBreak: gap };
}

/** Group start points into ~25 km cells ("areas"); returns areas sorted by count. */
export function areasOf(acts) {
  const cells = new Map();
  for (const a of acts) {
    const p = a.start_latlng || (a.polyline ? decode(a.polyline)[0] : null);
    if (!p) continue;
    const key = `${Math.round(p[0] * 4)}:${Math.round(p[1] * 4)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(a);
  }
  return [...cells.values()].sort((a, b) => b.length - a.length);
}

/**
 * @param all   every activity (any year), sorted or not
 * @param year  '2026'
 * @param focus 'Run' | 'All'
 */
export function yearReview(all, year, focus = 'Run', { asOf } = {}) {
  const inYear = (y) => all.filter((a) => localDate(a).startsWith(String(y)));
  const yearAll = inYear(year);
  const f = focusFilter(focus);
  const acts = yearAll.filter(f).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const prevActs = inYear(Number(year) - 1).filter(f);
  const runsOk = acts.filter((a) => isRun(a) && plausibleRun(a));

  const sum = (xs, k) => xs.reduce((s, a) => s + (a[k] || 0), 0);
  const totals = {
    distance: sum(acts, 'distance'),
    time: sum(acts, 'moving_time'),
    elevation: sum(acts, 'total_elevation_gain'),
    count: acts.length,
  };
  const totalsOf = (xs) => ({ distance: sum(xs, 'distance'), time: sum(xs, 'moving_time'), elevation: sum(xs, 'total_elevation_gain'), count: xs.length });
  const prev = totalsOf(prevActs);
  // For a year still in progress, compare against last year up to the same calendar day.
  const cut = asOf && asOf.startsWith(String(year)) ? asOf.slice(5) : null;
  const prevToDate = cut ? totalsOf(prevActs.filter((a) => localDate(a).slice(5) <= cut)) : prev;

  // Daily totals for the calendar
  const daily = new Map();
  for (const a of acts) { const d = localDate(a); daily.set(d, (daily.get(d) || 0) + a.distance); }
  const { longest: streak, longestBreak } = streaks(daily.keys());

  // Months
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i, distance: 0, count: 0, time: 0 }));
  for (const a of acts) { const m = Number(localDate(a).slice(5, 7)) - 1; months[m].distance += a.distance; months[m].count++; months[m].time += a.moving_time; }
  const bestMonth = maxBy(months, (m) => m.distance);

  // Weeks
  const weeks = new Map();
  for (const a of acts) { const w = weekStart(localDate(a)); weeks.set(w, (weeks.get(w) || 0) + a.distance); }
  const bw = [...weeks.entries()].reduce((b, e) => (!b || e[1] > b[1] ? e : b), null);

  // Rhythm
  const hours = Array(24).fill(0);
  const dows = Array(7).fill(0);
  for (const a of acts) { hours[hourOf(a)]++; dows[(new Date(localDate(a)).getUTCDay() + 6) % 7]++; }
  const n = acts.length || 1;
  const early = acts.filter((a) => hourOf(a) < 9).length / n;
  const evening = acts.filter((a) => hourOf(a) >= 17).length / n;
  const earliest = minBy(acts, (a) => (a.start_date_local || '').slice(11, 19));
  const favDay = dows.indexOf(Math.max(...dows));

  // Highlights
  const highlights = {
    longest: maxBy(acts, (a) => a.distance),
    longestTime: maxBy(acts, (a) => a.moving_time),
    hilliest: maxBy(acts, (a) => a.total_elevation_gain || 0),
    fastest5k: minBy(runsOk.filter((a) => a.distance >= 4900), paceOf),
    biggestWeek: bw ? { week: bw[0], distance: bw[1] } : null,
  };
  const records = acts.reduce((s, a) => s + (a.feedback?.items || []).filter((i) => i.kind === 'pr').length, 0);

  // Pace (runs): this year vs last year, and per month
  const prevRunsOk = prevActs.filter((a) => isRun(a) && plausibleRun(a));
  const pace = { now: median(runsOk.map(paceOf)), prev: median(prevRunsOk.map(paceOf)) };
  const monthlyPace = months.map((_, i) => median(runsOk.filter((a) => Number(localDate(a).slice(5, 7)) - 1 === i).map(paceOf)));

  // Sports mix (always across all activities)
  const mix = new Map();
  for (const a of yearAll) { const g = groupOf(a); const m = mix.get(g) || { group: g, time: 0, count: 0, distance: 0 }; m.time += a.moving_time; m.count++; m.distance += a.distance; mix.set(g, m); }

  const areas = areasOf(acts);
  const km = totals.distance / 1000;
  return {
    year: String(year), focus, acts, totals, prev, prevToDate, daily, streak, longestBreak, months, bestMonth, highlights, records,
    activeDays: daily.size,
    rhythm: { hours, dows, early, evening, earliest, favDay },
    pace, monthlyPace,
    mix: [...mix.values()].sort((a, b) => b.time - a.time),
    areas: areas.length,
    topArea: areas[0] || [],
    equivalents: {
      marathons: km / 42.195,
      everests: totals.elevation / 8849,
      earthPct: km / 40075,
      days: totals.time / 86400,
    },
    first: acts[0] || null,
  };
}

/**
 * Project routes for "route art": equirectangular around the area's centre, fitted to a box.
 * @returns array of SVG path strings
 */
export function routeArt(acts, size = 600, pad = 20) {
  const lines = acts.filter((a) => a.polyline).map((a) => decode(a.polyline)).filter((p) => p.length > 1);
  if (!lines.length) return { paths: [], width: size, height: size };
  // Routes are already limited to one ~25 km area, so frame their full extent.
  let la0 = Infinity, la1 = -Infinity, ln0 = Infinity, ln1 = -Infinity;
  for (const pts of lines) for (const [la, ln] of pts) { if (la < la0) la0 = la; if (la > la1) la1 = la; if (ln < ln0) ln0 = ln; if (ln > ln1) ln1 = ln; }
  const k = Math.cos((((la0 + la1) / 2) * Math.PI) / 180);
  const w = Math.max(1e-6, (ln1 - ln0) * k), h = Math.max(1e-6, la1 - la0);
  const s = (size - pad * 2) / Math.max(w, h);
  const width = Math.round(w * s + pad * 2), height = Math.round(h * s + pad * 2);
  const paths = lines.map((pts) => pts.map(([la, ln], i) => `${i ? 'L' : 'M'}${(pad + (ln - ln0) * k * s).toFixed(1)},${(pad + (la1 - la) * s).toFixed(1)}`).join(''));
  return { paths, width, height };
}

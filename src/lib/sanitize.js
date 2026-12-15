// Everything that comes in from outside (a backup file, a shared plan file, the Google Drive
// file, IndexedDB) is reshaped here into plain, well-typed values before the app uses it.
// Pages escape text when they show it; this makes sure numbers are numbers, dates are dates
// and ids are ids, so a hand-edited file can't smuggle markup into the page.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
const ID = /^[\w.:-]{1,80}$/;
const FEEDBACK_KINDS = new Set(['pr', 'warn', 'good', 'info', 'summary']);

const str = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : v == null ? '' : String(v).slice(0, max));
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const optNum = (v) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const day = (v) => (typeof v === 'string' && DAY.test(v) ? v : null);
const stamp = (v) => (typeof v === 'string' && STAMP.test(v) ? v : null);
const id = (v, fallback) => (v != null && ID.test(String(v)) ? String(v) : fallback);
const httpsUrl = (v) => (typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/.test(v) ? v : undefined);
let seq = 0;
const freshId = (prefix) => `${prefix}_x${Date.now().toString(36)}${(seq++).toString(36)}`;

export function cleanActivity(a) {
  if (!a || typeof a !== 'object') return null;
  const start = stamp(a.start_date) || stamp(a.start_date_local);
  if (!start) return null;
  const out = {
    ...a,
    id: id(a.id, freshId('act')),
    name: str(a.name, 200),
    sport_type: str(a.sport_type || a.type || 'Workout', 40),
    start_date: start,
    start_date_local: stamp(a.start_date_local) || start,
    distance: num(a.distance), moving_time: num(a.moving_time), elapsed_time: num(a.elapsed_time),
    total_elevation_gain: num(a.total_elevation_gain),
    average_speed: num(a.average_speed), max_speed: num(a.max_speed),
    average_heartrate: optNum(a.average_heartrate), max_heartrate: optNum(a.max_heartrate),
    start_latlng: Array.isArray(a.start_latlng) && a.start_latlng.length === 2 && a.start_latlng.every((x) => Number.isFinite(Number(x))) ? a.start_latlng.map(Number) : null,
    polyline: typeof a.polyline === 'string' ? a.polyline : null,
    url: httpsUrl(a.url),
    source: str(a.source, 40),
    temp: optNum(a.temp) != null && Math.abs(optNum(a.temp)) <= 60 ? Math.round(optNum(a.temp) * 10) / 10 : null,
    gear: typeof a.gear === 'string' && a.gear.trim() ? a.gear.trim().slice(0, 80) : null,
  };
  delete out.type;
  if (a.feedback && typeof a.feedback === 'object') {
    out.feedback = {
      headline: str(a.feedback.headline, 200),
      ...(a.feedback.generated_at ? { generated_at: str(a.feedback.generated_at, 40) } : {}),
      items: (Array.isArray(a.feedback.items) ? a.feedback.items : [])
        .filter((i) => i && FEEDBACK_KINDS.has(i.kind))
        .map((i) => ({ kind: i.kind, title: str(i.title, 200), text: str(i.text, 1000) })),
    };
  } else delete out.feedback;
  return out;
}

export function cleanWorkout(w) {
  if (!w || !day(w.date)) return null;
  return { id: id(w.id, freshId('w')), date: w.date, type: str(w.type, 30).replace(/[^\w-]/g, ''), distance_km: num(w.distance_km), description: str(w.description, 500) };
}

export function cleanPlan(p) {
  if (!p || typeof p !== 'object') return null;
  const workouts = (Array.isArray(p.workouts) ? p.workouts : []).map(cleanWorkout).filter(Boolean);
  const dates = workouts.map((w) => w.date).sort();
  return {
    ...p,
    id: id(p.id, freshId('plan')),
    name: str(p.name, 100) || 'Imported plan',
    goal: str(p.goal, 20).replace(/[^\w-]/g, ''),
    notes: str(p.notes, 2000),
    start_date: day(p.start_date) || dates[0] || null,
    race_date: day(p.race_date) || dates.at(-1) || null,
    created_at: str(p.created_at, 40),
    workouts,
  };
}

export function cleanRace(r) {
  if (!r || typeof r !== 'object' || !day(r.date)) return null;
  const km = optNum(r.distance_km), goal = optNum(r.goal_time);
  return { id: id(r.id, freshId('race')), name: str(r.name, 80) || 'Race', date: r.date, distance_km: km > 0 ? km : null, goal_time: goal > 0 ? Math.round(goal) : null };
}

const GROUPS = new Set(['Run', 'Ride', 'Walk', 'All']);
export function cleanGoal(g) {
  if (!g || typeof g !== 'object') return null;
  const year = Math.round(num(g.year)), km = Math.round(num(g.km));
  if (year < 2000 || year > 2100 || !GROUPS.has(g.group) || km <= 0 || km > 100000) return null;
  return { id: `goal_${year}_${g.group}`, year, group: g.group, km };
}

export function cleanGearPref(g) {
  if (!g || typeof g !== 'object' || typeof g.name !== 'string' || !g.name.trim()) return null;
  const name = g.name.trim().slice(0, 80), km = Math.round(num(g.limit_km));
  return { id: gearId(name), name, limit_km: km > 0 && km <= 100000 ? km : null, retired: g.retired === true };
}
/** Stable id for a piece of gear, from its name as Strava has it. */
export const gearId = (name) => `gear_${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'x'}`;

const list = (xs, fn) => (Array.isArray(xs) ? xs.map(fn).filter(Boolean) : []);
export const cleanActivities = (xs) => list(xs, cleanActivity);
export const cleanPlans = (xs) => list(xs, cleanPlan);
export const cleanRaces = (xs) => list(xs, cleanRace);
export const cleanGoals = (xs) => list(xs, cleanGoal);
export const cleanGearPrefs = (xs) => list(xs, cleanGearPref);
const ids = (xs) => (Array.isArray(xs) ? xs.filter((x) => typeof x === 'string' && ID.test(x)) : []);

/** A whole saved dataset (Drive file, IndexedDB record or demo data). Unknown keys are kept as they are. */
export function cleanData(d) {
  if (!d || typeof d !== 'object') return {};
  return {
    ...d,
    activities: cleanActivities(d.activities),
    plans: cleanPlans(d.plans),
    races: cleanRaces(d.races),
    goals: cleanGoals(d.goals),
    gear: cleanGearPrefs(d.gear),
    meta: d.meta && typeof d.meta === 'object' ? d.meta : {},
    deleted_plans: ids(d.deleted_plans),
    deleted_races: ids(d.deleted_races),
    deleted_goals: ids(d.deleted_goals),
    deleted_gear: ids(d.deleted_gear),
  };
}

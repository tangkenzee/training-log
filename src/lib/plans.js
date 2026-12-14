import { addDays, daysBetween, localDate, parseDay, today as todayFn, weekStart } from './dates.js';
import { isRun } from './activity-types.js';

export const WORKOUT_TYPES = {
  easy: 'Easy',
  long: 'Long run',
  tempo: 'Tempo',
  intervals: 'Intervals',
  recovery: 'Recovery',
  race: 'Race',
  cross: 'Cross-training',
};

export const GOALS = {
  '5k': { label: '5K', km: 5, peakMin: 25, peakMult: 1.3, longCap: 12, taper: 1 },
  '10k': { label: '10K', km: 10, peakMin: 35, peakMult: 1.4, longCap: 18, taper: 1 },
  half: { label: 'Half marathon', km: 21.1, peakMin: 45, peakMult: 1.5, longCap: 22, taper: 2 },
  marathon: { label: 'Marathon', km: 42.2, peakMin: 60, peakMult: 1.6, longCap: 32, taper: 3 },
};

// Day offsets from Monday (0) for each runs-per-week template. 'q' = quality session.
const TEMPLATES = {
  3: [[1, 'q'], [3, 'easy'], [6, 'long']],
  4: [[1, 'q'], [2, 'easy'], [4, 'easy'], [6, 'long']],
  5: [[0, 'easy'], [1, 'q'], [3, 'easy'], [4, 'easy'], [6, 'long']],
  6: [[0, 'easy'], [1, 'q'], [2, 'easy'], [3, 'q2'], [5, 'easy'], [6, 'long']],
};

const round1 = (x) => Math.round(x * 2) / 2; // nearest 0.5 km

export function newId(prefix = 'p') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Build a progressive plan: ~10%/week build, a cutback every 4th week, then a taper.
 * opts: { name, goal, raceDate, startDate, weeklyKm, runsPerWeek, longRunDay: 'sat'|'sun' }
 */
export function generatePlan(opts) {
  const goal = GOALS[opts.goal] || GOALS['10k'];
  const runsPerWeek = Math.min(6, Math.max(3, Number(opts.runsPerWeek) || 4));
  const startWeek = weekStart(opts.startDate || todayFn());
  const raceWeek = weekStart(opts.raceDate);
  const nWeeks = Math.max(1, Math.floor(daysBetween(startWeek, raceWeek) / 7) + 1);
  const taper = Math.min(goal.taper, Math.max(0, nWeeks - 1));
  const buildWeeks = nWeeks - taper;
  const base = Math.max(10, Number(opts.weeklyKm) || 20);
  const peak = Math.max(base, Math.min(Math.max(goal.peakMin, base * goal.peakMult), base * 1.1 ** (buildWeeks * 0.75)));

  const volumes = [];
  for (let w = 0; w < buildWeeks; w++) {
    const progress = buildWeeks > 1 ? w / (buildWeeks - 1) : 1;
    let v = base + (peak - base) * progress;
    if ((w + 1) % 4 === 0 && w !== buildWeeks - 1) v *= 0.8; // cutback week
    volumes.push(v);
  }
  const taperFactors = [0.75, 0.6, 0.45].slice(-taper);
  taperFactors.forEach((f) => volumes.push(peak * f));

  const template = TEMPLATES[runsPerWeek];
  const swapWeekend = opts.longRunDay === 'sat';
  const workouts = [];
  let qualityToggle = 0;

  volumes.forEach((vol, w) => {
    const monday = addDays(startWeek, w * 7);
    const isRaceWeek = w === volumes.length - 1;
    const longKm = Math.min(goal.longCap, vol * (opts.goal === 'marathon' ? 0.35 : 0.3));
    const qualities = template.filter(([, t]) => t.startsWith('q')).length;
    const qKm = vol * 0.18;
    const easyCount = template.filter(([, t]) => t === 'easy').length;
    const easyKm = Math.max(3, (vol - longKm - qKm * qualities) / Math.max(1, easyCount));

    for (const [offset0, slot] of template) {
      let offset = offset0;
      if (swapWeekend && offset === 6) offset = 5;
      else if (swapWeekend && offset === 5) offset = 6;
      const date = addDays(monday, offset);
      if (date < (opts.startDate || startWeek)) continue;
      if (isRaceWeek && date > opts.raceDate) continue;

      if (isRaceWeek && date === opts.raceDate) continue; // race added below
      if (isRaceWeek) {
        workouts.push(mk(date, 'easy', Math.min(easyKm, 6), slot === 'q' ? 'Easy with 4×20s strides to stay sharp' : 'Short and relaxed'));
        continue;
      }
      if (slot === 'long') {
        workouts.push(mk(date, 'long', round1(longKm), 'Conversational pace. Practise fuelling on runs over 90 min.'));
      } else if (slot.startsWith('q')) {
        const tempo = qualityToggle++ % 2 === 0;
        const km = Math.max(5, round1(qKm));
        workouts.push(
          tempo
            ? mk(date, 'tempo', km, `2 km warm-up, ${Math.max(2, round1(km - 4))} km at comfortably-hard (threshold) pace, 2 km cool-down`)
            : mk(date, 'intervals', km, `Warm-up, ${Math.max(4, Math.round(km * 0.8))}×400–800 m at ${goal.label} pace with equal jog recovery, cool-down`),
        );
      } else {
        const strides = w % 2 === 1 && slot === 'easy';
        workouts.push(mk(date, 'easy', round1(easyKm), strides ? 'Easy, finish with 6×20s strides' : 'Easy, relaxed effort'));
      }
    }
  });
  workouts.push(mk(opts.raceDate, 'race', goal.km, `${goal.label} race day. Start conservatively, finish strong.`));
  workouts.sort((a, b) => a.date.localeCompare(b.date));

  return {
    id: newId('plan'),
    name: opts.name || `${goal.label} plan`,
    goal: opts.goal,
    race_date: opts.raceDate,
    start_date: opts.startDate || startWeek,
    notes: `Generated: ${runsPerWeek} runs/week, starting at ~${Math.round(base)} km/week, peak ~${Math.round(peak)} km/week.`,
    created_at: new Date().toISOString(),
    workouts,
  };

  function mk(date, type, distance_km, description) {
    return { id: newId('w'), date, type, distance_km: round1(distance_km), description };
  }
}

export function emptyPlan(name = 'New plan') {
  const start = todayFn();
  return { id: newId('plan'), name, goal: '', race_date: addDays(start, 56), start_date: start, notes: '', created_at: new Date().toISOString(), workouts: [] };
}

export function planRange(plan) {
  const dates = plan.workouts.map((w) => w.date).sort();
  return { start: plan.start_date || dates[0], end: plan.race_date || dates[dates.length - 1] };
}

export function isPlanActive(plan, day = todayFn()) {
  const { start, end } = planRange(plan);
  return !!start && !!end && start <= day && day <= end;
}

/** Index activities by local date. */
export function byDate(activities) {
  const map = new Map();
  for (const a of activities) {
    const d = localDate(a);
    if (!map.has(d)) map.set(d, []);
    map.get(d).push(a);
  }
  return map;
}

/** Status of one workout given activities indexed by date. */
export function workoutStatus(workout, actsByDate, day = todayFn()) {
  const acts = (actsByDate.get(workout.date) || []).filter((a) => (workout.type === 'cross' ? !isRun(a) : isRun(a)));
  const doneKm = acts.reduce((s, a) => s + a.distance / 1000, 0);
  const target = workout.distance_km || 0;
  let status;
  if (workout.type === 'cross') status = acts.length ? 'done' : workout.date < day ? 'missed' : 'upcoming';
  else if (doneKm > 0 && (target === 0 || doneKm >= target * 0.85)) status = 'done';
  else if (doneKm > 0) status = 'partial';
  else if (workout.date < day) status = 'missed';
  else if (workout.date === day) status = 'today';
  else status = 'upcoming';
  return { status, doneKm, activities: acts };
}

export function planProgress(plan, activities, day = todayFn()) {
  const idx = byDate(activities);
  const weeks = new Map();
  let due = 0, score = 0, plannedKm = 0, doneKm = 0;
  const rows = plan.workouts.map((w) => {
    const s = workoutStatus(w, idx, day);
    const wk = weekStart(w.date);
    if (!weeks.has(wk)) weeks.set(wk, { week: wk, planned: 0, actual: 0 });
    weeks.get(wk).planned += w.distance_km || 0;
    if (w.date <= day) {
      if (w.date < day || s.status === 'done' || s.status === 'partial') {
        due++;
        score += s.status === 'done' ? 1 : s.status === 'partial' ? 0.5 : 0;
      }
      plannedKm += w.distance_km || 0;
    }
    return { ...w, ...s };
  });
  // Actual weekly running volume across the plan's weeks (includes unplanned runs).
  for (const a of activities) {
    if (!isRun(a)) continue;
    const wk = weekStart(localDate(a));
    if (weeks.has(wk)) {
      weeks.get(wk).actual += a.distance / 1000;
      if (localDate(a) <= day) doneKm += a.distance / 1000;
    }
  }
  const { start, end } = planRange(plan);
  const totalDays = Math.max(1, daysBetween(start, end));
  return {
    rows,
    weeks: [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)),
    compliance: due ? score / due : null,
    due,
    plannedKm,
    doneKm,
    pctElapsed: Math.min(1, Math.max(0, daysBetween(start, day) / totalDays)),
    daysToGo: daysBetween(day, end),
  };
}

/** The workout planned for a given date across all plans (first match). */
export function findWorkout(plans, day) {
  for (const p of plans || []) {
    const w = p.workouts.find((x) => x.date === day);
    if (w) return { plan: p, workout: w };
  }
  return null;
}

export const activePlans = (plans, day) => (plans || []).filter((p) => isPlanActive(p, day));

export { parseDay };

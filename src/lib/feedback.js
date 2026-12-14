// Rule-based coaching feedback for a single activity, given everything before it.
// Pure function: used by the sync job (Node) and can be re-run in the browser.
import { addDays, daysBetween, localDate } from './dates.js';
import { fmtDuration, fmtKm, fmtPace, paceOf } from './format.js';
import { groupOf, isRun, typeOf } from './activity-types.js';
import { WORKOUT_TYPES, findWorkout, activePlans } from './plans.js';

const median = (xs) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (x) => `${Math.round(Math.abs(x) * 100)}%`;
const PRIORITY = { pr: 0, warn: 1, good: 2, info: 3, summary: 4 };

/** GPS glitches (e.g. 1 km in 2 min) would poison pace stats: ignore runs faster than 2:30/km. */
export const plausibleRun = (a) => a.distance > 0 && a.moving_time > 0 && a.distance / a.moving_time < 6.7;

export const PR_DISTANCES = [
  { km: 5, label: '5K' },
  { km: 10, label: '10K' },
  { km: 21.0975, label: 'half marathon' },
  { km: 42.195, label: 'marathon' },
];

/**
 * @param {object} act       the activity to review
 * @param {object[]} all     all activities (any order); only those strictly before `act` are used
 * @param {object[]} plans   training plans
 * @returns {{headline:string, items:{kind:string,title:string,text:string}[], generated_at:string}}
 */
export function generateFeedback(act, all, plans = []) {
  const t0 = new Date(act.start_date).getTime();
  const prior = all.filter((a) => a.id !== act.id && new Date(a.start_date).getTime() < t0);
  const day = localDate(act);
  const items = [];
  const add = (kind, title, text) => items.push({ kind, title, text });

  if (isRun(act) && act.distance > 0 && !plausibleRun(act)) {
    add('info', 'Check this recording', `${fmtKm(act.distance)} in ${fmtDuration(act.moving_time)} is faster than humanly possible, probably a GPS glitch. It's left out of pace stats and records.`);
  } else if (isRun(act) && act.distance > 0) runRules(act, prior, plans, day, add);
  else otherRules(act, prior, plans, day, add);

  consistencyRules(act, prior, day, add);

  items.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind]);
  const headline = items.length && items[0].kind !== 'summary'
    ? items[0].title
    : items.length && isRun(act)
    ? `${fmtKm(act.distance)} run at ${fmtPace(paceOf(act))}`
    : items.length
    ? `${typeOf(act)}: ${fmtDuration(act.moving_time)}`
    : `${typeOf(act)} logged: ${act.distance ? fmtKm(act.distance) + ' in ' : ''}${fmtDuration(act.moving_time)}`;
  return { headline, items, generated_at: new Date().toISOString() };
}

function runRules(act, prior, plans, day, add) {
  const runs = prior.filter(isRun).filter(plausibleRun);
  const km = act.distance / 1000;
  const pace = paceOf(act);
  const recent = runs.filter((a) => daysBetween(localDate(a), day) <= 90);

  // --- Personal records --------------------------------------------------
  const longest = Math.max(0, ...runs.map((a) => a.distance));
  if (runs.length >= 3 && act.distance > longest) {
    add('pr', 'Longest run ever', `${fmtKm(act.distance)} beats your previous longest of ${fmtKm(longest)}.`);
  } else {
    const yearLongest = Math.max(0, ...runs.filter((a) => daysBetween(localDate(a), day) <= 365).map((a) => a.distance));
    if (runs.length >= 10 && act.distance > yearLongest) add('good', 'Longest run in a year', `${fmtKm(act.distance)}: your longest in the last 12 months.`);
  }
  for (const { km: d, label } of [...PR_DISTANCES].reverse()) {
    if (km < d * 0.98) continue;
    const qualifying = runs.filter((a) => a.distance >= d * 980);
    const best = Math.min(...qualifying.map(paceOf));
    if (!qualifying.length) {
      if (runs.length >= 3) add('pr', `First ${label}+ run`, `You've now run ${label} or further. Estimated ${label} time: ${fmtDuration(pace * d)}.`);
    } else if (pace < best) {
      add('pr', `Fastest ${label}+ run`, `Average pace ${fmtPace(pace)} is your best for runs of ${label} or longer (previous ${fmtPace(best)}). That's roughly ${fmtDuration(pace * d)} for ${label}.`);
    }
    break; // only the longest qualifying distance
  }

  // --- Planned workout ---------------------------------------------------
  const match = findWorkout(plans, day);
  const typicalPace = median(recent.map(paceOf));
  if (match && match.workout.type !== 'cross') {
    const w = match.workout;
    const ratio = w.distance_km ? km / w.distance_km : 1;
    const label = WORKOUT_TYPES[w.type] || w.type;
    if (ratio >= 0.9 && ratio <= 1.15) add('good', `Planned ${label.toLowerCase()} done`, `${km.toFixed(1)} of ${w.distance_km} km planned in "${match.plan.name}".`);
    else if (ratio > 1.15) add(w.type === 'easy' || w.type === 'recovery' ? 'warn' : 'info', `${pct(ratio - 1)} longer than planned`, `Planned ${w.distance_km} km ${label.toLowerCase()}, ran ${km.toFixed(1)} km. Extra volume on easy days adds fatigue that can blunt your key sessions.`);
    else add('info', `Shorter than planned`, `Planned ${w.distance_km} km ${label.toLowerCase()}, ran ${km.toFixed(1)} km (${Math.round(ratio * 100)}%). Fine if you were managing fatigue. Don't try to make it up later in the week.`);

    if ((w.type === 'easy' || w.type === 'recovery' || w.type === 'long') && recent.length >= 5 && pace < typicalPace * 0.95) {
      add('warn', `${label} run was quick`, `${fmtPace(pace)} is ${pct(1 - pace / typicalPace)} faster than your typical ${fmtPace(typicalPace)}. Keep easy and long runs conversational so you recover for quality days.`);
    }
    if ((w.type === 'tempo' || w.type === 'intervals') && recent.length >= 5 && pace < typicalPace) {
      add('good', 'Quality session', `Average ${fmtPace(pace)} vs typical ${fmtPace(typicalPace)}, including warm-up and recovery. Solid work.`);
    }
  } else if (activePlans(plans, day).length) {
    add('info', 'Unplanned run', `Nothing was scheduled today in your active plan. Make sure extra runs stay easy.`);
  }

  // --- Pace vs similar runs ----------------------------------------------
  const similar = recent.filter((a) => a.distance >= act.distance * 0.7 && a.distance <= act.distance * 1.3);
  const elevPerKm = (act.total_elevation_gain || 0) / km;
  if (similar.length >= 3 && !match) {
    const ref = median(similar.map(paceOf));
    const diff = (ref - pace) / ref; // + = faster
    if (diff > 0.03) add('good', 'Faster than usual', `${fmtPace(pace)} is ${Math.round(ref - pace)} s/km quicker than your recent median for similar distances (${fmtPace(ref)}).`);
    else if (diff < -0.06)
      add('info', 'Slower than usual', `${fmtPace(pace)} vs your recent median of ${fmtPace(ref)} for similar distances.${elevPerKm >= 15 ? ' The hills explain some of it.' : ' Great if it was meant to be easy. If not, check sleep, heat and accumulated fatigue.'}`);
  }

  if (elevPerKm >= 20) add('info', 'Hilly route', `${Math.round(act.total_elevation_gain)} m of climbing (${Math.round(elevPerKm)} m/km). Hills build strength, so judge this one on effort, not pace.`);

  // --- Heart rate ----------------------------------------------------------
  if (act.average_heartrate) {
    const hrRuns = recent.filter((a) => a.average_heartrate);
    const maxSeen = Math.max(act.max_heartrate || 0, ...runs.map((a) => a.max_heartrate || 0));
    if (hrRuns.length >= 5) {
      // Aerobic efficiency: metres per minute per heartbeat. Higher = fitter.
      const eff = (a) => a.distance / (a.moving_time / 60) / a.average_heartrate;
      const ref = median(hrRuns.map(eff));
      const d = eff(act) / ref - 1;
      if (d > 0.04) add('good', 'Aerobic efficiency up', `You covered ${pct(d)} more ground per heartbeat than your 90-day median. A sign your fitness is improving.`);
      else if (d < -0.08) add('info', 'Heart rate high for the pace', `Efficiency ${pct(d)} below your 90-day median. Often caused by heat, dehydration, poor sleep, illness or fatigue.`);
    }
    if (maxSeen > 0 && act.average_heartrate > 0.88 * maxSeen && km > 3 && !(match && ['tempo', 'intervals', 'race'].includes(match.workout.type))) {
      add('warn', 'Hard effort', `Average HR ${Math.round(act.average_heartrate)} bpm is ${Math.round((act.average_heartrate / maxSeen) * 100)}% of your highest recorded (${maxSeen}). Follow it with an easy day.`);
    }
  }

  // --- Training load (acute:chronic) ---------------------------------------
  // Only flag a meaningful jump (>10 km above normal), and only when first crossing the
  // threshold, so a big week doesn't repeat the same warning on every run.
  const load = (refDay, extra) => {
    const sum = (days) => runs.filter((a) => { const g = daysBetween(localDate(a), refDay); return g >= 0 && g < days; }).reduce((s, a) => s + a.distance, 0) + extra;
    const acute = sum(7), chronic = sum(28) / 4;
    return { acute, chronic, ratio: chronic ? acute / chronic : 0 };
  };
  const nowL = load(day, act.distance);
  const prevRun = runs.filter((a) => localDate(a) <= day && a.start_date < act.start_date).at(-1);
  const prevL = prevRun ? load(localDate(prevRun), 0) : { ratio: 0 };
  const hasBase = runs.some((a) => daysBetween(localDate(a), day) >= 28);
  if (hasBase && nowL.chronic >= 8000 && nowL.acute - nowL.chronic >= 10000) {
    if (nowL.ratio > 1.5 && prevL.ratio <= 1.5) add('warn', 'Mileage spike', `${fmtKm(nowL.acute)} in the last 7 days is ${nowL.ratio.toFixed(1)}× your 4-week average (${fmtKm(nowL.chronic)}/week). Big jumps raise injury risk. Consider an easier few days.`);
    else if (nowL.ratio > 1.3 && prevL.ratio <= 1.3) add('info', 'Volume climbing', `7-day total ${fmtKm(nowL.acute)} is ${pct(nowL.ratio - 1)} above your 4-week average. Keep an eye on niggles.`);
  }

  // --- Always: a short summary so every run gets feedback --------------------
  const weekRuns = runs.filter((a) => { const g = daysBetween(localDate(a), day); return g >= 0 && g < 7; });
  const weekKm = (weekRuns.reduce((s, a) => s + a.distance, 0) + act.distance) / 1000;
  const parts = [`${fmtKm(act.distance)} at ${fmtPace(pace)}`];
  if (similar.length >= 3) {
    const ref = median(similar.map(paceOf));
    const d = Math.round(pace - ref);
    parts.push(Math.abs(d) <= 5 ? `right on your typical pace for this distance (${fmtPace(ref)})` : `${Math.abs(d)} s/km ${d < 0 ? 'faster' : 'slower'} than your typical ${fmtPace(ref)} for this distance`);
  }
  parts.push(`${weekKm.toFixed(1)} km over ${weekRuns.length + 1} run${weekRuns.length ? 's' : ''} in the last 7 days${hasBase ? ` (4-week average ${(nowL.chronic / 1000).toFixed(1)} km/week)` : ''}`);
  add('summary', 'Summary', parts.join(' · ') + '.');
}

function otherRules(act, prior, plans, day, add) {
  const same = prior.filter((a) => groupOf(a) === groupOf(act) && daysBetween(localDate(a), day) <= 180);
  const year = day.slice(0, 4);
  const nYear = prior.filter((a) => typeOf(a) === typeOf(act) && localDate(a).startsWith(year)).length + 1;
  const elev = act.total_elevation_gain >= 50 ? `, ${Math.round(act.total_elevation_gain)} m climbing` : '';
  add('summary', 'Summary', `${act.distance ? fmtKm(act.distance) + ' in ' : ''}${fmtDuration(act.moving_time)}${elev}${act.average_heartrate ? `, average HR ${Math.round(act.average_heartrate)} bpm` : ''}. ${typeOf(act)} #${nYear} of ${year}.`);
  if (same.length >= 3) {
    const ref = median(same.map((a) => a.moving_time));
    if (act.moving_time > ref * 1.5) add('good', `Big ${typeOf(act).toLowerCase()}`, `${fmtDuration(act.moving_time)}, well above your typical ${fmtDuration(ref)}.`);
  }
  const match = findWorkout(plans, day);
  if (match?.workout.type === 'cross') add('good', 'Planned cross-training done', `Ticked off in "${match.plan.name}".`);
  else if (match) add('info', 'Different from the plan', `Today's plan was a ${match.workout.distance_km} km ${(WORKOUT_TYPES[match.workout.type] || '').toLowerCase()} run. Cross-training still counts toward fitness.`);
}

function consistencyRules(act, prior, day, add) {
  const days = new Set(prior.map(localDate));
  if (!prior.length) return add('info', 'First activity synced', 'Welcome! Feedback gets smarter as your history builds up.');
  const last = prior.map(localDate).filter((d) => d < day).sort().pop();
  if (last) {
    const gap = daysBetween(last, day);
    if (gap >= 10) add('info', `Back after ${gap} days`, 'Ease back in. Keep the next week to about 70% of your previous normal volume.');
  }
  let streak = 1;
  while (days.has(addDays(day, -streak))) streak++;
  if (streak >= 6) add('warn', `${streak} days in a row`, 'Consistency is great, but adaptation happens during rest. Plan a rest or very easy day soon.');

  // Milestones: yearly distance and total activity count
  const year = day.slice(0, 4);
  const yearPrior = prior.filter((a) => localDate(a).startsWith(year) && groupOf(a) === groupOf(act)).reduce((s, a) => s + a.distance, 0) / 1000;
  const yearNow = yearPrior + act.distance / 1000;
  const step = groupOf(act) === 'Ride' ? 1000 : 250;
  if (Math.floor(yearNow / step) > Math.floor(yearPrior / step)) {
    add('pr', `${Math.floor(yearNow / step) * step} km this year`, `You've passed ${Math.floor(yearNow / step) * step} km of ${groupOf(act).toLowerCase()}s in ${year}.`);
  }
  const n = prior.length + 1;
  if (n % 100 === 0) add('pr', `Activity #${n}`, `That's ${n} activities logged.`);
}

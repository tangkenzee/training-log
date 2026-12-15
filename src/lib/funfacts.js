// "Huh, that's cool" facts for Year in review. Pure: takes one year's activities, returns
// a short list of facts, each only when it actually says something about this year.
import { localDate, weekStart, addDays } from './dates.js';
import { groupOf } from './activity-types.js';
import { fmtDate } from './format.js';
import { plausibleRun } from './feedback.js';
import { startOf, metres } from './places.js';

const timeOf = (a) => (a.start_date_local || a.start_date).slice(11, 16);
const minutesOf = (a) => { const [h, m] = timeOf(a).split(':').map(Number); return h * 60 + m; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * @returns {{key:string, icon:string, value:number|string, unit:string, text:string, decimals?:number}[]}
 * `value` is shown big; `text` is plain words (the page escapes it).
 */
export function funFacts(acts) {
  const out = [];
  if (acts.length < 3) return out;
  const km = (a) => a.distance / 1000;
  const runs = acts.filter((a) => groupOf(a) === 'Run' && plausibleRun(a));
  const walks = acts.filter((a) => groupOf(a) === 'Walk');
  const totalKm = acts.reduce((s, a) => s + km(a), 0);
  const moving = acts.reduce((s, a) => s + a.moving_time, 0);

  // Steps: roughly 850 per km running, 1,300 per km walking or hiking.
  const steps = runs.reduce((s, a) => s + km(a) * 850, 0) + walks.reduce((s, a) => s + km(a) * 1300, 0);
  if (steps > 10000) out.push({ key: 'steps', icon: '👟', value: Math.round(steps / 1000) * 1000, unit: 'steps', text: 'Give or take. That’s a lot of shoelace wear.' });

  // Food: about 1 kcal per kg per km on foot, so ~70 kcal/km; a slice of pizza is ~285 kcal.
  const footKm = [...runs, ...walks].reduce((s, a) => s + km(a), 0);
  const slices = Math.round((footKm * 70) / 285);
  if (slices >= 5) out.push({ key: 'pizza', icon: '🍕', value: slices, unit: 'slices of pizza', text: 'Roughly what your feet burned, for a 70 kg person. You’ve earned them.' });

  // Track laps.
  if (totalKm >= 4) out.push({ key: 'laps', icon: '🏟️', value: Math.round(totalKm / 0.4), unit: 'laps of a running track', text: `${Math.round(totalKm).toLocaleString('en')} km, if you’d done it all on a 400 m track. Please don’t.` });

  // Songs: ~3.5 minutes each.
  const songs = Math.round(moving / 210);
  if (songs >= 20) out.push({ key: 'songs', icon: '🎧', value: songs, unit: 'songs', text: 'How many 3½-minute songs fit into your time moving this year.' });

  // Early starts or late finishes.
  const dawn = acts.filter((a) => minutesOf(a) < 6 * 60);
  const late = acts.filter((a) => minutesOf(a) + a.elapsed_time / 60 >= 21 * 60);
  if (dawn.length) {
    const first = dawn.reduce((b, a) => (minutesOf(a) < minutesOf(b) ? a : b));
    out.push({ key: 'dawn', icon: '🌅', value: dawn.length, unit: dawn.length === 1 ? 'start before 6 am' : 'starts before 6 am', text: `Earliest of all: ${timeOf(first)} on ${fmtDate(localDate(first), { day: 'numeric', month: 'short' })}. The birds weren’t even up.` });
  } else if (late.length) {
    out.push({ key: 'late', icon: '🌙', value: late.length, unit: late.length === 1 ? 'finish after 9 pm' : 'finishes after 9 pm', text: 'Night owl energy.' });
  }

  // Round numbers: stopping the watch just past a whole km (5.00 to 5.05 km and so on).
  const round = runs.filter((a) => km(a) >= 3 && km(a) % 1 < 0.05);
  if (round.length >= 3) out.push({ key: 'round', icon: '🎯', value: round.length, unit: 'runs on a round number', text: 'Stopped within 50 m past a whole kilometre. We see you pacing the car park.' });

  // Weekend share.
  const weekend = acts.filter((a) => [0, 6].includes(new Date(localDate(a)).getUTCDay())).reduce((s, a) => s + km(a), 0);
  if (totalKm > 0) {
    const pct = Math.round((weekend / totalKm) * 100);
    if (pct >= 45) out.push({ key: 'weekend', icon: '🛋️', value: `${pct}%`, unit: 'of your distance on weekends', text: 'Weekend warrior, officially.' });
    else if (pct <= 20) out.push({ key: 'weekday', icon: '💼', value: `${100 - pct}%`, unit: 'of your distance on weekdays', text: 'Weekends are for resting, apparently.' });
  }

  // Longest run of weeks with at least one activity.
  const weeks = new Set(acts.map((a) => weekStart(localDate(a))));
  let best = 0;
  for (const w of weeks) {
    if (weeks.has(addDays(w, -7))) continue; // only count from the start of a run of weeks
    let n = 1;
    while (weeks.has(addDays(w, 7 * n))) n++;
    best = Math.max(best, n);
  }
  if (best >= 4) out.push({ key: 'weeks', icon: '🔥', value: best, unit: 'weeks in a row', text: 'Your longest stretch without a single empty week.' });

  // Fastest month (runs only, months with at least 3 runs).
  const byMonth = new Map();
  for (const a of runs) { const m = Number(localDate(a).slice(5, 7)) - 1; if (!byMonth.has(m)) byMonth.set(m, []); byMonth.get(m).push(a); }
  const paced = [...byMonth].filter(([, xs]) => xs.length >= 3).map(([m, xs]) => ({ m, pace: xs.reduce((s, a) => s + a.moving_time, 0) / (xs.reduce((s, a) => s + a.distance, 0) / 1000) }));
  if (paced.length >= 3) {
    const f = paced.reduce((b, x) => (x.pace < b.pace ? x : b));
    out.push({ key: 'fastmonth', icon: '⚡', value: MONTHS[f.m], unit: 'was your fastest month', text: 'Your average run pace was quickest then. Something was working.' });
  }

  // Furthest from home: home is the middle of where you usually start.
  const starts = acts.map((a) => [a, startOf(a)]).filter(([, p]) => p);
  if (starts.length >= 5) {
    const mid = (k) => starts.map(([, p]) => p[k]).sort((x, y) => x - y)[starts.length >> 1];
    const home = [mid(0), mid(1)];
    const [far, p] = starts.reduce((b, x) => (metres(x[1], home) > metres(b[1], home) ? x : b));
    const d = metres(p, home) / 1000;
    if (d >= 30) out.push({ key: 'far', icon: '🧳', value: Math.round(d), unit: 'km from your usual start', text: `Your furthest-flung outing: “${far.name}” on ${fmtDate(localDate(far), { day: 'numeric', month: 'short' })}.` });
  }

  // Weather, when Strava recorded it: the coldest and hottest outings.
  const warm = acts.filter((a) => typeof a.temp === 'number');
  if (warm.length >= 5) {
    const cold = warm.reduce((b, a) => (a.temp < b.temp ? a : b)), hot = warm.reduce((b, a) => (a.temp > b.temp ? a : b));
    const deg = (t) => `${Math.round(t)}°C`.replace('-', '−');
    const on = (a) => fmtDate(localDate(a), { day: 'numeric', month: 'short' });
    if (hot.temp - cold.temp >= 10) out.push({ key: 'weather', icon: '🌡️', value: deg(cold.temp), unit: 'your coldest outing', text: `“${cold.name}” on ${on(cold)}. The hottest was ${deg(hot.temp)} on ${on(hot)}. You train in all weathers.` });
  }

  // At most 8; when there are more, the plainer ones (songs, track laps) make way.
  const rank = ['steps', 'pizza', 'far', 'weather', 'dawn', 'late', 'round', 'weeks', 'fastmonth', 'weekend', 'weekday', 'laps', 'songs'];
  return out.sort((a, b) => rank.indexOf(a.key) - rank.indexOf(b.key)).slice(0, 8);
}

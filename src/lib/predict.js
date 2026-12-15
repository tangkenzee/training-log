// Race time predictions from recent runs, using Riegel's formula:
//
//   T2 = T1 × (D2 / D1) ^ 1.06
//
// A run of distance D1 done in time T1 predicts time T2 for distance D2. The exponent is a
// little above 1 because pace drops off as races get longer (1.0 would mean "same pace forever").
//
// Choices made here:
// - Only recent runs count (last 12 weeks): fitness changes.
// - Only runs of 3 km or more, with a believable pace: short or glitchy runs extrapolate badly.
// - Predicting a longer race from a shorter run is capped at 4× the distance (a 5K can predict
//   up to a 20K; a marathon needs a run of at least ~10.5 km). Riegel gets optimistic the further
//   you stretch it, especially for marathons.
// - Each run predicts a time; the fastest prediction wins, because whole-activity times include
//   easy runs, warm-ups and stops. Your hardest recent effort says most about race-day fitness.
import { addDays, localDate } from './dates.js';
import { isRun } from './activity-types.js';
import { plausibleRun } from './feedback.js';

export const RIEGEL = 1.06;
export const MAX_STRETCH = 4;
export const WINDOW_DAYS = 84;
export const MIN_KM = 3;

export const riegel = (t1, d1, d2, k = RIEGEL) => t1 * (d2 / d1) ** k;

export const PREDICT_DISTANCES = [
  { km: 5, label: '5K' },
  { km: 10, label: '10K' },
  { km: 21.0975, label: 'Half marathon' },
  { km: 42.195, label: 'Marathon' },
];

/** Recent runs that are allowed to predict anything. */
export function predictionRuns(acts, asOf) {
  const from = addDays(asOf, -WINDOW_DAYS);
  return acts.filter((a) => isRun(a) && plausibleRun(a) && a.distance >= MIN_KM * 1000 && localDate(a) >= from && localDate(a) <= asOf);
}

/**
 * Predicted time (seconds) for `km`, or null when no recent run qualifies.
 * @returns {{ time:number, pace:number, from:object }|null}  `from` is the run it's based on.
 */
export function predict(km, acts, asOf) {
  let best = null;
  for (const a of predictionRuns(acts, asOf)) {
    const d = a.distance / 1000;
    if (km / d > MAX_STRETCH) continue;
    const time = riegel(a.moving_time, d, km);
    if (!best || time < best.time) best = { time, pace: time / km, from: a };
  }
  return best;
}

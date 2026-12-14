// Strava's start_date_local is wall-clock time with a misleading "Z" suffix.
// We treat everything as naive local dates (YYYY-MM-DD) to avoid timezone drift.
export const localDate = (a) => (a.start_date_local || a.start_date).slice(0, 10);

export function parseDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export const fmtDay = (date) => date.toISOString().slice(0, 10);
export function addDays(day, n) {
  const d = parseDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return fmtDay(d);
}
export const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000);
/** Monday of the week containing `day`. */
export function weekStart(day) {
  const d = parseDay(day);
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - dow);
  return fmtDay(d);
}
export function today() {
  const d = new Date();
  return fmtDay(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));
}

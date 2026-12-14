// Races someone has signed up for: countdowns before, results after.
import { daysBetween, localDate } from './dates.js';

export const RACE_DISTANCES = [
  ['5', '5K'], ['10', '10K'], ['21.1', 'Half marathon'], ['42.2', 'Marathon'],
];

/** "1:45:00" or "45:30" → seconds; '' or nonsense → null. */
export function parseTime(text) {
  const parts = String(text || '').trim().split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d{1,3}$/.test(p))) return null;
  const [s, m, h = 0] = parts.map(Number).reverse();
  if (s > 59 || (parts.length === 3 && m > 59)) return null;
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : null;
}

/** 6300 → "1:45:00", 1830 → "30:30". */
export function formatTime(sec) {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Whole days from `day` to the race (0 = race day, negative = already happened). */
export const daysUntil = (race, day) => daysBetween(day, race.date);

export function countdownText(days) {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `${days} days`;
}

/** "6 weeks, 3 days" for longer countdowns; '' when weeks wouldn't help. */
export function weeksText(days) {
  if (days < 14) return '';
  const w = Math.floor(days / 7), d = days % 7;
  return `${w} weeks${d ? `, ${d} day${d === 1 ? '' : 's'}` : ''}`;
}

/** Upcoming races soonest first (race day counts as upcoming); past races latest first. */
export function splitRaces(races, day) {
  const upcoming = races.filter((r) => r.date >= day).sort((a, b) => a.date.localeCompare(b.date));
  const past = races.filter((r) => r.date < day).sort((a, b) => b.date.localeCompare(a.date));
  return { upcoming, past };
}

/** The activity that was most likely the race: same day, closest to the race distance (or the longest). */
export function resultFor(race, activities) {
  const that = activities.filter((a) => localDate(a) === race.date && a.distance > 0);
  if (!that.length) return null;
  const target = race.distance_km ? race.distance_km * 1000 : Infinity;
  const score = (a) => (isFinite(target) ? Math.abs(a.distance - target) : -a.distance);
  return that.slice().sort((a, b) => score(a) - score(b))[0];
}

/** Seconds per km needed to hit the goal, or null. */
export function goalPace(race) {
  return race.goal_time && race.distance_km ? race.goal_time / race.distance_km : null;
}

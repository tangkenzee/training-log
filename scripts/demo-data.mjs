#!/usr/bin/env node
// Generates realistic *synthetic* demo data so the site works before you connect an
// account. The first real sync replaces it automatically.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode } from '../src/lib/polyline.js';
import { generateFeedback } from '../src/lib/feedback.js';
import { generatePlan } from '../src/lib/plans.js';
import { addDays, daysBetween, today } from '../src/lib/dates.js';

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;

const R = 6371000;
const toRad = (d) => (d * Math.PI) / 180;
function hav([a, b], [c, d]) {
  const x = Math.sin(toRad(c - a) / 2) ** 2 + Math.cos(toRad(a)) * Math.cos(toRad(c)) * Math.sin(toRad(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// Route templates: street-grid-like random walks returning near the start.
function makeRoute(start, targetKm, cell = 0.0028) {
  const pts = [start];
  let [lat, lng] = start, dist = 0, dir = Math.floor(rnd() * 4);
  const moves = [[1, 0], [0, 1.6], [-1, 0], [0, -1.6]];
  while (dist < targetKm * 1000 * 0.5) {
    if (rnd() < 0.3) dir = (dir + (rnd() < 0.5 ? 1 : 3)) % 4;
    const [dy, dx] = moves[dir];
    const steps = 1 + Math.floor(rnd() * 3);
    for (let s = 0; s < steps * 4; s++) {
      lat += (dy * cell) / 4; lng += (dx * cell) / 4;
      dist += hav(pts[pts.length - 1], [lat, lng]);
      pts.push([lat, lng]);
    }
  }
  // Return along a different path: walk back toward start on the grid.
  while (hav([lat, lng], start) > 60) {
    const dLat = start[0] - lat, dLng = start[1] - lng;
    const useLat = Math.abs(dLat) / cell > Math.abs(dLng) / (cell * 1.6) ? rnd() < 0.8 : rnd() < 0.2;
    if (useLat) lat += Math.sign(dLat) * Math.min(Math.abs(dLat), cell / 4);
    else lng += Math.sign(dLng) * Math.min(Math.abs(dLng), (cell * 1.6) / 4);
    pts.push([lat, lng]);
  }
  pts.push(start);
  return pts;
}
const routeLen = (pts) => pts.slice(1).reduce((s, p, i) => s + hav(pts[i], p), 0);

const HOME = [51.5236, -0.0905];
const TRIP = [55.9486, -3.1999];
const homeRoutes = {};
const routeFor = (km, base = HOME, key = 'home') => {
  const bucket = `${key}:${Math.round(km)}:${Math.floor(rnd() * 3)}`;
  if (!homeRoutes[bucket]) homeRoutes[bucket] = makeRoute([base[0] + gauss() * 0.004, base[1] + gauss() * 0.006], km);
  return homeRoutes[bucket].map(([a, b]) => [a + gauss() * 0.00004, b + gauss() * 0.00004]);
};

const end = addDays(today(), -1);
const start = addDays(end, -560);
const raceDate = addDays(today(), 56 - ((new Date().getDay() + 6) % 7) + 6); // a Sunday ~8 weeks out
const plan = generatePlan({ name: 'Spring half marathon', goal: 'half', raceDate, startDate: addDays(raceDate, -14 * 7 + 1), weeklyKm: 30, runsPerWeek: 4, longRunDay: 'sun' });
plan.notes += ' (Demo plan: delete or edit it once you connect your account.)';
const planByDate = new Map(plan.workouts.map((w) => [w.date, w]));

const activities = [];
let id = 1000;
const weekly = [1, 3, 6]; // default run days (Tue, Thu, Sun)
for (let d = start; d <= end; d = addDays(d, 1)) {
  const t = daysBetween(start, d) / 560; // 0..1 fitness progression
  const dow = (new Date(d).getUTCDay() + 6) % 7;
  const inBreak = d >= addDays(start, 200) && d < addDays(start, 216);
  const onTrip = d >= addDays(start, 380) && d < addDays(start, 386);
  if (inBreak) continue;

  let kind = null, km = 0;
  const w = planByDate.get(d);
  if (d >= plan.start_date) {
    if (w && w.type !== 'race' && rnd() > 0.1) { kind = w.type; km = w.distance_km * (0.95 + rnd() * 0.15); }
  } else if (weekly.includes(dow) || (dow === 4 && rnd() < 0.4)) {
    if (rnd() < 0.12) continue;
    kind = dow === 6 ? 'long' : dow === 1 && rnd() < 0.6 ? 'tempo' : 'easy';
    km = kind === 'long' ? 11 + t * 7 + gauss() * 1.5 : kind === 'tempo' ? 7 + gauss() : 5.5 + t * 2 + gauss() * 1.2;
  }
  if (dow === 5 && rnd() < 0.15 && !kind) { kind = 'ride'; km = 25 + rnd() * 30; }
  if (!kind) continue;

  const paceBase = { easy: 345, recovery: 360, long: 352, tempo: 290, intervals: 300, ride: 0 }[kind] ?? 345;
  const pace = paceBase * (1.04 - 0.07 * t) * (1 + gauss() * 0.025);
  const base = onTrip ? TRIP : HOME;
  const pts = kind === 'ride' ? makeRoute([base[0] + 0.01, base[1] - 0.02], km, 0.006) : routeFor(km, base, onTrip ? 'trip' : 'home');
  const distance = kind === 'ride' ? routeLen(pts) : km * 1000;
  const moving = kind === 'ride' ? distance / (7.2 + gauss()) : (distance / 1000) * pace;
  const hour = dow >= 5 ? 8 : rnd() < 0.6 ? 7 : 18;
  const hr = kind === 'ride' ? 132 : { tempo: 168, intervals: 166, long: 150 }[kind] ?? 146;
  const sd = `${d}T${String(hour).padStart(2, '0')}:${String(Math.floor(rnd() * 50)).padStart(2, '0')}:00Z`;
  const names = { easy: 'Easy run', recovery: 'Recovery jog', long: 'Long run', tempo: 'Tempo run', intervals: 'Track intervals', ride: 'Weekend ride' };
  activities.push({
    id: `demo_${id++}`,
    source: 'demo',
    name: onTrip ? `Edinburgh ${names[kind].toLowerCase()}` : names[kind],
    sport_type: kind === 'ride' ? 'Ride' : 'Run',
    start_date: sd,
    start_date_local: sd,
    distance: Math.round(distance),
    moving_time: Math.round(moving),
    elapsed_time: Math.round(moving * 1.04),
    total_elevation_gain: Math.round((distance / 1000) * (onTrip ? 28 : 6) * (0.7 + rnd() * 0.6)),
    average_speed: distance / moving,
    max_speed: (distance / moving) * 1.35,
    average_heartrate: Math.round(hr * (1 - 0.03 * t) + gauss() * 3),
    max_heartrate: Math.round(hr + 14 + rnd() * 8),
    start_latlng: pts[0],
    polyline: encode(pts),
    url: null,
  });
}

activities.sort((a, b) => a.start_date.localeCompare(b.start_date));
for (const a of activities) a.feedback = generateFeedback(a, activities, [plan]);

fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'activities.json'), JSON.stringify({ activities }) + '\n');
fs.writeFileSync(path.join(dataDir, 'plans.json'), JSON.stringify({ plans: [plan] }, null, 2) + '\n');
fs.writeFileSync(path.join(dataDir, 'meta.json'), JSON.stringify({ source: 'demo', demo: true, last_sync: new Date().toISOString(), count: activities.length, new_ids: activities.slice(-3).map((a) => a.id), athlete: { name: 'Demo Runner', profile: null } }) + '\n');
console.log(`Wrote ${activities.length} demo activities and 1 demo plan (${plan.workouts.length} workouts, race ${plan.race_date}).`);

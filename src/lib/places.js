// "Where do I run?" — favourite spots, laps and go-to routes. Pure functions, no DOM.
import { decode } from './polyline.js';
import { localDate } from './dates.js';

const R = 6371e3;
const rad = (d) => (d * Math.PI) / 180;
export function metres(a, b) {
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ~CELL metre grid. Longitude cells are scaled by latitude so cells stay roughly square.
const cellKey = (p, cell) => {
  const latStep = cell / 111320, lngStep = cell / (111320 * Math.max(0.2, Math.cos(rad(p[0]))));
  return `${Math.floor(p[0] / latStep)}:${Math.floor(p[1] / lngStep)}`;
};

/** Points every ~step metres along a decoded track (polylines are uneven). */
function resample(pts, step = 25) {
  if (pts.length < 2) return pts;
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = metres(pts[i - 1], pts[i]);
    if (d > 2000) { out.push(pts[i]); carry = 0; continue; } // GPS jump: don't invent a line
    let t = step - carry;
    while (t <= d) {
      const f = t / d;
      out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
      t += step;
    }
    carry = d - (t - step);
  }
  return out;
}

/**
 * Favourite spots: the ~100 m squares you pass through most often.
 * A "pass" is a separate visit within one activity (you left by at least `gap` metres
 * of running before coming back), so 5 laps of a park loop = 5 passes of a spot on it.
 */
export function favouriteSpots(acts, { cell = 100, gap = 400, top = 3, minApart = 800 } = {}) {
  const spots = new Map();
  for (const a of acts) {
    if (!a.polyline) continue;
    const pts = resample(decode(a.polyline));
    const lastSeen = new Map(); // cell -> distance travelled when last inside it
    const passes = new Map(), firstPass = new Map(), lastPass = new Map();
    let travelled = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i) travelled += metres(pts[i - 1], pts[i]);
      const k = cellKey(pts[i], cell);
      const last = lastSeen.get(k);
      if (last == null || travelled - last > gap) {
        passes.set(k, (passes.get(k) || 0) + 1);
        if (last == null) firstPass.set(k, travelled);
        lastPass.set(k, travelled);
      }
      lastSeen.set(k, travelled);
      if (!spots.has(k)) spots.set(k, { key: k, at: pts[i], passes: 0, acts: 0, most: 0, mostAct: null });
    }
    // A loop that starts and finishes at the same spot passes it once more than it has laps:
    // drop the pass that is just you setting off (or just you arriving home).
    for (const [k, n] of passes) {
      if (n > 1 && firstPass.get(k) < gap && travelled - lastPass.get(k) < gap) passes.set(k, n - 1);
    }
    for (const [k, n] of passes) {
      const s = spots.get(k);
      s.passes += n; s.acts++;
      if (n > s.most) { s.most = n; s.mostAct = a; }
    }
  }
  const ranked = [...spots.values()].filter((s) => s.passes > 1).sort((a, b) => b.passes - a.passes || b.acts - a.acts);
  const chosen = [];
  for (const s of ranked) {
    if (chosen.every((c) => metres(c.at, s.at) >= minApart)) chosen.push(s);
    if (chosen.length >= top) break;
  }
  return chosen;
}

/** Routes you repeat: activities whose ~200 m cell sets overlap by ≥ `similar` (Jaccard). */
export function goToRoutes(acts, { cell = 200, similar = 0.6, minRuns = 2 } = {}) {
  const items = acts
    .filter((a) => a.polyline && a.distance > 500)
    .map((a) => ({ a, cells: new Set(resample(decode(a.polyline), 50).map((p) => cellKey(p, cell))) }))
    .filter((x) => x.cells.size >= 3);
  const jaccard = (x, y) => {
    let inter = 0;
    const [s, l] = x.size < y.size ? [x, y] : [y, x];
    for (const c of s) if (l.has(c)) inter++;
    return inter / (x.size + y.size - inter);
  };
  const groups = [];
  for (const it of items) {
    // Similar distance too, so 2 laps and 1 lap of the same park count as different routes.
    const g = groups.find((gr) => Math.abs(gr.rep.a.distance - it.a.distance) / gr.rep.a.distance < 0.15 && jaccard(gr.rep.cells, it.cells) >= similar);
    if (g) g.members.push(it.a);
    else groups.push({ rep: it, members: [it.a] });
  }
  return groups
    .filter((g) => g.members.length >= minRuns)
    .map((g) => {
      const m = g.members;
      const dist = m.reduce((s, a) => s + a.distance, 0);
      const best = m.reduce((b, a) => (a.moving_time / a.distance < b.moving_time / b.distance ? a : b));
      return { rep: g.rep.a, count: m.length, distance: dist, typical: dist / m.length, best, last: m.map(localDate).sort().pop(), members: m };
    })
    .sort((a, b) => b.count - a.count || b.distance - a.distance);
}

/** First GPS point of an activity, or null. */
export function startOf(a) {
  if (Array.isArray(a.start_latlng) && a.start_latlng.length === 2) return a.start_latlng;
  if (a.polyline) { const p = decode(a.polyline); if (p.length) return p[0]; }
  return null;
}

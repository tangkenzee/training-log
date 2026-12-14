// Offline "which country / state is this point in?" using Natural Earth boundaries
// shipped with the site (public/geo, built by scripts/build-geo.mjs). Nothing is sent
// to any third-party service: only this site's own files are fetched, and only the
// state file for countries you've actually been to.

const base = () => new URL('geo/', document.baseURI);
let index = null;
const admin = new Map();

async function getJson(path) {
  const res = await fetch(new URL(path, base()));
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}
const inBox = ([lat, lng], [a, b, c, d]) => lng >= a && lng <= c && lat >= b && lat <= d;

// Ray casting on [lng, lat] rings; first ring is the outline, the rest are holes.
function inRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function inMultiPolygon([lat, lng], mp) {
  return mp.some((poly) => inRing(lng, lat, poly[0]) && !poly.slice(1).some((h) => inRing(lng, lat, h)));
}
function segDist(px, py, [x1, y1], [x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
/** Distance (in degrees of latitude) from a point to the nearest edge of a shape. */
function nearestEdge([lat, lng], mp) {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const poly of mp) {
    const r = poly[0];
    for (let i = 1; i < r.length; i++) best = Math.min(best, segDist(lng * k, lat, [r[i - 1][0] * k, r[i - 1][1]], [r[i][0] * k, r[i][1]]));
  }
  return best;
}

/** Look up a state from already-loaded data (exported for tests). */
export function locate(p, countries, adminByCode) {
  const cands = countries.filter((c) => c.b.some((box) => inBox(p, box)));
  let near = null;
  for (const c of cands) {
    for (const s of adminByCode.get(c.c) || []) {
      if (!inBox(p, [s.b[0] - 0.2, s.b[1] - 0.2, s.b[2] + 0.2, s.b[3] + 0.2])) continue;
      if (inMultiPolygon(p, s.g)) return { country: c.c, countryName: c.n, state: s.n, stateType: s.t };
      const d = nearestEdge(p, s.g);
      if (d < 0.15 && (!near || d < near.d)) near = { d, country: c.c, countryName: c.n, state: s.n, stateType: s.t };
    }
  }
  // Coastline or a river mouth just outside the simplified outline: take the closest within ~15 km.
  if (near) { const { d, ...rest } = near; return rest; }
  return null;
}

/**
 * Resolve many [lat, lng] points. Returns an array of {country, countryName, state, stateType} | null.
 * Points are bucketed to ~1 km first, so a whole year of runs from home costs one lookup.
 */
export async function whereAll(points) {
  if (!index) index = await getJson('countries.json');
  const keyOf = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  const uniq = new Map();
  for (const p of points) if (p) uniq.set(keyOf(p), p);
  const needed = new Set();
  for (const p of uniq.values()) for (const c of index) if (c.b.some((box) => inBox(p, box))) needed.add(c.c);
  await Promise.all([...needed].filter((c) => !admin.has(c)).map(async (c) => {
    try { admin.set(c, await getJson(`admin1/${c}.json`)); } catch { admin.set(c, []); }
  }));
  const res = new Map();
  for (const [k, p] of uniq) res.set(k, locate(p, index, admin));
  return points.map((p) => (p ? res.get(keyOf(p)) : null));
}

/** A flag emoji for an ISO 3166-1 alpha-2 code. */
export const flag = (code) => (code && code.length === 2 ? String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '');

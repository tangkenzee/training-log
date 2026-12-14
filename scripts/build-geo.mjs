// One-off generator for the offline "where have I run" lookup used by Year in review.
//
// Source: Natural Earth (public domain) country + admin-1 (state/province) polygons,
// as packaged in the `geojson-places` npm module (~290 MB, so it is NOT a dependency).
//
//   npm i --no-save geojson-places   (in any scratch folder)
//   node scripts/build-geo.mjs <path-to>/node_modules/geojson-places/data
//
// Writes public/geo/countries.json (a name + bounding boxes per country) and public/geo/admin1/<ISO2>.json (one per
// country, fetched only for countries you have actually run in). Re-run only if the
// shapes need changing; the output is committed.
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2];
if (!src) { console.error('usage: node scripts/build-geo.mjs <geojson-places/data>'); process.exit(1); }
const out = path.resolve('public/geo');
fs.mkdirSync(path.join(out, 'admin1'), { recursive: true });

// Douglas–Peucker on [lng, lat] lines, then round to `dp` decimals.
function simplifyLine(ring, tol) {
  if (ring.length <= 4) return ring;
  const keep = new Uint8Array(ring.length); keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x1, y1] = ring[a], [x2, y2] = ring[b];
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1e-12;
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * ring[i][0] - dx * ring[i][1] + x2 * y1 - y2 * x1) / len;
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return ring.filter((_, i) => keep[i]);
}
// A closed ring starts and ends on the same point, so split it at the vertex furthest
// from the start and simplify each half.
function simplify(ring, tol) {
  if (ring.length <= 4) return ring;
  let far = 1, max = -1;
  for (let i = 1; i < ring.length - 1; i++) {
    const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]);
    if (d > max) { max = d; far = i; }
  }
  const a = simplifyLine(ring.slice(0, far + 1), tol), b = simplifyLine(ring.slice(far), tol);
  return [...a, ...b.slice(1)];
}
const round = (v, dp) => Math.round(v * 10 ** dp) / 10 ** dp;

function compact(geometry, tol, dp) {
  if (!geometry) return [];
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  const res = [];
  for (const poly of polys) {
    const rings = poly.map((r) => simplify(r, tol).map(([x, y]) => [round(x, dp), round(y, dp)])).filter((r) => r.length >= 4);
    if (rings.length) res.push(rings);
  }
  return res; // MultiPolygon coordinates
}
function bbox(mp) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of mp) for (const [x, y] of p[0]) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [round(a, 3), round(b, 3), round(c, 3), round(d, 3)];
}

// ---- countries --------------------------------------------------------------
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countries = [];
for (const file of fs.readdirSync(path.join(src, 'countries'))) {
  const f = JSON.parse(fs.readFileSync(path.join(src, 'countries', file), 'utf8'));
  const feats = f.type === 'FeatureCollection' ? f.features : [f];
  const code = f.properties?.country_a2 || feats[0]?.properties?.country_a2 || file.replace('.json', '');
  const mp = feats.filter((ft) => ft.geometry).flatMap((ft) => compact(ft.geometry, 0.02, 3));
  if (!mp.length) continue;
  let name = code; try { name = regionNames.of(code) || code; } catch { /* keep code */ }
  // Only a box per polygon part: enough to know which country files to fetch.
  // Boxes are padded ~3 km so coastal runs still find their country.
  const boxes = mp.map((p) => bbox([p])).map(([a, b, c, d]) => [round(a - 0.03, 2), round(b - 0.03, 2), round(c + 0.03, 2), round(d + 0.03, 2)]);
  countries.push({ c: code, n: name, b: boxes });
}
fs.writeFileSync(path.join(out, 'countries.json'), JSON.stringify(countries));

// ---- admin-1, split per country ----------------------------------------------
const admin1 = JSON.parse(fs.readFileSync(path.join(src, 'states', 'admin1.json'), 'utf8'));
const byCountry = {};
for (const ft of admin1.features) {
  const p = ft.properties, code = p.iso_a2;
  if (!code || code === '-1' || !ft.geometry) continue;
  const mp = compact(ft.geometry, 0.005, 3);
  if (!mp.length) continue;
  (byCountry[code] ||= []).push({ n: p.name_en || p.name, t: p.type_en || '', b: bbox(mp), g: mp });
}
for (const [code, list] of Object.entries(byCountry)) fs.writeFileSync(path.join(out, 'admin1', `${code}.json`), JSON.stringify(list));

const size = (p) => fs.statSync(p).size;
const adminTotal = fs.readdirSync(path.join(out, 'admin1')).reduce((s, f) => s + size(path.join(out, 'admin1', f)), 0);
console.log(`countries.json ${(size(path.join(out, 'countries.json')) / 1024).toFixed(0)} KB (${countries.length}); admin1/ ${(adminTotal / 1024 / 1024).toFixed(1)} MB in ${Object.keys(byCountry).length} files`);

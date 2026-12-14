import L from 'leaflet';
import { store } from '../store.js';
import { decode } from '../lib/polyline.js';
import { localDate } from '../lib/dates.js';
import { fmtKm, fmtDate, fmtDuration, escapeHtml } from '../lib/format.js';
import { groupOf } from '../lib/activity-types.js';
import { cssVar } from '../lib/charts.js';

export const fullBleed = true;

const TILES = {
  dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  light: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
};
const ATTRIB = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

/** Group activities into regions by where they start (≈25 km cells). */
function regionsOf(items) {
  const cells = new Map();
  for (const it of items) {
    const [lat, lng] = it.pts[0];
    const key = `${Math.round(lat * 4)}:${Math.round(lng * 4)}`;
    if (!cells.has(key)) cells.set(key, { items: [], lat: 0, lng: 0 });
    const c = cells.get(key);
    c.items.push(it); c.lat += lat; c.lng += lng;
  }
  return [...cells.values()]
    .map((c) => ({ ...c, lat: c.lat / c.items.length, lng: c.lng / c.items.length }))
    .sort((a, b) => b.items.length - a.items.length);
}

export function render(el) {
  const withGps = store.activities.filter((a) => a.polyline).map((a) => ({ a, pts: decode(a.polyline) })).filter((x) => x.pts.length > 1);
  const groups = ['All', ...['Run', 'Ride', 'Walk', 'Other'].filter((g) => withGps.some((x) => groupOf(x.a) === g))];
  const years = [...new Set(withGps.map((x) => localDate(x.a).slice(0, 4)))].sort().reverse();
  let group = groups.includes('Run') ? 'Run' : 'All', year = 'all', opacity = 0.35;

  el.innerHTML = `
    <div class="map-wrap">
      <div id="map" role="region" aria-label="Heatmap of your routes"></div>
      <aside class="map-panel">
        <div>
          <h2>Heatmap</h2>
          <div class="muted small">Every GPS route, layered. Brighter = more often.</div>
        </div>
        <div><div class="big" id="m-count">0</div><div class="muted small" id="m-dist"></div></div>
        <div class="seg" role="group" aria-label="Type">${groups.map((g) => `<button data-g="${g}" aria-pressed="${g === group}">${g}</button>`).join('')}</div>
        <label class="field">Year
          <select id="m-year"><option value="all">All time</option>${years.map((y) => `<option>${y}</option>`).join('')}</select>
        </label>
        <label class="field">Line intensity
          <input type="range" id="m-op" min="0.08" max="0.9" step="0.02" value="${opacity}" />
        </label>
        <div>
          <div class="muted small" style="margin-bottom:4px">Places</div>
          <div class="regions" id="m-regions"></div>
        </div>
      </aside>
    </div>`;

  if (!withGps.length) {
    el.querySelector('.map-panel').insertAdjacentHTML('beforeend', '<p class="muted small">No activities with GPS data yet.</p>');
  }

  const light = matchMedia('(prefers-color-scheme: light)').matches;
  const map = L.map(el.querySelector('#map'), { preferCanvas: true, zoomControl: false, worldCopyJump: true }).setView([20, 0], 2);
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.tileLayer(light ? TILES.light : TILES.dark, { attribution: ATTRIB, subdomains: 'abcd', maxZoom: 19, detectRetina: true }).addTo(map);
  const renderer = L.canvas({ padding: 0.5, tolerance: 6 });
  let layer = L.layerGroup().addTo(map);
  let first = true;

  const draw = () => {
    layer.clearLayers();
    const items = withGps.filter((x) => (group === 'All' || groupOf(x.a) === group) && (year === 'all' || localDate(x.a).startsWith(year)));
    const color = light ? '#d9581a' : '#ff7a2f';
    for (const it of items) {
      L.polyline(it.pts, { renderer, color, weight: 2, opacity, lineCap: 'round', lineJoin: 'round', interactive: true })
        .bindPopup(() => `<b>${escapeHtml(it.a.name)}</b><br><span style="color:${cssVar('--text-secondary')}">${fmtDate(localDate(it.a))} · ${fmtKm(it.a.distance)} · ${fmtDuration(it.a.moving_time)}</span><br><a href="#/activities/${encodeURIComponent(it.a.id)}">Feedback →</a>`)
        .addTo(layer);
    }
    el.querySelector('#m-count').textContent = `${items.length} activities`;
    el.querySelector('#m-dist').textContent = `${fmtKm(items.reduce((s, x) => s + x.a.distance, 0), 0)} with GPS`;

    const regions = regionsOf(items);
    const fit = (r) => map.fitBounds(L.latLngBounds(r.items.flatMap((x) => x.pts)), { padding: [40, 40], maxZoom: 15 });
    el.querySelector('#m-regions').innerHTML = regions.slice(0, 8).map((r, i) => `<button data-r="${i}"><span>${r.lat.toFixed(2)}, ${r.lng.toFixed(2)}</span><span class="muted">${r.items.length}</span></button>`).join('') || '<span class="muted small">None</span>';
    el.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => fit(regions[Number(b.dataset.r)])));
    if (first && regions.length) { fit(regions[0]); first = false; }
  };

  el.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => {
    group = b.dataset.g;
    el.querySelectorAll('[data-g]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    draw();
  }));
  el.querySelector('#m-year').addEventListener('change', (e) => { year = e.target.value; draw(); });
  el.querySelector('#m-op').addEventListener('input', (e) => { opacity = Number(e.target.value); layer.eachLayer((l) => l.setStyle({ opacity })); });

  draw();
  // Region names via reverse geocoding are deliberately not used (no third-party lookups of your locations).
  setTimeout(() => map.invalidateSize(), 0);
  return () => map.remove();
}

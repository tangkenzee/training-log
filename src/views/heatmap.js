import L from 'leaflet';
import { store } from '../store.js';
import { decode } from '../lib/polyline.js';
import { localDate } from '../lib/dates.js';
import { fmtKm, fmtDate, fmtDuration, escapeHtml } from '../lib/format.js';
import { groupOf } from '../lib/activity-types.js';
import { cssVar } from '../lib/charts.js';

export const fullBleed = true;

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
// Only providers that need no API key. (CARTO's basemaps now answer "API key required".)
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const BASEMAPS = {
  dark: { name: 'Dark', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: OSM, dark: true, filter: 'invert(1) hue-rotate(180deg) brightness(0.9) contrast(0.85) saturate(0.4)' },
  streets: { name: 'Streets', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: OSM },
  grey: { name: 'Grey', url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, attribution: 'Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors', maxZoom: 16 },
  satellite: { name: 'Satellite', url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics', dark: true, maxZoom: 18 },
};
// If a provider fails (blocked, down, rate-limited), try one on a different host.
const FALLBACK = { dark: ['grey', 'satellite'], streets: ['grey', 'satellite'], grey: ['dark', 'satellite'], satellite: ['dark', 'grey'] };
const BASEMAP_KEY = 'tl.basemap.v2';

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
        <label class="field">Base map
          <select id="m-base">${Object.entries(BASEMAPS).map(([k, b]) => `<option value="${k}">${b.name}</option>`).join('')}</select>
        </label>
        <div id="m-tilemsg" class="small" hidden></div>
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

  // ---- base map with automatic fallback ------------------------------------
  const msg = el.querySelector('#m-tilemsg');
  const baseSelect = el.querySelector('#m-base');
  let tiles = null, tried = new Set(), redraw = () => {};
  const setBase = (key, { auto = false } = {}) => {
    const b = BASEMAPS[key];
    tried.add(key);
    tiles?.remove();
    baseSelect.value = key;
    let loaded = 0, failed = 0;
    tiles = L.tileLayer(b.url, { attribution: b.attribution, subdomains: b.subdomains || 'abc', maxZoom: 19, maxNativeZoom: b.maxZoom || 19, crossOrigin: false });
    tiles.on('tileload', () => { loaded++; if (!auto) msg.hidden = true; });
    tiles.on('tileerror', () => {
      failed++;
      if (loaded || failed < 4) return;
      const next = FALLBACK[key].find((k) => !tried.has(k));
      if (next) {
        msg.hidden = false;
        msg.innerHTML = `<span class="muted">${b.name} map tiles didn't load, so switched to ${BASEMAPS[next].name}.</span>`;
        setBase(next, { auto: true });
        redraw();
      } else {
        msg.hidden = false;
        msg.innerHTML = `<b>Map tiles are being blocked.</b> <span class="muted">A content blocker, VPN or network filter is probably stopping them. Try allowing this site, or another network.</span>`;
      }
    });
    tiles.addTo(map).bringToBack();
    tiles.getContainer().style.filter = b.filter || '';
    el.querySelector('.map-wrap').classList.toggle('on-light', !b.dark);
  };
  const saved = localStorage.getItem(BASEMAP_KEY);
  setBase(BASEMAPS[saved] ? saved : light ? 'streets' : 'dark');
  baseSelect.addEventListener('change', () => { tried = new Set(); localStorage.setItem(BASEMAP_KEY, baseSelect.value); setBase(baseSelect.value); draw(); });
  const renderer = L.canvas({ padding: 0.5, tolerance: 6 });
  let layer = L.layerGroup().addTo(map);
  let first = true;

  const draw = () => {
    layer.clearLayers();
    const items = withGps.filter((x) => (group === 'All' || groupOf(x.a) === group) && (year === 'all' || localDate(x.a).startsWith(year)));
    const color = el.querySelector('.map-wrap').classList.contains('on-light') ? '#d9581a' : '#ff7a2f';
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

  redraw = draw;
  draw();
  setTimeout(() => map.invalidateSize(), 0);
  return () => map.remove();
}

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
// Vector maps (OpenFreeMap) are drawn by the browser, so they're sharp on high-DPI screens;
// raster OSM tiles exist only at standard resolution and look blurry there.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const OFM = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';
const BASEMAPS = {
  dark: { name: 'Dark', vector: 'https://tiles.openfreemap.org/styles/dark', attribution: OFM, dark: true },
  light: { name: 'Light', vector: 'https://tiles.openfreemap.org/styles/positron', attribution: OFM },
  streets: { name: 'Streets', vector: 'https://tiles.openfreemap.org/styles/liberty', attribution: OFM },
  satellite: { name: 'Satellite', url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics', dark: true, maxZoom: 19 },
  osm: { name: 'Classic (OSM, not high-res)', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: OSM },
};
// If a map fails (blocked, down, no WebGL), try one on a different host.
const FALLBACK = { dark: ['osm', 'satellite'], light: ['osm', 'satellite'], streets: ['osm', 'satellite'], satellite: ['osm', 'dark'], osm: ['satellite', 'dark'] };
const BASEMAP_KEY = 'tl.basemap.v3';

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
      <aside class="map-panel${matchMedia('(max-width: 720px)').matches ? ' collapsed' : ''}">
        <button class="map-toggle" type="button" aria-label="Show or hide map options">Options</button>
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

  const panel = el.querySelector('.map-panel');
  const toggle = el.querySelector('.map-toggle');
  const syncToggle = () => { toggle.textContent = panel.classList.contains('collapsed') ? 'Options' : 'Hide'; toggle.setAttribute('aria-expanded', !panel.classList.contains('collapsed')); };
  toggle.addEventListener('click', () => { panel.classList.toggle('collapsed'); syncToggle(); });
  syncToggle();

  if (!withGps.length) {
    el.querySelector('.map-panel').insertAdjacentHTML('beforeend', '<p class="muted small">No activities with GPS data yet.</p>');
  }

  const light = matchMedia('(prefers-color-scheme: light)').matches;
  const map = L.map(el.querySelector('#map'), { preferCanvas: true, zoomControl: false, worldCopyJump: true }).setView([20, 0], 2);
  L.control.zoom({ position: 'topright' }).addTo(map);

  // ---- base map with automatic fallback ------------------------------------
  const msg = el.querySelector('#m-tilemsg');
  const baseSelect = el.querySelector('#m-base');
  let tiles = null, tried = new Set(), redraw = () => {}, gen = 0, removed = false;
  const fail = (key) => {
    const next = FALLBACK[key].find((k) => !tried.has(k));
    msg.hidden = false;
    if (next) {
      msg.innerHTML = `<span class="muted">The ${BASEMAPS[key].name} map didn't load, so switched to ${BASEMAPS[next].name}.</span>`;
      setBase(next, { auto: true });
      redraw();
    } else {
      msg.innerHTML = `<b>Map tiles are being blocked.</b> <span class="muted">A content blocker, VPN or network filter is probably stopping them. Try allowing this site, or another network.</span>`;
    }
  };
  async function setBase(key, { auto = false } = {}) {
    const b = BASEMAPS[key];
    const my = ++gen;
    tried.add(key);
    tiles?.remove();
    tiles = null;
    baseSelect.value = key;
    if (!auto) msg.hidden = true;
    el.querySelector('.map-wrap').classList.toggle('on-light', !b.dark);

    if (b.vector) {
      let layer;
      try {
        const { maplibreGL } = await import('../lib/maplibre.js');
        if (my !== gen || removed) return;
        layer = maplibreGL({ style: b.vector, attribution: b.attribution, interactive: false });
        layer.addTo(map);
      } catch (e) {
        console.warn('Vector map unavailable:', e);
        return my === gen && fail(key);
      }
      tiles = layer;
      const gl = layer.getMaplibreMap();
      let ok = false, errors = 0;
      gl.on('load', () => { ok = true; });
      gl.on('error', (e) => {
        console.warn('Map error:', e?.error?.message || e);
        if (my !== gen || ok) return;
        if (++errors >= 3 || /style/i.test(String(e?.error?.message))) { errors = -1e9; fail(key); }
      });
      // A style that never loads (blocked request) shows no error in some browsers.
      setTimeout(() => { if (my === gen && !ok && !removed) fail(key); }, 8000);
      return;
    }

    let loaded = 0, failed = 0;
    const t = L.tileLayer(b.url, { attribution: b.attribution, maxZoom: 19, maxNativeZoom: b.maxZoom || 19 });
    t.on('tileload', () => { loaded++; });
    t.on('tileerror', () => { if (++failed >= 4 && !loaded && my === gen) { failed = -1e9; fail(key); } });
    t.addTo(map).bringToBack();
    tiles = t;
  }
  const saved = localStorage.getItem(BASEMAP_KEY);
  setBase(BASEMAPS[saved] ? saved : light ? 'light' : 'dark');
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
  return () => { removed = true; map.remove(); };
}

// A big map of one activity's route, opened from its thumbnail. Leaflet is
// loaded only when someone opens a map.
import { decode } from '../lib/polyline.js';
import { localDate } from '../lib/dates.js';
import { fmtKm, fmtPace, fmtDuration, fmtDate, paceOf, escapeHtml } from '../lib/format.js';
import { groupOf } from '../lib/activity-types.js';

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export async function openRoute(a) {
  const ride = groupOf(a) === 'Ride';
  const speed = ride ? `${((a.distance / a.moving_time) * 3.6).toFixed(1)} km/h` : fmtPace(paceOf(a));
  const dlg = document.createElement('dialog');
  dlg.className = 'route-dlg';
  dlg.setAttribute('aria-label', `Route of ${a.name}`);
  dlg.innerHTML = `
    <div class="route-head">
      <div>
        <h2>${escapeHtml(a.name)}</h2>
        <p class="muted small">${fmtDate(localDate(a), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${fmtKm(a.distance)} · ${fmtDuration(a.moving_time)} · ${speed}</p>
      </div>
      <button class="btn" data-close>Close</button>
    </div>
    <div class="route-map" id="route-map"><p class="muted small">Loading map…</p></div>`;
  document.body.append(dlg);
  dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  let map;
  dlg.addEventListener('close', () => { map?.remove(); dlg.remove(); });
  dlg.showModal();

  const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
  if (!dlg.open) return;
  const box = dlg.querySelector('#route-map');
  box.innerHTML = '';
  const pts = decode(a.polyline);
  map = L.map(box, { zoomControl: true, attributionControl: true });
  L.tileLayer(ESRI, { maxZoom: 19, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics' }).addTo(map);
  const line = L.polyline(pts, { color: '#ff7a2f', weight: 4, opacity: 0.95 }).addTo(map);
  const dot = (p, fill, label) => L.circleMarker(p, { radius: 7, color: '#fff', weight: 2, fillColor: fill, fillOpacity: 1 }).bindTooltip(label).addTo(map);
  dot(pts[0], '#0aac23', 'Start');
  dot(pts[pts.length - 1], '#dc3c3d', 'Finish');
  map.fitBounds(line.getBounds(), { padding: [24, 24] });
}

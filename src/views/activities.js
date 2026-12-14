import { store } from '../store.js';
import { decode } from '../lib/polyline.js';
import { localDate } from '../lib/dates.js';
import { fmtKm, fmtPace, fmtDuration, fmtDate, paceOf, escapeHtml } from '../lib/format.js';
import { groupOf, typeOf } from '../lib/activity-types.js';

const ICONS = { pr: '★', good: '✓', warn: '!', info: 'i', summary: '≡' };
const KIND_LABEL = { pr: 'Record', good: 'Good', warn: 'Caution', info: 'Note', summary: 'Summary' };

export function feedbackHtml(fb) {
  if (!fb?.items?.length) return '<p class="muted small">No feedback for this one.</p>';
  return `<ul class="fb-list">${fb.items
    .map((i) => `<li class="fb ${i.kind}"><span class="ico" role="img" aria-label="${KIND_LABEL[i.kind]}">${ICONS[i.kind]}</span><div><b>${escapeHtml(i.title)}</b><p>${escapeHtml(i.text)}</p></div></li>`)
    .join('')}</ul>`;
}

export function routeSvg(polyline, size = 96) {
  if (!polyline) return '<span class="muted small">No GPS</span>';
  const pts = decode(polyline);
  if (pts.length < 2) return '<span class="muted small">No GPS</span>';
  const lats = pts.map((p) => p[0]), lngs = pts.map((p) => p[1]);
  const midLat = ((Math.min(...lats) + Math.max(...lats)) / 2) * (Math.PI / 180);
  const xs = lngs.map((l) => l * Math.cos(midLat)), ys = lats.map((l) => -l);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;
  const pad = 10, s = (size - pad * 2) / span;
  const offX = (size - (Math.max(...xs) - minX) * s) / 2, offY = (size - (Math.max(...ys) - minY) * s) / 2;
  const d = xs.map((x, i) => `${i ? 'L' : 'M'}${(offX + (x - minX) * s).toFixed(1)},${(offY + (ys[i] - minY) * s).toFixed(1)}`).join('');
  return `<svg viewBox="0 0 ${size} ${size}" width="100%" height="100%" aria-hidden="true"><path d="${d}"/></svg>`;
}

const PAGE = 25;

export function render(el, [focusId]) {
  let shown = PAGE, query = '', kind = 'all';
  const recent = Date.now() - 3 * 86400000;
  const newIds = new Set([...(store.meta.new_ids || []), ...store.activities.filter((a) => a.synced_at && Date.parse(a.synced_at) > recent).map((a) => a.id)]);

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Activities & feedback</h1><div class="muted small">Feedback is generated automatically when each new activity syncs.</div></div>
      <div class="row">
        <input type="search" id="q" placeholder="Search name or type…" aria-label="Search activities" />
        <select id="kind" aria-label="Filter by feedback">
          <option value="all">All feedback</option>
          <option value="pr">Records & milestones</option>
          <option value="warn">Cautions</option>
          <option value="good">Positives</option>
        </select>
      </div>
    </div>
    <section class="card" id="list"></section>`;

  const list = el.querySelector('#list');
  const draw = () => {
    const q = query.toLowerCase();
    const acts = store.activities
      .slice()
      .reverse()
      .filter((a) => !q || a.name.toLowerCase().includes(q) || typeOf(a).toLowerCase().includes(q))
      .filter((a) => kind === 'all' || a.feedback?.items?.some((i) => i.kind === kind));
    if (!acts.length) { list.innerHTML = '<div class="empty">No matching activities.</div>'; return; }
    list.innerHTML =
      acts.slice(0, shown).map((a) => {
        const ride = groupOf(a) === 'Ride';
        return `<article class="act" id="a-${escapeHtml(a.id)}">
          <div class="thumb">${routeSvg(a.polyline)}</div>
          <div>
            <div class="act-title">
              <h3>${escapeHtml(a.name)}</h3>
              ${newIds.has(a.id) ? '<span class="chip new">New</span>' : ''}
              <span class="chip">${escapeHtml(typeOf(a))}</span>
              <span class="muted small">${fmtDate(localDate(a), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${a.start_date_local.slice(11, 16)}</span>
              ${a.url ? `<a class="small" href="${a.url}" target="_blank" rel="noopener">View on ${a.source === 'strava' ? 'Strava' : 'intervals.icu'} ↗</a>` : ''}
            </div>
            <div class="metrics">
              ${a.distance ? `<div><span>Distance</span><strong>${fmtKm(a.distance, 2)}</strong></div>` : ''}
              <div><span>Moving time</span><strong>${fmtDuration(a.moving_time)}</strong></div>
              ${a.distance ? `<div><span>${ride ? 'Speed' : 'Pace'}</span><strong>${ride ? ((a.distance / a.moving_time) * 3.6).toFixed(1) + ' km/h' : fmtPace(paceOf(a))}</strong></div>` : ''}
              ${a.total_elevation_gain ? `<div><span>Elevation</span><strong>${Math.round(a.total_elevation_gain)} m</strong></div>` : ''}
              ${a.average_heartrate ? `<div><span>Avg HR</span><strong>${Math.round(a.average_heartrate)} bpm</strong></div>` : ''}
              ${a.training_load != null ? `<div><span>Load</span><strong>${a.training_load}</strong></div>` : ''}
            </div>
            ${feedbackHtml(a.feedback)}
          </div>
        </article>`;
      }).join('') +
      (acts.length > shown ? `<div class="row" style="justify-content:center;margin-top:18px"><button class="btn" id="more">Show more (${acts.length - shown} left)</button></div>` : '');
    list.querySelector('#more')?.addEventListener('click', () => { shown += PAGE; draw(); });
  };

  el.querySelector('#q').addEventListener('input', (e) => { query = e.target.value; shown = PAGE; draw(); });
  el.querySelector('#kind').addEventListener('change', (e) => { kind = e.target.value; shown = PAGE; draw(); });
  draw();
  if (focusId) document.getElementById(`a-${focusId}`)?.scrollIntoView({ block: 'center' });
}

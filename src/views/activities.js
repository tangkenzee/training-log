import { store } from '../store.js';
import { decode } from '../lib/polyline.js';
import { localDate, today } from '../lib/dates.js';
import { fmtKm, fmtPace, fmtDuration, fmtDate, fmtNum, paceOf, escapeHtml } from '../lib/format.js';
import { DEFAULT_FILTERS, DIST, FEEDBACK, SORTS, periodOptions, typeOptions, applyFilters, activeCount, totalsOf } from '../lib/filters.js';
import { groupOf, typeOf } from '../lib/activity-types.js';
import { openRoute } from './route.js';

const ICONS = { pr: '★', good: '✓', warn: '!', info: 'i', summary: '≡' };
const KIND_LABEL = { pr: 'Record', good: 'Good', warn: 'Caution', info: 'Note', summary: 'Summary' };

const fbItem = (i) => `<li class="fb ${i.kind}"><span class="ico" role="img" aria-label="${KIND_LABEL[i.kind]}">${ICONS[i.kind]}</span><div><b>${escapeHtml(i.title)}</b><p>${escapeHtml(i.text)}</p></div></li>`;

export function feedbackHtml(fb) {
  if (!fb?.items?.length) return '<p class="muted small">No feedback for this one.</p>';
  return `<ul class="fb-list">${fb.items.map(fbItem).join('')}</ul>`;
}

// Records and cautions first; the stats summary becomes a muted one-liner; extras fold away.
const ORDER = { pr: 0, warn: 1, good: 2, info: 3 };
function feedbackCompact(fb, keep = 2) {
  const items = (fb?.items || []).filter((i) => i.kind !== 'summary').sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  const summary = fb?.items?.find((i) => i.kind === 'summary');
  const shown = items.slice(0, keep), rest = items.slice(keep);
  return `${summary ? `<p class="act-summary">${escapeHtml(summary.text)}</p>` : ''}
    ${shown.length ? `<ul class="fb-list">${shown.map(fbItem).join('')}</ul>` : ''}
    ${rest.length ? `<details class="fb-more"><summary>${rest.length} more note${rest.length > 1 ? 's' : ''}</summary><ul class="fb-list">${rest.map(fbItem).join('')}</ul></details>` : ''}`;
}

const sourceLink = (a) => {
  if (!a.url) return '';
  const site = a.url.includes('strava.com') ? 'Strava' : a.url.includes('intervals.icu') ? 'intervals.icu' : 'source';
  return `<a class="small" href="${escapeHtml(a.url)}" target="_blank" rel="noopener">View on ${site} ↗</a>`;
};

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
const FILTER_KEY = 'tl.actfilters';
const VIEW_KEY = 'tl.actview';

const opts = (pairs, cur) => pairs.map(([v, l]) => `<option value="${escapeHtml(v)}"${v === cur ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('');

export function render(el, [focusId]) {
  let shown = PAGE;
  let f = { ...DEFAULT_FILTERS };
  try { f = { ...f, ...JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}') }; } catch { /* ignore */ }
  let view = localStorage.getItem(VIEW_KEY) || 'full';
  const day = today();
  const recent = Date.now() - 3 * 86400000;
  const newIds = new Set([...(store.meta.new_ids || []), ...store.activities.filter((a) => a.synced_at && Date.parse(a.synced_at) > recent).map((a) => a.id)]);
  const all = store.activities;
  const periods = periodOptions(all);
  if (!periods.some(([v]) => v === f.period)) f.period = 'all';
  const types = typeOptions(all);
  if (f.type !== 'all' && !types.some((t) => t.value === f.type)) f.type = 'all';

  // A deep link to one activity must be able to show it, whatever filters were left on.
  if (focusId) {
    const list = applyFilters(all, f, { today: day, newIds });
    const idx = list.findIndex((a) => a.id === focusId);
    if (idx < 0) f = { ...DEFAULT_FILTERS };
    const idx2 = applyFilters(all, f, { today: day, newIds }).findIndex((a) => a.id === focusId);
    if (idx2 >= shown) shown = Math.ceil((idx2 + 1) / PAGE) * PAGE;
  }

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Activities</h1><div class="muted small">Feedback is generated automatically for every activity.</div></div>
      <div class="seg" role="group" aria-label="List density">
        <button data-view="full" aria-pressed="${view === 'full'}">With feedback</button>
        <button data-view="compact" aria-pressed="${view === 'compact'}">Compact</button>
      </div>
    </div>
    <section class="filters card" aria-label="Filters">
      <div class="filter-types seg" role="group" aria-label="Activity type">
        <button data-type="all" aria-pressed="${f.type === 'all'}">All <span>${all.length}</span></button>
        ${types.map((t) => `<button data-type="${t.value}" aria-pressed="${f.type === t.value}">${t.label} <span>${t.count}</span></button>`).join('')}
      </div>
      <div class="filter-row">
        <label class="search"><span class="sr">Search</span><input type="search" id="f-q" placeholder="Search by name or shoe…" value="${escapeHtml(f.q)}" /></label>
        <label><span>When</span><select id="f-period">${opts(periods, f.period)}</select></label>
        <label><span>Distance</span><select id="f-dist">${opts(Object.entries(DIST).map(([k, v]) => [k, v.label]), f.dist)}</select></label>
        <label><span>Feedback</span><select id="f-fb">${opts(Object.entries(FEEDBACK), f.fb)}</select></label>
        <label><span>Sort</span><select id="f-sort">${opts(Object.entries(SORTS), f.sort)}</select></label>
      </div>
      <div class="filter-summary">
        <div id="f-totals" class="tabular" aria-live="polite"></div>
        <button class="link" id="f-reset" hidden>Clear filters</button>
      </div>
    </section>
    <section class="card" id="list"></section>`;

  const list = el.querySelector('#list');
  const save = () => sessionStorage.setItem(FILTER_KEY, JSON.stringify(f));

  const card = (a) => {
    const ride = groupOf(a) === 'Ride';
    const date = fmtDate(localDate(a), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const metrics = `
      ${a.distance ? `<div><span>Distance</span><strong>${fmtKm(a.distance, 2)}</strong></div>` : ''}
      <div><span>Time</span><strong>${fmtDuration(a.moving_time)}</strong></div>
      ${a.distance ? `<div><span>${ride ? 'Speed' : 'Pace'}</span><strong>${ride ? ((a.distance / a.moving_time) * 3.6).toFixed(1) + ' km/h' : fmtPace(paceOf(a))}</strong></div>` : ''}
      ${a.total_elevation_gain ? `<div><span>Climb</span><strong>${Math.round(a.total_elevation_gain)} m</strong></div>` : ''}
      ${a.average_heartrate ? `<div><span>Avg HR</span><strong>${Math.round(a.average_heartrate)} bpm</strong></div>` : ''}
      ${a.training_load != null ? `<div><span>Load</span><strong>${a.training_load}</strong></div>` : ''}`;
    const flags = (a.feedback?.items || []).filter((i) => i.kind === 'pr' || i.kind === 'warn');
    return `<article class="act${view === 'compact' ? ' compact' : ''}${a.id === focusId ? ' focus' : ''}" id="a-${escapeHtml(a.id)}">
      ${a.polyline ? `<button class="thumb thumb-btn" data-map="${escapeHtml(a.id)}" aria-label="Show the route of ${escapeHtml(a.name)} on a map">${routeSvg(a.polyline)}</button>` : `<div class="thumb">${routeSvg(a.polyline)}</div>`}
      <div class="act-body">
        <div class="act-title">
          <h2 class="act-name">${escapeHtml(a.name)}</h2>
          ${newIds.has(a.id) ? '<span class="chip new">New</span>' : ''}
          <span class="chip">${escapeHtml(typeOf(a))}</span>
          ${view === 'compact' ? flags.slice(0, 2).map((i) => `<span class="chip ${i.kind}" title="${escapeHtml(i.text)}">${ICONS[i.kind]} ${escapeHtml(i.title)}</span>`).join('') : ''}
        </div>
        <div class="act-meta muted small">${date} · ${a.start_date_local.slice(11, 16)}${typeof a.temp === 'number' ? ` · ${Math.round(a.temp)}°C`.replace('-', '−') : ''}${a.gear ? ` · ${ride ? '🚲' : '👟'} ${escapeHtml(a.gear)}` : ''}${a.url ? ' · ' + sourceLink(a) : ''}</div>
        <div class="metrics">${metrics}</div>
        ${view === 'compact' ? '' : feedbackCompact(a.feedback)}
      </div>
    </article>`;
  };

  const draw = () => {
    const acts = applyFilters(all, f, { today: day, newIds });
    const t = totalsOf(acts);
    const n = activeCount(f);
    el.querySelector('#f-totals').innerHTML = acts.length
      ? `<b>${fmtNum(t.count)}</b> ${t.count === 1 ? 'activity' : 'activities'} · <b>${fmtNum(t.distance / 1000, 0)}</b> km · <b>${fmtDuration(t.time)}</b>${t.elevation ? ` · <b>${fmtNum(t.elevation, 0)}</b> m climbed` : ''}`
      : '';
    const reset = el.querySelector('#f-reset');
    reset.hidden = !n;
    reset.textContent = `Clear ${n} filter${n > 1 ? 's' : ''}`;
    el.querySelectorAll('.filter-row select').forEach((s) => s.classList.toggle('on', s.id !== 'f-sort' && s.selectedIndex > 0));
    if (!acts.length) {
      list.innerHTML = `<div class="empty">No activities match these filters.<br><button class="btn" id="f-reset2" style="margin-top:12px">Clear filters</button></div>`;
      list.querySelector('#f-reset2').addEventListener('click', clear);
      return;
    }
    list.innerHTML = acts.slice(0, shown).map(card).join('') +
      (acts.length > shown ? `<div class="row" style="justify-content:center;margin-top:18px"><button class="btn" id="more">Show ${Math.min(PAGE, acts.length - shown)} more <span class="muted">(${acts.length - shown} left)</span></button></div>` : '');
    list.querySelector('#more')?.addEventListener('click', () => { shown += PAGE; draw(); });
    list.querySelectorAll('[data-map]').forEach((b) => b.addEventListener('click', () => {
      const a = all.find((x) => x.id === b.dataset.map);
      if (a) openRoute(a);
    }));
  };
  const update = (patch) => { f = { ...f, ...patch }; shown = PAGE; save(); draw(); };
  const clear = () => {
    f = { ...DEFAULT_FILTERS, sort: f.sort };
    el.querySelector('#f-q').value = '';
    for (const [id, k] of [['f-period', 'period'], ['f-dist', 'dist'], ['f-fb', 'fb']]) el.querySelector('#' + id).value = f[k];
    el.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.type === 'all'));
    update({});
  };

  el.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => {
    el.querySelectorAll('[data-type]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    update({ type: b.dataset.type });
  }));
  el.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    view = b.dataset.view; localStorage.setItem(VIEW_KEY, view);
    el.querySelectorAll('[data-view]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    draw();
  }));
  el.querySelector('#f-q').addEventListener('input', (e) => update({ q: e.target.value }));
  for (const [id, k] of [['f-period', 'period'], ['f-dist', 'dist'], ['f-fb', 'fb'], ['f-sort', 'sort']]) {
    el.querySelector('#' + id).addEventListener('change', (e) => update({ [k]: e.target.value }));
  }
  el.querySelector('#f-reset').addEventListener('click', clear);
  draw();
  if (focusId) document.getElementById(`a-${focusId}`)?.scrollIntoView({ block: 'center' });
}

// "Your shoes" / "Your bikes" on the dashboard, from the gear Strava records on each activity.
import { store, setGear } from '../store.js';
import { gearSummary, wear } from '../lib/gear.js';
import { fmtDate, fmtNum, escapeHtml } from '../lib/format.js';
import { daysBetween, today } from '../lib/dates.js';

const NOUN = { Run: 'run', Walk: 'walk', Ride: 'ride', Other: 'activity' };
const ago = (iso) => {
  const n = daysBetween(iso.slice(0, 10), today());
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : `on ${fmtDate(iso)}`;
};

/** The gear card for the dashboard's sport filter, or '' if there's no gear for it. */
export function gearCardHtml(group) {
  const all = gearSummary(store.activities, store.gear).filter((g) => group === 'All' || g.kind === group);
  if (!all.length) return '';
  const active = all.filter((g) => !g.retired), retired = all.filter((g) => g.retired);
  const title = all.every((g) => g.isShoe) ? 'Your shoes' : all.every((g) => !g.isShoe) ? 'Your bikes' : 'Your gear';
  return `<section class="card gear-card" style="grid-column: 1 / -1">
    <div class="card-head"><div><h2>${title}</h2><p class="muted small">From the gear you picked on Strava.${all.some((g) => g.isShoe) ? ' Most running shoes last 500–800 km.' : ''}</p></div></div>
    ${active.length ? `<div class="gear-grid">${active.map(rowHtml).join('')}</div>` : '<p class="muted small">Everything here is retired. Pick shoes on Strava and add a new export to see them.</p>'}
    ${retired.length ? `<details class="gear-retired"><summary>Retired (${retired.length})</summary><div class="gear-grid">${retired.map(rowHtml).join('')}</div></details>` : ''}
  </section>`;
}

function rowHtml(g) {
  const w = g.retired ? 'ok' : wear(g);
  const note = g.retired ? `Retired after ${fmtNum(g.km)} km`
    : w === 'done' ? `Past ${fmtNum(g.limit)} km. Time for a new pair?`
    : w === 'soon' ? `${fmtNum(g.limit - g.km)} km to go. Start looking for the next pair.`
    : `Last used ${ago(g.last)}`;
  return `<div class="gear ${w}${g.retired ? ' is-retired' : ''}">
    <div class="gear-top"><b class="gear-name">${escapeHtml(g.name)}</b><span class="gear-km">${fmtNum(g.km)}<small> km</small></span></div>
    ${g.limit ? `<div class="goal-bar gear-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${g.limit}" aria-valuenow="${Math.round(g.km)}" aria-label="${escapeHtml(g.name)} wear"><span style="width:${Math.min(100, (g.km / g.limit) * 100).toFixed(1)}%"></span></div>` : ''}
    <div class="gear-meta"><span>${g.count} ${NOUN[g.kind]}${g.count === 1 ? '' : 's'} · since ${fmtDate(g.first, { month: 'short', year: 'numeric' })}</span><button class="link-btn" data-gear="${escapeHtml(g.id)}" aria-label="Edit ${escapeHtml(g.name)}">Edit</button></div>
    <div class="gear-note">${note}</div>
  </div>`;
}

export function bindGear(root, onDone) {
  root.querySelectorAll('[data-gear]').forEach((b) => b.addEventListener('click', () => {
    const g = gearSummary(store.activities, store.gear).find((x) => x.id === b.dataset.gear);
    if (g) openForm(g, onDone);
  }));
}

function openForm(g, onDone) {
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<form method="dialog">
    <h2>${escapeHtml(g.name)}</h2>
    <p class="muted small">${fmtNum(g.km)} km over ${g.count} ${NOUN[g.kind]}${g.count === 1 ? '' : 's'}, ${fmtDate(g.first)} to ${fmtDate(g.last)}.</p>
    <div class="stack" style="gap:12px; margin-top:12px">
      <label class="field">${g.isShoe ? 'Replace after (km)' : 'Service or replace after (km, optional)'}<input name="limit" type="number" inputmode="numeric" min="1" max="100000" step="1" placeholder="${g.isShoe ? '700' : 'No limit'}" value="${g.customLimit ? g.limit : ''}" /></label>
      <label class="check"><input type="checkbox" name="retired" ${g.retired ? 'checked' : ''} /> Retired, I don’t use ${g.isShoe ? 'these' : 'this'} any more</label>
    </div>
    <div class="actions">
      <button class="btn" value="cancel" formnovalidate>Cancel</button>
      <button class="btn primary" value="save">Save</button>
    </div>
  </form>`;
  document.body.append(dlg);
  const form = dlg.querySelector('form');
  form.addEventListener('submit', (e) => {
    if (e.submitter?.value !== 'save') return;
    const others = store.gear.filter((p) => p.id !== g.id);
    const limit = Number(form.limit.value) || null, retired = form.retired.checked;
    setGear(limit || retired ? [...others, { name: g.name, limit_km: limit, retired }] : others);
    onDone?.();
  });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

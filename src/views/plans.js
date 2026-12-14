import { store, setPlans, onChange, downloadFile, toast } from '../store.js';
import { generatePlan, emptyPlan, planProgress, planRange, isPlanActive, WORKOUT_TYPES, GOALS, newId } from '../lib/plans.js';
import { addDays, today, weekStart, daysBetween } from '../lib/dates.js';
import { fmtDate, fmtKm, fmtNum, escapeHtml } from '../lib/format.js';
import { makeChart, theme, barStyle } from '../lib/charts.js';
import { isRun, typeOf } from '../lib/activity-types.js';

const STATUS = { done: '✓', partial: '½', missed: '✗', today: '•', upcoming: '' };

export function render(el, [planId]) {
  let charts = [];
  const draw = () => {
    charts.forEach((c) => c.destroy());
    charts = [];
    const plan = planId && store.plans.find((p) => p.id === planId);
    if (planId && !plan) { el.innerHTML = `<div class="empty">Plan not found. <a href="#/plans">Back to plans</a></div>`; return; }
    if (plan) charts = renderPlan(el, plan);
    else renderList(el);
  };
  draw();
  const off = onChange(draw);
  return () => { off(); charts.forEach((c) => c.destroy()); };
}

// ---------------------------------------------------------------------------
function renderList(el) {
  const day = today();
  const recentWeekly = (() => {
    const runs = store.activities.filter((a) => isRun(a) && a.start_date_local.slice(0, 10) >= addDays(day, -28));
    return Math.round(runs.reduce((s, a) => s + a.distance, 0) / 4000) || 20;
  })();
  const plans = store.plans.slice().sort((a, b) => (isPlanActive(b) - isPlanActive(a)) || (planRange(b).end || '').localeCompare(planRange(a).end || ''));

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Training plans</h1><div class="muted small">${store.mode === 'google' ? 'Plans are saved to your Google Drive.' : 'Plans are saved in this browser.'} Every run is checked against the plan for that day.</div></div>
    </div>
    <div class="stack">
      ${plans.length ? plans.map((p) => planCard(p, day)).join('') : '<div class="card muted">No plans yet. Got a race coming up? Build one below and the site will check every run against it.</div>'}
      <section class="card">
        <div class="card-head"><div><h2>Create a plan</h2><p class="muted small">Builds about 10% per week, cuts back every 4th week, then tapers before race day. You can edit every workout afterwards.</p></div></div>
        <form id="gen" class="stack">
          <div class="form-grid">
            <label class="field">Plan name<input name="name" placeholder="e.g. Autumn 10K" /></label>
            <label class="field">Goal<select name="goal">${Object.entries(GOALS).map(([k, g]) => `<option value="${k}" ${k === 'half' ? 'selected' : ''}>${g.label}</option>`).join('')}</select></label>
            <label class="field">Race date<input name="raceDate" type="date" required value="${addDays(day, 84)}" min="${addDays(day, 7)}" /></label>
            <label class="field">Start date<input name="startDate" type="date" required value="${addDays(weekStart(day), 7)}" /></label>
            <label class="field">Current weekly km<input name="weeklyKm" type="number" min="5" max="200" value="${recentWeekly}" /></label>
            <label class="field">Runs per week<select name="runsPerWeek">${[3, 4, 5, 6].map((n) => `<option ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <label class="field">Long run day<select name="longRunDay"><option value="sun">Sunday</option><option value="sat">Saturday</option></select></label>
          </div>
          <div class="row"><button class="btn primary" type="submit">Generate plan</button><button class="btn" type="button" id="blank">Start from a blank plan</button><span class="spacer"></span><label class="btn" style="cursor:pointer">Import JSON<input type="file" id="import" accept="application/json" hidden /></label></div>
        </form>
      </section>
    </div>`;

  el.querySelectorAll('[data-plan]').forEach((c) => c.addEventListener('click', () => (location.hash = `#/plans/${c.dataset.plan}`)));
  el.querySelector('#gen').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (f.raceDate <= f.startDate) return toast('Race date must be after the start date.');
    if (daysBetween(f.startDate, f.raceDate) > 7 * 30) return toast('Plans can be at most 30 weeks long.');
    const plan = generatePlan(f);
    setPlans([...store.plans, plan]);
    location.hash = `#/plans/${plan.id}`;
  });
  el.querySelector('#blank').addEventListener('click', () => {
    const plan = emptyPlan();
    setPlans([...store.plans, plan]);
    location.hash = `#/plans/${plan.id}`;
  });
  el.querySelector('#import').addEventListener('change', async (e) => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      const incoming = (data.plans || [data]).filter((p) => Array.isArray(p.workouts)).map((p) => ({ ...p, id: p.id || newId('plan') }));
      if (!incoming.length) throw new Error('No plans found in that file');
      const ids = new Set(incoming.map((p) => p.id));
      setPlans([...store.plans.filter((p) => !ids.has(p.id)), ...incoming]);
      toast(`Imported ${incoming.length} plan(s).`);
    } catch (err) { toast(`Import failed: ${err.message}`); }
  });
}

function planCard(p, day) {
  const pr = planProgress(p, store.activities, day);
  const { start, end } = planRange(p);
  const active = isPlanActive(p, day);
  const state = active ? `${pr.daysToGo} days to go` : end < day ? 'Finished' : `Starts ${fmtDate(start)}`;
  return `<section class="card plan-card" data-plan="${escapeHtml(p.id)}" tabindex="0">
    <div class="card-head">
      <div><h2>${escapeHtml(p.name)}</h2><p class="muted small">${GOALS[p.goal]?.label || 'Custom'} · ${fmtDate(start)} → ${fmtDate(end)} · ${p.workouts.length} workouts</p></div>
      <span class="chip ${active ? 'new' : ''}">${state}</span>
    </div>
    <div class="row small" style="gap:24px">
      <div><span class="muted">Completed</span> <b>${pr.compliance == null ? '–' : Math.round(pr.compliance * 100) + '%'}</b> <span class="muted">of ${pr.due} due</span></div>
      <div><span class="muted">Run so far</span> <b>${fmtNum(pr.doneKm, 0)} km</b> <span class="muted">/ ${fmtNum(pr.plannedKm, 0)} planned to date</span></div>
    </div>
    <div class="meter" style="margin-top:10px" role="img" aria-label="${Math.round(pr.pctElapsed * 100)}% of plan elapsed"><div style="width:${pr.pctElapsed * 100}%"></div></div>
  </section>`;
}

// ---------------------------------------------------------------------------
function renderPlan(el, plan) {
  const day = today();
  const pr = planProgress(plan, store.activities, day);
  const { start, end } = planRange(plan);
  const byDate = new Map(pr.rows.map((r) => [r.date, r]));
  const firstWeek = weekStart(start || day), lastWeek = weekStart(end || day);
  const weeks = [];
  for (let w = firstWeek; w <= lastWeek; w = addDays(w, 7)) weeks.push(w);
  const weekTotals = new Map(pr.weeks.map((w) => [w.week, w]));
  const actsByDate = new Map();
  for (const a of store.activities) { const d = a.start_date_local.slice(0, 10); if (!actsByDate.has(d)) actsByDate.set(d, []); actsByDate.get(d).push(a); }

  el.innerHTML = `
    <div class="page-head">
      <div>
        <a href="#/plans" class="small">← All plans</a>
        <h1 style="margin-top:4px">${escapeHtml(plan.name)}</h1>
        <div class="muted small">${GOALS[plan.goal]?.label || 'Custom plan'} · ${fmtDate(start)} → ${fmtDate(end)}${isPlanActive(plan, day) ? ` · ${pr.daysToGo} days to go` : ''}</div>
      </div>
      <div class="row">
        <button class="btn" id="edit-plan">Edit details</button>
        <button class="btn" id="export">Export</button>
        <button class="btn danger" id="delete">Delete</button>
      </div>
    </div>

    <div class="tiles">
      <div class="tile"><div class="label">Workouts completed</div><div class="value">${pr.compliance == null ? '–' : Math.round(pr.compliance * 100) + '%'}</div><div class="delta">${pr.rows.filter((r) => r.status === 'done').length} done · ${pr.rows.filter((r) => r.status === 'partial').length} partial · ${pr.rows.filter((r) => r.status === 'missed').length} missed</div></div>
      <div class="tile"><div class="label">Run during plan</div><div class="value">${fmtNum(pr.doneKm, 0)}<small>km</small></div><div class="delta">${fmtNum(pr.plannedKm, 0)} km planned to date</div></div>
      <div class="tile"><div class="label">Total planned</div><div class="value">${fmtNum(plan.workouts.reduce((s, w) => s + (w.distance_km || 0), 0), 0)}<small>km</small></div><div class="delta">${plan.workouts.length} workouts over ${weeks.length} weeks</div></div>
    </div>

    ${plan.notes ? `<p class="muted small" style="margin:0 0 16px">${escapeHtml(plan.notes)}</p>` : ''}

    <section class="card" style="margin-bottom:16px">
      <div class="card-head"><div><h2>Planned vs actual weekly distance</h2><p class="muted small">Actual includes every run that week, planned or not.</p></div></div>
      <div class="chart-box" style="height:220px"><canvas id="c-pva"></canvas></div>
    </section>

    <section class="card">
      <div class="card-head">
        <div><h2>Schedule</h2><p class="muted small">Click a day to add or edit a workout.</p></div>
        <div class="legend">
          <span><span class="st done">✓</span> Done (≥85% of distance)</span>
          <span><span class="st partial">½</span> Partial</span>
          <span><span class="st missed">✗</span> Missed</span>
        </div>
      </div>
      <div class="cal" id="cal">
        <div class="hd">Week</div>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="hd">${d}</div>`).join('')}<div class="hd" style="text-align:right">Run / plan</div>
        ${weeks.map((w, i) => {
          const tot = weekTotals.get(w) || { planned: 0, actual: 0 };
          return `<div class="wk">Wk ${i + 1}<br>${fmtDate(w, { day: 'numeric', month: 'short' })}</div>` +
            Array.from({ length: 7 }, (_, k) => {
              const d = addDays(w, k);
              const r = byDate.get(d);
              const extra = (actsByDate.get(d) || []).filter(isRun);
              if (!r) {
                const ran = extra.reduce((s, a) => s + a.distance, 0);
                return `<div class="day empty-day ${d === day ? 'today' : ''}" data-date="${d}"><span class="d">${d.slice(8)}</span>${ran ? `<span class="km">ran ${(ran / 1000).toFixed(1)}</span>` : ''}</div>`;
              }
              return `<div class="day ${r.status} ${d === day ? 'today' : ''}" data-date="${d}" title="${escapeHtml(r.description || '')}">
                <span class="d">${d.slice(8)}</span>
                <span class="st ${r.status}" aria-label="${r.status}">${STATUS[r.status]}</span>
                <span class="wt">${escapeHtml(WORKOUT_TYPES[r.type] || r.type)}</span>
                <span class="km">${r.distance_km ? `${r.distance_km} km` : ''}${r.doneKm ? ` · ran ${r.doneKm.toFixed(1)}` : ''}</span>
              </div>`;
            }).join('') +
            `<div class="tot"><b>${fmtNum(tot.actual, 0)}</b> / ${fmtNum(tot.planned, 0)}</div>`;
        }).join('')}
      </div>
    </section>

    <dialog id="dlg"></dialog>`;

  // ---- planned vs actual chart -----------------------------------------
  const t = theme();
  const chartWeeks = weeks.map((w) => weekTotals.get(w) || { week: w, planned: 0, actual: 0 });
  const chart = makeChart(el.querySelector('#c-pva'), {
    type: 'bar',
    data: {
      labels: weeks.map((w, i) => `Wk ${i + 1}`),
      datasets: [
        { label: 'Planned', data: chartWeeks.map((w) => +w.planned.toFixed(1)), ...barStyle(t.s2) },
        { label: 'Actual', data: chartWeeks.map((w, i) => (weeks[i] <= day ? +w.actual.toFixed(1) : null)), ...barStyle(t.s1) },
      ],
    },
    options: {
      datasets: { bar: { categoryPercentage: 0.7, barPercentage: 0.9 } },
      plugins: { legend: { display: true, position: 'top', align: 'end' }, tooltip: { callbacks: { title: (i) => `${i[0].label} · w/c ${fmtDate(weeks[i[0].dataIndex])}`, label: (i) => ` ${i.dataset.label}: ${i.parsed.y ?? '–'} km` } } },
      scales: { y: { ticks: { callback: (v) => `${v} km` } }, x: { ticks: { maxRotation: 0, autoSkipPadding: 8 } } },
    },
  });

  // ---- interactions --------------------------------------------------------
  const dlg = el.querySelector('#dlg');
  const update = (fn) => setPlans(store.plans.map((p) => (p.id === plan.id ? fn(structuredClone(p)) : p)));

  el.querySelectorAll('[data-date]').forEach((cell) => cell.addEventListener('click', () => {
    const date = cell.dataset.date;
    const w = plan.workouts.find((x) => x.date === date);
    const r = byDate.get(date);
    const ran = (actsByDate.get(date) || []);
    dlg.innerHTML = `<form method="dialog" id="wf">
      <h2>${w ? 'Edit workout' : 'Add workout'} · ${fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}</h2>
      <div class="stack" style="gap:12px">
        <label class="field">Type<select name="type">${Object.entries(WORKOUT_TYPES).map(([k, v]) => `<option value="${k}" ${w?.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="field">Distance (km)<input name="distance_km" type="number" step="0.5" min="0" value="${w?.distance_km ?? 5}" /></label>
        <label class="field">Description<textarea name="description">${escapeHtml(w?.description || '')}</textarea></label>
        ${ran.length ? `<div class="small"><span class="muted">Logged that day:</span> ${ran.map((a) => `${escapeHtml(a.name)} (${escapeHtml(typeOf(a))}, ${fmtKm(a.distance)})`).join(', ')}${r ? ` · <b>${r.status}</b>` : ''}</div>` : ''}
      </div>
      <div class="actions">
        ${w ? '<button class="btn danger" value="delete" style="margin-right:auto">Remove</button>' : ''}
        <button class="btn" value="cancel" formnovalidate>Cancel</button>
        <button class="btn primary" value="save">Save</button>
      </div>
    </form>`;
    dlg.showModal();
    dlg.querySelector('#wf').addEventListener('submit', (e) => {
      const action = e.submitter?.value;
      const f = Object.fromEntries(new FormData(e.target));
      if (action === 'save') {
        update((p) => {
          const item = { id: w?.id || newId('w'), date, type: f.type, distance_km: Number(f.distance_km) || 0, description: f.description.trim() };
          p.workouts = [...p.workouts.filter((x) => x.date !== date), item].sort((a, b) => a.date.localeCompare(b.date));
          if (date < p.start_date) p.start_date = date;
          if (date > p.race_date) p.race_date = date;
          return p;
        });
      } else if (action === 'delete') {
        update((p) => ({ ...p, workouts: p.workouts.filter((x) => x.date !== date) }));
      }
    });
  }));

  el.querySelector('#edit-plan').addEventListener('click', () => {
    dlg.innerHTML = `<form method="dialog" id="pf">
      <h2>Plan details</h2>
      <div class="stack" style="gap:12px">
        <label class="field">Name<input name="name" required value="${escapeHtml(plan.name)}" /></label>
        <div class="form-grid">
          <label class="field">Start date<input name="start_date" type="date" value="${plan.start_date}" /></label>
          <label class="field">End / race date<input name="race_date" type="date" value="${plan.race_date}" /></label>
        </div>
        <label class="field">Notes<textarea name="notes">${escapeHtml(plan.notes || '')}</textarea></label>
        <label class="field">Shift every workout by (days)<input name="shift" type="number" value="0" /></label>
      </div>
      <div class="actions"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>
    </form>`;
    dlg.showModal();
    dlg.querySelector('#pf').addEventListener('submit', (e) => {
      if (e.submitter?.value !== 'save') return;
      const f = Object.fromEntries(new FormData(e.target));
      const shift = Number(f.shift) || 0;
      update((p) => ({
        ...p,
        name: f.name.trim() || p.name,
        notes: f.notes,
        start_date: addDays(f.start_date || p.start_date, shift),
        race_date: addDays(f.race_date || p.race_date, shift),
        workouts: p.workouts.map((w) => ({ ...w, date: addDays(w.date, shift) })),
      }));
    });
  });

  el.querySelector('#export').addEventListener('click', () => downloadFile(`${plan.name.replace(/\W+/g, '-').toLowerCase()}.json`, JSON.stringify(plan, null, 2)));
  el.querySelector('#delete').addEventListener('click', () => {
    if (!confirm(`Delete "${plan.name}"?`)) return;
    location.hash = '#/plans';
    setPlans(store.plans.filter((p) => p.id !== plan.id));
  });

  return [chart];
}

// The races panel on the dashboard: countdown to the next race, the rest coming up, and past results.
import '@fontsource-variable/archivo/wdth.css';
import { store, setRaces, onChange, toast } from '../store.js';
import { RACE_DISTANCES, parseTime, formatTime, daysUntil, countdownText, weeksText, splitRaces, resultFor, goalPace, raceReport, latestResult } from '../lib/races.js';
import { newId } from '../lib/plans.js';
import { predict } from '../lib/predict.js';
import { today, daysBetween } from '../lib/dates.js';
import { fmtDate, fmtPace, fmtKm, escapeHtml } from '../lib/format.js';

const longDate = (day) => fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Draws the races panel into `box` and keeps it up to date. Returns a cleanup function. */
export function mountRaces(box) {
  const draw = () => {
    if (!box.isConnected) return;
    const day = today();
    const { upcoming, past } = splitRaces(store.races, day);
    const [next, ...later] = upcoming;

    const result = resultHtml(latestResult(store.races, store.activities, day), day);
    box.innerHTML = next ? `
      <section class="card races">
        ${result}
        <div class="race-next">
          <div class="race-count" aria-label="${escapeHtml(countdownText(daysUntil(next, day)))} to go">
            ${countdown(daysUntil(next, day))}
          </div>
          <div class="race-info">
            <h2>${escapeHtml(next.name)}</h2>
            <div class="muted">${longDate(next.date)}${weeksText(daysUntil(next, day)) ? ` · ${weeksText(daysUntil(next, day))} away` : ''}</div>
            ${details(next)}
            ${planLink(next)}
          </div>
          <div class="race-actions">
            <button class="btn" data-edit="${escapeHtml(next.id)}">Edit</button>
            <button class="btn" data-add>Add a race</button>
          </div>
        </div>
        ${later.length ? `<ul class="race-list">${later.map((r) => `
          <li><button class="race-row" data-edit="${escapeHtml(r.id)}">
            <span class="race-row-name">${escapeHtml(r.name)}</span>
            <span class="muted">${fmtDate(r.date)}</span>
            <span class="race-row-days">${countdownText(daysUntil(r, day))}</span>
          </button></li>`).join('')}</ul>` : ''}
        ${past.length ? pastHtml(past) : ''}
      </section>` : `
      <section class="card races races-empty">
        ${result}
        <p>Signed up for a race? 🏁 Add it and we’ll count down the days with you.</p>
        <button class="btn primary" data-add>Add a race</button>
        ${past.length ? pastHtml(past) : ''}
      </section>`;

    box.querySelectorAll('[data-predict-how]').forEach((l) => l.addEventListener('click', (e) => {
      e.preventDefault();
      const how = document.querySelector('#predictions .predict-how');
      if (how) { how.open = true; how.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      else toast('Worked out from your best recent run with Riegel’s formula. Switch the dashboard to Runs to see the details.', 6000);
    }));
    box.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => openForm(box)));
    box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openForm(box, store.races.find((r) => r.id === b.dataset.edit))));
  };
  draw();
  return onChange(draw);
}

/** For two weeks after a race: your time, and how it went against the goal and the prediction. */
function resultHtml(race, day) {
  if (!race) return '';
  const r = raceReport(race, store.activities, predict);
  if (!r) return '';
  const ago = daysBetween(race.date, day);
  const when = ago === 1 ? 'yesterday' : ago < 7 ? fmtDate(race.date, { weekday: 'long' }) : fmtDate(race.date, { day: 'numeric', month: 'short' });
  const t = (sec) => formatTime(Math.abs(sec));
  const close = (sec) => Math.abs(sec) < 10;
  const lines = [];
  if (r.vsGoal != null) lines.push(close(r.vsGoal) ? `<span class="race-chip hit">Right on your ${formatTime(race.goal_time)} goal 🎯</span>`
    : r.vsGoal > 0 ? `<span class="race-chip hit">Goal smashed by ${t(r.vsGoal)} 🎉</span>`
    : `<span class="race-chip">${t(r.vsGoal)} off your ${formatTime(race.goal_time)} goal</span>`);
  if (r.vsPredicted != null) lines.push(close(r.vsPredicted) ? `<span class="race-chip">Exactly as predicted</span>`
    : r.vsPredicted > 0 ? `<span class="race-chip hit">${t(r.vsPredicted)} faster than predicted</span>`
    : `<span class="race-chip">Predicted ${formatTime(Math.round(r.predicted / 10) * 10)}</span>`);
  const hit = (r.vsGoal ?? r.vsPredicted ?? 0) > 0;
  return `<div class="race-result${hit ? ' good' : ''}">
    <div class="race-medal" aria-hidden="true">${hit ? '🏅' : '🏁'}</div>
    <div class="race-result-body">
      <div class="muted small">${escapeHtml(race.name)} · ${when}</div>
      <h2>You ran ${formatTime(r.time)}${ago <= 2 && hit ? '. Nice!' : ''}</h2>
      <div class="muted small">${fmtKm(r.activity.distance)} · ${fmtPace(r.time / r.km)}</div>
      ${lines.length ? `<div class="race-chips">${lines.join('')}</div>` : ''}
    </div>
  </div>`;
}

function countdown(days) {
  if (days === 0) return '<span class="race-num race-word">Race day</span>';
  if (days === 1) return '<span class="race-num race-word">Tomorrow</span>';
  return `<span class="race-num">${days}</span><span class="race-unit">days to go</span>`;
}

function details(race) {
  const bits = [];
  if (race.distance_km) bits.push(distanceName(race.distance_km));
  if (race.goal_time) bits.push(`Goal ${formatTime(race.goal_time)}${goalPace(race) ? ` (${fmtPace(goalPace(race))})` : ''}`);
  return (bits.length ? `<div class="race-meta">${bits.join(' · ')}</div>` : '') + predictionLine(race);
}

/** "On track for about 1:52:10, 2:50 faster than your goal" from recent runs. */
function predictionLine(race) {
  if (!race.distance_km) return '';
  const p = predict(race.distance_km, store.activities, today());
  if (!p) return '';
  const t = Math.round(p.time / 10) * 10; // a prediction, not a stopwatch: round to 10 s
  let vs = '';
  if (race.goal_time) {
    const diff = race.goal_time - t;
    vs = Math.abs(diff) < 30 ? ', right on your goal' : diff > 0 ? `, ${formatTime(diff)} faster than your goal` : `, ${formatTime(-diff)} slower than your goal`;
  }
  return `<div class="race-predict">On track for about <b>${formatTime(t)}</b>${vs}. <a href="#/" data-predict-how>How?</a></div>`;
}

const distanceName = (km) => RACE_DISTANCES.find(([v]) => Number(v) === km)?.[1] || `${km} km`;

function planLink(race) {
  const plan = store.plans.find((p) => p.race_date === race.date);
  return plan ? `<a class="small" href="#/plans/${encodeURIComponent(plan.id)}">Training plan: ${escapeHtml(plan.name)}</a>` : '';
}

function pastHtml(past) {
  return `<details class="race-past"><summary>Past races (${past.length})</summary><ul class="race-list">${past.map((r) => {
    const a = resultFor(r, store.activities);
    const result = a ? `${formatTime(a.moving_time)} <span class="muted">· ${fmtKm(a.distance)}</span>` : '<span class="muted">No activity that day</span>';
    const vsGoal = a && r.goal_time ? (a.moving_time <= r.goal_time ? ' <span class="race-goal hit">Goal hit</span>' : '') : '';
    return `<li><button class="race-row" data-edit="${escapeHtml(r.id)}">
      <span class="race-row-name">${escapeHtml(r.name)}</span>
      <span class="muted">${fmtDate(r.date)}</span>
      <span class="race-row-days">${result}${vsGoal}</span>
    </button></li>`;
  }).join('')}</ul></details>`;
}

// ---- add / edit ------------------------------------------------------------
function openForm(box, race) {
  const dlg = document.createElement('dialog');
  const preset = race?.distance_km ? RACE_DISTANCES.find(([v]) => Number(v) === race.distance_km)?.[0] || 'other' : '';
  dlg.innerHTML = `<form method="dialog">
    <h2>${race ? 'Edit race' : 'Add a race'}</h2>
    <div class="stack" style="gap:12px">
      <label class="field">Race name<input name="name" required pattern=".*\\S.*" maxlength="80" placeholder="e.g. City Half Marathon" value="${escapeHtml(race?.name || '')}" /></label>
      <label class="field">Date<input name="date" type="date" required value="${race?.date || ''}" /></label>
      <div class="form-grid race-form-grid">
        <label class="field">Distance<select name="preset">
          <option value="" ${preset === '' ? 'selected' : ''}>Not set</option>
          ${RACE_DISTANCES.map(([v, label]) => `<option value="${v}" ${preset === v ? 'selected' : ''}>${label}</option>`).join('')}
          <option value="other" ${preset === 'other' ? 'selected' : ''}>Other</option>
        </select></label>
        <label class="field" data-other ${preset === 'other' ? '' : 'hidden'}>Distance (km)<input name="km" type="number" min="0.1" max="1000" step="0.1" value="${preset === 'other' ? race.distance_km : ''}" /></label>
        <label class="field">Goal time (optional)<input name="goal" inputmode="numeric" placeholder="e.g. 1:45:00" value="${race?.goal_time ? formatTime(race.goal_time) : ''}" /></label>
      </div>
      <p class="muted small" data-hint></p>
    </div>
    <div class="actions">
      ${race ? '<button class="btn danger" value="delete" formnovalidate style="margin-right:auto">Delete</button>' : ''}
      <button class="btn" value="cancel" formnovalidate>Cancel</button>
      <button class="btn primary" value="save">${race ? 'Save' : 'Add race'}</button>
    </div>
  </form>`;
  document.body.append(dlg);
  const form = dlg.querySelector('form');
  const other = dlg.querySelector('[data-other]');
  const hint = dlg.querySelector('[data-hint]');
  const km = () => (form.preset.value === 'other' ? Number(form.km.value) : Number(form.preset.value)) || null;
  const showHint = () => {
    const goal = parseTime(form.goal.value);
    hint.textContent = form.goal.value.trim() && !goal ? 'Write the goal time as h:mm:ss or mm:ss.'
      : goal && km() ? `That’s ${fmtPace(goal / km())} on average.` : '';
  };
  form.preset.addEventListener('change', () => { other.hidden = form.preset.value !== 'other'; form.km.required = !other.hidden; showHint(); });
  form.km.addEventListener('input', showHint);
  form.goal.addEventListener('input', showHint);
  showHint();

  form.addEventListener('submit', (e) => {
    const action = e.submitter?.value;
    if (action === 'save') {
      const goal = parseTime(form.goal.value);
      if (form.goal.value.trim() && !goal) { e.preventDefault(); form.goal.focus(); return; }
      const item = { id: race?.id || newId('race'), name: form.name.value.trim(), date: form.date.value, distance_km: km(), goal_time: goal };
      setRaces([...store.races.filter((r) => r.id !== item.id), item]);
    } else if (action === 'delete') {
      if (!confirm(`Delete ${race.name}?`)) { e.preventDefault(); return; }
      setRaces(store.races.filter((r) => r.id !== race.id));
    }
  });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

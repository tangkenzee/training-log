// The yearly goal on the dashboard's "so far this year" tile, and its small edit dialog.
import { store, setGoals } from '../store.js';
import { goalFor, goalId, goalProgress } from '../lib/goals.js';
import { fmtNum } from '../lib/format.js';

const NOUN = { Run: 'running', Ride: 'riding', Walk: 'walking', All: 'everything' };

/** Extra lines for the year tile: a progress bar and how it's going, or a button to set a goal. */
export function goalTileHtml(year, group, doneKm, asOf) {
  const goal = goalFor(store.goals, year, group);
  if (!goal) return `<button class="link-btn small goal-set" data-goal>Set a ${year} goal</button>`;
  const p = goalProgress(goal.km, doneKm, asOf);
  const pct = Math.min(100, p.pct * 100);
  const status = p.done ? `Goal reached. Nice one! 🎉`
    : Math.abs(p.ahead) < Math.max(1, goal.km * 0.005) ? 'Right on pace'
    : p.ahead > 0 ? `${fmtNum(p.ahead)} km ahead of pace`
    : `${fmtNum(-p.ahead)} km behind · ${fmtNum(p.perWeek, p.perWeek < 10 ? 1 : 0)} km a week gets you there`;
  return `<div class="goal">
    <div class="goal-bar${p.done ? ' done' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="${goal.km}" aria-valuenow="${Math.round(doneKm)}" aria-label="${year} goal">
      <span style="width:${pct.toFixed(1)}%"></span>${p.done ? '' : `<i style="left:${(p.frac * 100).toFixed(1)}%" title="Where you’d be on an even pace"></i>`}
    </div>
    <div class="goal-text"><span>${Math.floor(p.pct * 100)}% of ${fmtNum(goal.km)} km</span><button class="link-btn" data-goal aria-label="Edit ${year} goal">Edit</button></div>
    <div class="delta${p.ahead >= 0 ? ' up' : ''}">${status}</div>
  </div>`;
}

export function bindGoal(root, year, group, onDone) {
  root.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => openGoalForm(year, group, onDone)));
}

function openGoalForm(year, group, onDone) {
  const goal = goalFor(store.goals, year, group);
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<form method="dialog">
    <h2>${goal ? 'Edit' : 'Set'} your ${year} goal</h2>
    <label class="field">Kilometres of ${NOUN[group]} in ${year}<input name="km" type="number" inputmode="numeric" min="1" max="100000" step="1" required value="${goal?.km || ''}" placeholder="e.g. 1000" /></label>
    <p class="muted small" data-hint></p>
    <div class="actions">
      ${goal ? '<button class="btn danger" value="delete" formnovalidate style="margin-right:auto">Remove</button>' : ''}
      <button class="btn" value="cancel" formnovalidate>Cancel</button>
      <button class="btn primary" value="save">${goal ? 'Save' : 'Set goal'}</button>
    </div>
  </form>`;
  document.body.append(dlg);
  const form = dlg.querySelector('form'), hint = dlg.querySelector('[data-hint]');
  const showHint = () => { const km = Number(form.km.value); hint.textContent = km > 0 ? `That’s about ${fmtNum(km / 52, km / 52 < 10 ? 1 : 0)} km a week.` : ''; };
  form.km.addEventListener('input', showHint);
  showHint();
  form.addEventListener('submit', (e) => {
    const others = store.goals.filter((g) => g.id !== goalId(year, group));
    if (e.submitter?.value === 'save') setGoals([...others, { year: Number(year), group, km: Number(form.km.value) }]);
    else if (e.submitter?.value === 'delete') setGoals(others);
    else return;
    onDone?.();
  });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
  form.km.focus();
}

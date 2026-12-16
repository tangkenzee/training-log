import { store, isDemo } from '../store.js';
import { makeChart, theme, barStyle, lineStyle, alpha } from '../lib/charts.js';
import { filterGroup, weeklyTotals, rollingMedian, personalBests, biggestWeek, inRange, sumDist, weekStreak } from '../lib/stats.js';
import { addDays, localDate, today, weekStart, daysBetween } from '../lib/dates.js';
import { fmtKm, fmtPace, fmtDuration, fmtDate, fmtNum, paceOf, escapeHtml } from '../lib/format.js';
import { groupOf } from '../lib/activity-types.js';
import { feedbackHtml } from './activities.js';
import { plausibleRun } from '../lib/feedback.js';
import { isRun, isRide, typeOf } from '../lib/activity-types.js';
import { mountRaces } from './races.js';
import { goalTileHtml, bindGoal } from './goal.js';
import { gearCardHtml, bindGear } from './gear.js';
import { predict, PREDICT_DISTANCES } from '../lib/predict.js';
import { formatTime } from '../lib/races.js';
import { enabled } from '../features.js';
import { nerdSwitchHtml, bindNerdSwitch } from '../lib/prefs.js';

const GROUP_KEY = 'tl.group';
const WEEKS_KEY = 'tl.weeks';
const TREND_KEY = 'tl.trend';
const STALE_KEY = 'tl.staleUntil';

/**
 * The Strava file is a snapshot, so the dashboard slowly goes out of date. After 10 days with
 * nothing new, say so (instead of a puzzling "0 km this week") and point to how to update.
 */
function streakHtml(n, doneThisWeek) {
  if (n < 2) return '';
  const tip = doneThisWeek ? `${n} weeks in a row with at least one activity` : `${n} weeks in a row. Get out this week to keep it going`;
  return `<div class="streak" title="${tip}">🔥 ${n}-week streak${doneThisWeek ? '' : ' · keep it going'}</div>`;
}

function staleHtml(day) {
  if (isDemo() || !store.activities.length) return '';
  const last = localDate(store.activities.at(-1));
  const n = daysBetween(last, day);
  if (n < 10 || (localStorage.getItem(STALE_KEY) || '') > day) return '';
  return `<div class="stale card" role="status">
    <div><b>Your newest activity is from ${fmtDate(last, { day: 'numeric', month: 'short' })}, ${n} days ago.</b>
    <span class="muted">Strava’s file is a snapshot, so newer runs need a fresh one. Ask Strava for it, then add it here. Nothing is doubled.</span></div>
    <div class="row"><a class="btn primary" href="#/help">Show me how</a><button class="btn" data-stale-later>Not now</button></div>
  </div>`;
}
const TREND_KINDS = {
  Run: { label: 'Run', noun: 'run', is: isRun },
  Hike: { label: 'Hike', noun: 'hike', is: (a) => typeOf(a) === 'Hike' },
  Walk: { label: 'Walk', noun: 'walk', is: (a) => typeOf(a) === 'Walk' },
  Ride: { label: 'Ride', noun: 'ride', is: isRide },
};

export function render(el) {
  const charts = [];
  const groups = ['Run', 'Ride', 'Walk', 'All'].filter((g) => g === 'All' || store.activities.some((a) => groupOf(a) === g));
  let group = localStorage.getItem(GROUP_KEY);
  if (!groups.includes(group)) group = groups[0];
  let weeksN = Number(localStorage.getItem(WEEKS_KEY)) || 26;

  if (!store.activities.length) {
    el.innerHTML = `<div class="empty">No activities yet. <a href="#/start">Add your Strava export</a> to get started.</div>`;
    return;
  }

  let unmountRaces = null;
  const draw = () => {
    charts.splice(0).forEach((c) => c.destroy());
    unmountRaces?.();
    const acts = filterGroup(store.activities, group);
    const day = today();
    const isRideish = group === 'Ride';
    const speedLabel = (a) => (isRideish ? `${((a.distance / a.moving_time) * 3.6).toFixed(1)} km/h` : fmtPace(paceOf(a)));

    // ---- stat tiles --------------------------------------------------------
    const wk = weekStart(day);
    const thisWeek = sumDist(inRange(acts, wk, day));
    const lastWeekSame = sumDist(inRange(acts, addDays(wk, -7), addDays(day, -7)));
    const month = day.slice(0, 8) + '01';
    const thisMonth = sumDist(inRange(acts, month, day));
    const year = day.slice(0, 4);
    const ytdActs = inRange(acts, `${year}-01-01`, day);
    const lastYtd = sumDist(inRange(acts, `${year - 1}-01-01`, `${year - 1}${day.slice(4)}`));
    const last30 = inRange(acts, addDays(day, -29), day).filter((a) => a.distance > 0);
    const delta = (now, then, label) => {
      if (!then) return `<div class="delta">${label}: –</div>`;
      const d = (now - then) / then;
      return `<div class="delta ${d > 0 ? 'up' : ''}">${d >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100))}% vs ${label}</div>`;
    };
    const latest = store.activities[store.activities.length - 1];

    // Pace trend shows one sport at a time: a hike and a run aren't comparable.
    const recent = acts.filter((a) => a.distance > 500 && a.moving_time > 0 && localDate(a) >= addDays(day, -365));
    const counts = Object.fromEntries(Object.keys(TREND_KINDS).map((k) => [k, recent.filter(TREND_KINDS[k].is).length]));
    const trendKinds = Object.keys(TREND_KINDS).filter((k) => counts[k] >= 2);
    let trendKind = localStorage.getItem(TREND_KEY);
    if (!trendKinds.includes(trendKind)) trendKind = trendKinds.slice().sort((a, b) => counts[b] - counts[a])[0] || 'Run';
    const trendRide = trendKind === 'Ride';
    const preds = group === 'Run' ? PREDICT_DISTANCES.map((d) => ({ ...d, p: predict(d.km, store.activities, day) })).filter((d) => d.p) : [];
    const last30k = last30.filter(TREND_KINDS[trendKind].is);
    const avg30k = last30k.length ? last30k.reduce((s, a) => s + a.moving_time, 0) / (sumDist(last30k) / 1000) : NaN;

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>${store.account?.name ? `${escapeHtml(store.account.name.split(' ')[0])}'s training` : store.meta.athlete?.name ? `${escapeHtml(store.meta.athlete.name.split(' ')[0])}'s training` : 'Your training'}</h1>
          <div class="muted small">${store.activities.length} activities and counting, since ${fmtDate(localDate(store.activities[0]))}</div>
        </div>
        <div class="row head-tools">
          ${nerdSwitchHtml()}
          <div class="seg" role="group" aria-label="Activity type">
            ${groups.map((g) => `<button aria-pressed="${g === group}" data-group="${g}">${g === 'All' ? 'All' : g + 's'}</button>`).join('')}
          </div>
        </div>
      </div>

      ${staleHtml(day)}
      <div id="races"></div>

      <div class="tiles">
        <div class="tile"><div class="label">This week</div><div class="value">${fmtNum(thisWeek / 1000, 1)}<small>km</small></div>${delta(thisWeek, lastWeekSame, 'same point last week')}${streakHtml(weekStreak(acts, day), thisWeek > 0)}</div>
        <div class="tile"><div class="label">This month</div><div class="value">${fmtNum(thisMonth / 1000, 0)}<small>km</small></div><div class="delta">${inRange(acts, month, day).length} activities</div></div>
        <div class="tile tile-year"><div class="label">${year} so far</div><div class="value">${fmtNum(sumDist(ytdActs) / 1000, 0)}<small>km</small></div>${delta(sumDist(ytdActs), lastYtd, `${year - 1} to date`)}${goalTileHtml(year, group, sumDist(ytdActs) / 1000, day)}</div>
        <div class="tile nerd-only"><div class="label">Activities in ${year}</div><div class="value">${ytdActs.length}</div><div class="delta">${fmtDuration(ytdActs.reduce((s, a) => s + a.moving_time, 0))} moving</div></div>
        <div class="tile nerd-only"><div class="label">Avg ${TREND_KINDS[trendKind].noun} ${trendRide ? 'speed' : 'pace'}, last 30 days</div><div class="value">${!isFinite(avg30k) ? '–' : trendRide ? (3600 / avg30k).toFixed(1) + '<small>km/h</small>' : fmtPace(avg30k, false) + '<small>/km</small>'}</div><div class="delta">${last30k.length} ${TREND_KINDS[trendKind].noun}${last30k.length === 1 ? '' : 's'}</div></div>
      </div>

      <div class="grid cols-2">
        <section class="card" style="grid-column: 1 / -1">
          <div class="card-head">
            <div><h2>Weekly distance</h2><p class="muted small">Total km per week (Mon–Sun). Dashed line: average across the period shown.</p></div>
            <div class="seg" role="group" aria-label="Weeks shown">${[12, 26, 52].map((n) => `<button data-weeks="${n}" aria-pressed="${n === weeksN}">${n}w</button>`).join('')}</div>
          </div>
          <div class="chart-box"><canvas id="c-weekly"></canvas></div>
          <details class="table-view nerd-only"><summary>Show as table</summary><div class="scroll" id="t-weekly"></div></details>
        </section>

        ${preds.length ? `<section class="card" id="predictions">
          <div class="card-head"><div><h2>Race predictions</h2><p class="muted small">What you could run today, based on your best recent efforts.</p></div></div>
          <div class="predict-grid">${preds.map((d) => `
            <div class="predict"><span class="muted small">${d.label}</span><b>${formatTime(Math.round(d.p.time / 10) * 10)}</b><span class="muted small">${fmtPace(d.p.pace)} · from ${fmtKm(d.p.from.distance)} on ${fmtDate(localDate(d.p.from), { day: 'numeric', month: 'short' })}</span></div>`).join('')}
          </div>
          <details class="predict-how"><summary>How is this worked out?</summary>
            <p>Each run of 3 km or more from the last 12 weeks predicts a time for every distance using <b>Riegel’s formula</b>: <i>new time = your time × (new distance ÷ your distance)<sup>1.06</sup></i>. The 1.06 makes pace slow down a little as races get longer. The fastest prediction wins, since easy days and warm-ups would only pull it down.</p>
            <p>A run can only predict up to 4× its own distance, so a marathon prediction needs a recent run of at least 10.5 km. Predictions assume you’ve trained for the distance; the marathon one is often a bit optimistic.</p>
          </details>
        </section>` : ''}

        <section class="card nerd-only">
          <div class="card-head"><div><h2>${TREND_KINDS[trendKind].label} ${trendRide ? 'speed' : 'pace'} trend</h2><p class="muted small">Each dot is one ${TREND_KINDS[trendKind].noun}, last 12 months. Line: rolling median of the last 10. Higher on the chart = faster.</p></div>
            ${trendKinds.length > 1 ? `<div class="seg" role="group" aria-label="Sport">${trendKinds.map((k) => `<button data-trend="${k}" aria-pressed="${k === trendKind}">${TREND_KINDS[k].label}</button>`).join('')}</div>` : ''}
          </div>
          <div class="chart-box"><canvas id="c-pace"></canvas></div>
        </section>

        <section class="card${preds.length ? '' : ' span-when-short'}">
          <div class="card-head"><h2>Latest activity</h2><a href="#/activities" class="small">All feedback →</a></div>
          <div class="act-title"><h3>${escapeHtml(latest.name)}</h3><span class="muted small">${fmtDate(localDate(latest), { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
          <div class="metrics">
            <div><span>Distance</span><strong>${fmtKm(latest.distance, 2)}</strong></div>
            <div><span>Time</span><strong>${fmtDuration(latest.moving_time)}</strong></div>
            <div><span>${groupOf(latest) === 'Ride' ? 'Speed' : 'Pace'}</span><strong>${groupOf(latest) === 'Ride' ? ((latest.distance / latest.moving_time) * 3.6).toFixed(1) + ' km/h' : fmtPace(paceOf(latest))}</strong></div>
            ${latest.average_heartrate ? `<div><span>Avg HR</span><strong>${Math.round(latest.average_heartrate)} bpm</strong></div>` : ''}
          </div>
          ${feedbackHtml(latest.feedback)}
        </section>

        <section class="card nerd-only"${preds.length ? '' : ' style="grid-column: 1 / -1"'}>
          <div class="card-head"><h2>Personal bests</h2><span class="muted small">${group === 'Run' ? 'Whole-activity averages, not split times' : ''}</span></div>
          <div id="pbs"></div>
        </section>
        ${gearCardHtml(group)}
      </div>
      ${enabled('review') ? `<p class="muted small dash-more nerd-only">Month-by-month totals, how far you usually go and when you train are in <a href="#/review">Year in review</a>.</p>` : ''}`;
    unmountRaces = mountRaces(el.querySelector('#races'));
    bindNerdSwitch(el);
    bindGoal(el, year, group);
    bindGear(el);
    el.querySelector('[data-stale-later]')?.addEventListener('click', () => { localStorage.setItem(STALE_KEY, addDays(day, 7)); el.querySelector('.stale').remove(); });

    el.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => { group = b.dataset.group; localStorage.setItem(GROUP_KEY, group); draw(); }));
    el.querySelectorAll('[data-trend]').forEach((b) => b.addEventListener('click', () => { localStorage.setItem(TREND_KEY, b.dataset.trend); draw(); }));
    el.querySelectorAll('[data-weeks]').forEach((b) => b.addEventListener('click', () => { weeksN = Number(b.dataset.weeks); localStorage.setItem(WEEKS_KEY, weeksN); draw(); }));

    const t = theme();

    // ---- weekly distance -------------------------------------------------
    const weeks = weeklyTotals(acts, weeksN, day);
    const avg = weeks.reduce((s, w) => s + w.distance, 0) / weeks.length / 1000;
    charts.push(makeChart(el.querySelector('#c-weekly'), {
      type: 'bar',
      data: {
        labels: weeks.map((w) => fmtDate(w.week, { day: 'numeric', month: 'short' })),
        datasets: [
          { type: 'line', label: `Average ${avg.toFixed(1)} km`, data: weeks.map(() => avg), borderColor: t.muted, borderWidth: 1.5, borderDash: [6, 4], pointRadius: 0, pointHoverRadius: 0, order: 0 },
          { label: 'Distance', data: weeks.map((w) => +(w.distance / 1000).toFixed(1)), ...barStyle(t.s1), order: 1 },
        ],
      },
      options: {
        plugins: {
          tooltip: {
            filter: (i) => i.datasetIndex === 1,
            callbacks: {
              title: (i) => `Week of ${fmtDate(weeks[i[0].dataIndex].week)}`,
              label: (i) => { const w = weeks[i.dataIndex]; return ` ${w.distance ? (w.distance / 1000).toFixed(1) : 0} km · ${w.count} activities · ${fmtDuration(w.time)}`; },
              footer: () => `Average: ${avg.toFixed(1)} km/week`,
            },
          },
        },
        scales: { y: { ticks: { callback: (v) => `${v} km` } }, x: { ticks: { maxRotation: 0, autoSkipPadding: 16 } } },
      },
      plugins: [endLabel(`avg ${avg.toFixed(1)} km`, 0)],
    }));
    el.querySelector('#t-weekly').innerHTML = table(['Week of', 'Distance', 'Activities', 'Time'], weeks.slice().reverse().map((w) => [fmtDate(w.week), fmtKm(w.distance), w.count, fmtDuration(w.time)]));

    // ---- pace / speed trend ------------------------------------------------
    const trendActs = recent.filter((a) => TREND_KINDS[trendKind].is(a) && (!isRun(a) || plausibleRun(a)));
    const metric = trendRide ? (a) => (a.distance / a.moving_time) * 3.6 : paceOf;
    const values = trendActs.map(metric);
    const roll = rollingMedian(values, 10);
    const xs = trendActs.map((a) => Date.parse(localDate(a)));
    charts.push(makeChart(el.querySelector('#c-pace'), {
      type: 'scatter',
      data: {
        datasets: [
          { type: 'line', label: 'Rolling median', data: xs.map((x, i) => ({ x, y: roll[i] })), ...lineStyle(t.s1), order: 0 },
          { label: trendRide ? 'Speed' : 'Pace', data: xs.map((x, i) => ({ x, y: values[i] })), backgroundColor: alpha(t.s1, 0.35), borderColor: t.surface, borderWidth: 1, pointRadius: 4, pointHoverRadius: 6, order: 1 },
        ],
      },
      options: {
        interaction: { mode: 'nearest', intersect: false },
        plugins: {
          tooltip: {
            callbacks: {
              title: (i) => { const a = trendActs[i[0].dataIndex]; return `${a.name} · ${fmtDate(localDate(a))}`; },
              label: (i) => (trendRide ? ` ${i.parsed.y.toFixed(1)} km/h` : ` ${fmtPace(i.parsed.y)}`) + (i.datasetIndex === 0 ? ' (rolling median)' : ` · ${fmtKm(trendActs[i.dataIndex].distance)}`),
            },
          },
        },
        scales: {
          x: { type: 'linear', min: xs[0], max: xs[xs.length - 1], ticks: { callback: (v) => new Date(v).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }), maxTicksLimit: 7, maxRotation: 0 } },
          y: trendRide ? { beginAtZero: false, ticks: { callback: (v) => `${v} km/h` } } : { reverse: true, beginAtZero: false, ticks: { callback: (v) => fmtPace(v, false) } },
        },
      },
    }));

    // ---- personal bests ------------------------------------------------------
    const pbs = personalBests(acts.filter((a) => a.distance > 0 && (!isRun(a) || plausibleRun(a))));
    const bw = biggestWeek(acts);
    const rows = pbs.map((p) => [
      p.label,
      p.value === 'distance' ? fmtKm(p.act.distance, 2) : p.value === 'elev' ? `${Math.round(p.act.total_elevation_gain)} m` : isRideish ? speedLabel(p.act) : `${fmtPace(paceOf(p.act))} (≈${fmtDuration(p.est)})`,
      `<span class="muted">${fmtDate(localDate(p.act))}</span>`,
    ]);
    if (bw) rows.push(['Biggest week', fmtKm(bw.distance), `<span class="muted">w/c ${fmtDate(bw.week)}</span>`]);
    el.querySelector('#pbs').innerHTML = rows.length ? table(['<span class="sr-only">Distance</span>', 'Best', 'Date'], rows, true) : '<p class="muted">Not enough data yet.</p>';
  };

  draw();
  const mq = matchMedia('(prefers-color-scheme: light)');
  mq.addEventListener('change', draw);
  return () => { mq.removeEventListener('change', draw); unmountRaces?.(); charts.forEach((c) => c.destroy()); };
}

function table(head, rows, raw = false) {
  return `<table><thead><tr>${head.map((h, i) => `<th class="${i ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${raw ? c : escapeHtml(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

/** Writes a reference line's name at its right end. */
function endLabel(text, datasetIndex) {
  return {
    id: 'endLabel',
    afterDatasetsDraw(chart) {
      const meta = chart.getDatasetMeta(datasetIndex);
      const last = meta.data[meta.data.length - 1];
      if (!last) return;
      const { ctx, chartArea } = chart;
      ctx.save();
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = theme().muted;
      ctx.textAlign = 'right';
      ctx.fillText(text, chartArea.right, last.y - 6);
      ctx.restore();
    },
  };
}

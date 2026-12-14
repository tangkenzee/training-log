import { store } from '../store.js';
import { makeChart, theme, barStyle, lineStyle, alpha } from '../lib/charts.js';
import { filterGroup, weeklyTotals, monthlyTotals, rollingMedian, personalBests, biggestWeek, inRange, sumDist } from '../lib/stats.js';
import { addDays, localDate, today, weekStart } from '../lib/dates.js';
import { fmtKm, fmtPace, fmtDuration, fmtDate, fmtNum, paceOf, escapeHtml } from '../lib/format.js';
import { groupOf } from '../lib/activity-types.js';
import { feedbackHtml } from './activities.js';
import { plausibleRun } from '../lib/feedback.js';
import { isRun } from '../lib/activity-types.js';

const GROUP_KEY = 'tl.group';
const WEEKS_KEY = 'tl.weeks';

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

  const draw = () => {
    charts.splice(0).forEach((c) => c.destroy());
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
    const avg30 = last30.length ? last30.reduce((s, a) => s + a.moving_time, 0) / (sumDist(last30) / 1000) : NaN;
    const delta = (now, then, label) => {
      if (!then) return `<div class="delta">${label}: –</div>`;
      const d = (now - then) / then;
      return `<div class="delta ${d > 0 ? 'up' : ''}">${d >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100))}% vs ${label}</div>`;
    };
    const latest = store.activities[store.activities.length - 1];

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>${store.account?.name ? `${escapeHtml(store.account.name.split(' ')[0])}'s training` : store.meta.athlete?.name ? `${escapeHtml(store.meta.athlete.name.split(' ')[0])}'s training` : 'Your training'}</h1>
          <div class="muted small">${store.activities.length} activities · since ${fmtDate(localDate(store.activities[0]))}</div>
        </div>
        <div class="seg" role="group" aria-label="Activity type">
          ${groups.map((g) => `<button aria-pressed="${g === group}" data-group="${g}">${g === 'All' ? 'All' : g + 's'}</button>`).join('')}
        </div>
      </div>

      <div class="tiles">
        <div class="tile"><div class="label">This week</div><div class="value">${fmtNum(thisWeek / 1000, 1)}<small>km</small></div>${delta(thisWeek, lastWeekSame, 'same point last week')}</div>
        <div class="tile"><div class="label">This month</div><div class="value">${fmtNum(thisMonth / 1000, 0)}<small>km</small></div><div class="delta">${inRange(acts, month, day).length} activities</div></div>
        <div class="tile"><div class="label">${year} so far</div><div class="value">${fmtNum(sumDist(ytdActs) / 1000, 0)}<small>km</small></div>${delta(sumDist(ytdActs), lastYtd, `${year - 1} to date`)}</div>
        <div class="tile"><div class="label">Activities in ${year}</div><div class="value">${ytdActs.length}</div><div class="delta">${fmtDuration(ytdActs.reduce((s, a) => s + a.moving_time, 0))} moving</div></div>
        <div class="tile"><div class="label">${isRideish ? 'Avg speed' : 'Avg pace'}, last 30 days</div><div class="value">${isRideish ? (isFinite(avg30) ? (3600 / avg30).toFixed(1) + '<small>km/h</small>' : '–') : fmtPace(avg30, false) + '<small>/km</small>'}</div><div class="delta">${last30.length} activities</div></div>
      </div>

      <div class="grid cols-2">
        <section class="card" style="grid-column: 1 / -1">
          <div class="card-head">
            <div><h2>Weekly distance</h2><p class="muted small">Total km per week (Mon–Sun). Dashed line: average across the period shown.</p></div>
            <div class="seg" role="group" aria-label="Weeks shown">${[12, 26, 52].map((n) => `<button data-weeks="${n}" aria-pressed="${n === weeksN}">${n}w</button>`).join('')}</div>
          </div>
          <div class="chart-box"><canvas id="c-weekly"></canvas></div>
          <details class="table-view"><summary>Show as table</summary><div class="scroll" id="t-weekly"></div></details>
        </section>

        <section class="card">
          <div class="card-head"><div><h2>${isRideish ? 'Speed' : 'Pace'} trend</h2><p class="muted small">Each dot is one activity. Line: rolling median of the last 10. ${isRideish ? 'Higher' : 'Higher on the chart'} = faster.</p></div></div>
          <div class="chart-box"><canvas id="c-pace"></canvas></div>
        </section>

        <section class="card">
          <div class="card-head"><div><h2>Monthly distance</h2><p class="muted small">${year} compared with ${year - 1}</p></div></div>
          <div class="chart-box"><canvas id="c-monthly"></canvas></div>
          <details class="table-view"><summary>Show as table</summary><div class="scroll" id="t-monthly"></div></details>
        </section>

        <section class="card">
          <div class="card-head"><div><h2>Distance distribution</h2><p class="muted small">Number of activities by distance, last 12 months</p></div></div>
          <div class="chart-box"><canvas id="c-hist"></canvas></div>
        </section>

        <section class="card">
          <div class="card-head"><div><h2>When you train</h2><p class="muted small">Activities by day of week, last 12 months</p></div></div>
          <div class="chart-box"><canvas id="c-dow"></canvas></div>
        </section>

        <section class="card">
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

        <section class="card">
          <div class="card-head"><h2>Personal bests</h2><span class="muted small">${group === 'Run' ? 'Whole-activity averages, not split times' : ''}</span></div>
          <div id="pbs"></div>
        </section>
      </div>`;

    el.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => { group = b.dataset.group; localStorage.setItem(GROUP_KEY, group); draw(); }));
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
    const trendActs = acts.filter((a) => a.distance > 500 && a.moving_time > 0 && localDate(a) >= addDays(day, -365) && (!isRun(a) || plausibleRun(a)));
    const metric = isRideish ? (a) => (a.distance / a.moving_time) * 3.6 : paceOf;
    const values = trendActs.map(metric);
    const roll = rollingMedian(values, 10);
    const xs = trendActs.map((a) => Date.parse(localDate(a)));
    charts.push(makeChart(el.querySelector('#c-pace'), {
      type: 'scatter',
      data: {
        datasets: [
          { type: 'line', label: 'Rolling median', data: xs.map((x, i) => ({ x, y: roll[i] })), ...lineStyle(t.s1), order: 0 },
          { label: isRideish ? 'Speed' : 'Pace', data: xs.map((x, i) => ({ x, y: values[i] })), backgroundColor: alpha(t.s1, 0.35), borderColor: t.surface, borderWidth: 1, pointRadius: 4, pointHoverRadius: 6, order: 1 },
        ],
      },
      options: {
        interaction: { mode: 'nearest', intersect: false },
        plugins: {
          tooltip: {
            callbacks: {
              title: (i) => { const a = trendActs[i[0].dataIndex]; return `${a.name} · ${fmtDate(localDate(a))}`; },
              label: (i) => (isRideish ? ` ${i.parsed.y.toFixed(1)} km/h` : ` ${fmtPace(i.parsed.y)}`) + (i.datasetIndex === 0 ? ' (rolling median)' : ` · ${fmtKm(trendActs[i.dataIndex].distance)}`),
            },
          },
        },
        scales: {
          x: { type: 'linear', min: xs[0], max: xs[xs.length - 1], ticks: { callback: (v) => new Date(v).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }), maxTicksLimit: 7, maxRotation: 0 } },
          y: isRideish ? { beginAtZero: false, ticks: { callback: (v) => `${v} km/h` } } : { reverse: true, beginAtZero: false, ticks: { callback: (v) => fmtPace(v, false) } },
        },
      },
    }));

    // ---- monthly -----------------------------------------------------------
    const cur = monthlyTotals(acts, year), prev = monthlyTotals(acts, year - 1);
    const mLabels = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'short' }));
    const curMonth = Number(day.slice(5, 7));
    charts.push(makeChart(el.querySelector('#c-monthly'), {
      type: 'bar',
      data: {
        labels: mLabels,
        datasets: [
          { label: String(year - 1), data: prev.map((m) => +(m.distance / 1000).toFixed(1)), ...barStyle(t.s2) },
          { label: String(year), data: cur.map((m, i) => (i < curMonth ? +(m.distance / 1000).toFixed(1) : null)), ...barStyle(t.s1) },
        ],
      },
      options: {
        datasets: { bar: { categoryPercentage: 0.7, barPercentage: 0.9 } },
        plugins: { legend: { display: true, position: 'top', align: 'end' }, tooltip: { callbacks: { label: (i) => ` ${i.dataset.label}: ${i.parsed.y ?? 0} km` } } },
        scales: { y: { ticks: { callback: (v) => `${v} km` } } },
      },
    }));
    el.querySelector('#t-monthly').innerHTML = table(['Month', String(year), String(year - 1)], mLabels.map((m, i) => [m, i < curMonth ? fmtKm(cur[i].distance) : '–', fmtKm(prev[i].distance)]));

    // ---- histogram ---------------------------------------------------------
    const yearActs = acts.filter((a) => localDate(a) >= addDays(day, -365) && a.distance > 0);
    const edges = isRideish ? [0, 20, 40, 60, 80, 100, 150, Infinity] : [0, 3, 5, 8, 10, 15, 21.1, 30, Infinity];
    const bins = edges.slice(0, -1).map((lo, i) => ({ lo, hi: edges[i + 1], n: 0 }));
    yearActs.forEach((a) => { const k = a.distance / 1000; bins.find((b) => k >= b.lo && k < b.hi).n++; });
    charts.push(makeChart(el.querySelector('#c-hist'), {
      type: 'bar',
      data: { labels: bins.map((b) => (b.hi === Infinity ? `${b.lo}+` : `${b.lo}–${b.hi}`)), datasets: [{ label: 'Activities', data: bins.map((b) => b.n), ...barStyle(t.s1) }] },
      options: {
        plugins: { tooltip: { callbacks: { title: (i) => `${i[0].label} km`, label: (i) => ` ${i.parsed.y} activities` } } },
        scales: { x: { title: { display: true, text: 'km', color: t.muted } }, y: { ticks: { precision: 0 } } },
      },
    }));

    // ---- day of week -------------------------------------------------------
    const dows = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dowCount = Array(7).fill(0), dowDist = Array(7).fill(0);
    yearActs.forEach((a) => { const i = (new Date(localDate(a)).getUTCDay() + 6) % 7; dowCount[i]++; dowDist[i] += a.distance; });
    charts.push(makeChart(el.querySelector('#c-dow'), {
      type: 'bar',
      data: { labels: dows, datasets: [{ label: 'Activities', data: dowCount, ...barStyle(t.s1) }] },
      options: {
        plugins: { tooltip: { callbacks: { label: (i) => ` ${dowCount[i.dataIndex]} activities · ${fmtKm(dowDist[i.dataIndex], 0)}` } } },
        scales: { y: { ticks: { precision: 0 } } },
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
    el.querySelector('#pbs').innerHTML = rows.length ? table(['', 'Best', 'Date'], rows, true) : '<p class="muted">Not enough data yet.</p>';
  };

  draw();
  const mq = matchMedia('(prefers-color-scheme: light)');
  mq.addEventListener('change', draw);
  return () => { mq.removeEventListener('change', draw); charts.forEach((c) => c.destroy()); };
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

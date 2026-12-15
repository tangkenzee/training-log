// "Year in review": a story-style summary of a year of training, plus a shareable poster.
import { store, toast } from '../store.js';
import { yearReview, yearsWithData, routeArt, focusFilter } from '../lib/review.js';
import { fmtDate, fmtDuration, fmtNum, fmtPace, paceOf, escapeHtml } from '../lib/format.js';
import { localDate, addDays, weekStart, today } from '../lib/dates.js';
import { groupOf, typeOf } from '../lib/activity-types.js';
import { routeSvg } from './activities.js';
import { cssVar } from '../lib/charts.js';
import { favouriteSpots, goToRoutes, startOf, metres } from '../lib/places.js';
import { whereAll, flag } from '../lib/geo.js';
import { decode } from '../lib/polyline.js';
import { nerdSwitchHtml, bindNerdSwitch } from '../lib/prefs.js';
import { funFacts } from '../lib/funfacts.js';

export const feature = 'review';

const FOCUS_KEY = 'tl.review.focus';
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'short' }));
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const km = (m, d = 0) => fmtNum(m / 1000, d);
const noun = { Run: 'running', Ride: 'riding', Walk: 'walking', All: 'training' };
const actNoun = (focus, n) => (focus === 'Run' ? (n === 1 ? 'run' : 'runs') : n === 1 ? 'activity' : 'activities');

export function render(el, [yearParam]) {
  const years = yearsWithData(store.activities);
  if (!years.length) { el.innerHTML = '<div class="empty">No activities yet.</div>'; return; }
  const year = years.includes(yearParam) ? yearParam : years[0];
  const hasRuns = store.activities.some((a) => groupOf(a) === 'Run' && localDate(a).startsWith(year));
  let focus = localStorage.getItem(FOCUS_KEY) || 'Run';
  if (focus === 'Run' && !hasRuns) focus = 'All';

  const r = yearReview(store.activities, year, focus, { asOf: today() });
  const soFar = year === today().slice(0, 4);
  const delta = (now, prev) => (prev ? Math.round(((now - prev) / prev) * 100) : null);
  const dd = delta(r.totals.distance, r.prevToDate.distance);

  el.innerHTML = `
    <div class="review">
      <div class="page-head">
        <div><h1>Year in review</h1><div class="muted small">Your ${escapeHtml(year)}${soFar ? ' so far' : ''}. Look at you go.</div></div>
        <div class="row head-tools">
          ${nerdSwitchHtml()}
          <div class="seg" role="group" aria-label="Year">${years.slice(0, 5).map((y) => `<button data-year="${y}" aria-pressed="${y === year}">${y}</button>`).join('')}</div>
          ${hasRuns ? `<div class="seg" role="group" aria-label="Activities">${['Run', 'All'].map((f) => `<button data-focus="${f}" aria-pressed="${f === focus}">${f === 'Run' ? 'Runs' : 'Everything'}</button>`).join('')}</div>` : ''}
        </div>
      </div>

      ${!r.acts.length ? `<div class="card empty">No ${focus === 'Run' ? 'runs' : 'activities'} in ${year}.</div>` : `
      <section class="rv-hero">
        <div class="rv-kicker">${escapeHtml(year)}${soFar ? ' so far' : ''} · your year in ${noun[focus]}</div>
        <div class="rv-big">${km(r.totals.distance)}<span>km</span></div>
        ${dd != null ? `<div class="rv-delta ${dd >= 0 ? 'up' : ''}">${dd >= 0 ? '▲' : '▼'} ${Math.abs(dd)}% vs ${soFar ? 'same time in ' : ''}${Number(year) - 1}</div>` : ''}
        <div class="rv-stats">
          <div><b>${r.totals.count}</b><span>${actNoun(focus, r.totals.count)}</span></div>
          <div><b>${fmtNum(r.totals.time / 3600, 0)}</b><span>hours moving</span></div>
          <div><b>${fmtNum(r.totals.elevation, 0)}</b><span>m climbed</span></div>
          <div><b>${r.activeDays}</b><span>active days</span></div>
        </div>
      </section>

      <section class="rv-equiv">
        ${equiv('🏅', fmtNum(r.equivalents.marathons, 1), 'marathons', 'of distance')}
        ${equiv('🏔️', r.equivalents.everests >= 1 ? `${fmtNum(r.equivalents.everests, 1)}×` : `${Math.round(r.equivalents.everests * 100)}%`, 'Everest', 'climbed, base to summit')}
        ${equiv('🌍', `${fmtNum(r.equivalents.earthPct * 100, 1)}%`, 'of the way', 'around the Earth')}
        ${equiv('⏱️', fmtNum(r.equivalents.days, 1), 'days', 'spent moving, non-stop')}
      </section>

      <section class="card rv-art">
        <div class="card-head"><div><h2>Your year in lines</h2><p class="muted small">${r.topArea.length} ${actNoun(focus, r.topArea.length)} in your main area${r.areas > 1 ? ` · ${r.areas} different areas explored` : ''}</p></div></div>
        <div id="art"></div>
      </section>

      <section class="card" id="where">
        <div class="card-head"><div><h2>Where you ran</h2><p class="muted small">Countries and states or regions, worked out on this device from where each ${actNoun(focus, 1)} started.</p></div></div>
        <div id="where-body" class="muted small">Working out where you've been…</div>
      </section>

      ${spotsHtml(r, focus)}

      <section class="card nerd-only">
        <div class="card-head"><div><h2>Every day of ${escapeHtml(year)}</h2><p class="muted small">Each square is a day, coloured by distance.</p></div>
          <div class="rv-legend"><span>Less</span>${[0, 1, 2, 3, 4, 5].map((i) => `<i class="q${i}"></i>`).join('')}<span>More</span></div>
        </div>
        <div class="rv-cal-wrap"><div id="cal"></div></div>
        <div class="rv-facts">
          <div><b>${r.streak.len} days</b><span>longest streak${r.streak.len > 1 ? ` · ${fmtDate(r.streak.start, { day: 'numeric', month: 'short' })} – ${fmtDate(r.streak.end, { day: 'numeric', month: 'short' })}` : ''}</span></div>
          <div><b>${r.activeDays} of ${soFar ? daysSoFar(year) : daysIn(year)}</b><span>days you were active</span></div>
          ${r.longestBreak.len ? `<div><b>${r.longestBreak.len} days</b><span>longest break · from ${fmtDate(r.longestBreak.start, { day: 'numeric', month: 'short' })}</span></div>` : ''}
        </div>
      </section>

      <div class="grid cols-2 nerd-only">
        <section class="card">
          <div class="card-head"><div><h2>Month by month</h2><p class="muted small">Your biggest month was <b>${MONTHS[r.bestMonth.month]}</b>: ${km(r.bestMonth.distance)} km over ${r.bestMonth.count} ${actNoun(focus, r.bestMonth.count)}.</p></div></div>
          <div id="months"></div>
          <details class="table-view"><summary>Show as table</summary><div class="scroll">${table(['Month', 'Distance', actNoun(focus, 2)[0].toUpperCase() + actNoun(focus, 2).slice(1), 'Time'], r.months.map((m) => [MONTHS[m.month], `${km(m.distance, 1)} km`, m.count, fmtDuration(m.time)]))}</div></details>
        </section>

        <section class="card">
          <div class="card-head"><div><h2>Your rhythm</h2><p class="muted small">${rhythmLine(r)}</p></div></div>
          <div class="rv-rhythm"><div id="clock"></div><div id="dows"></div></div>
        </section>
      </div>

      <section>
        <h2 class="rv-h2">Highlights</h2>
        <div class="rv-highlights">
          ${hl('Longest', r.highlights.longest, (a) => `${km(a.distance, 1)} km`)}
          ${focus === 'Run' || r.highlights.fastest5k ? hl('Fastest 5K+', r.highlights.fastest5k, (a) => fmtPace(paceOf(a))) : ''}
          ${hl('Most climbing', r.highlights.hilliest?.total_elevation_gain ? r.highlights.hilliest : null, (a) => `${Math.round(a.total_elevation_gain)} m`)}
          ${hl('Longest time out', r.highlights.longestTime, (a) => fmtDuration(a.moving_time))}
          ${r.highlights.biggestWeek ? `<div class="card rv-hl"><div class="rv-hl-ico">📈</div><div><div class="muted small">Biggest week</div><b>${km(r.highlights.biggestWeek.distance, 1)} km</b><div class="muted small">w/c ${fmtDate(r.highlights.biggestWeek.week, { day: 'numeric', month: 'short' })}</div></div></div>` : ''}
          ${r.records ? `<div class="card rv-hl"><div class="rv-hl-ico">⭐</div><div><div class="muted small">Records & milestones</div><b>${r.records}</b><div class="muted small">from your activity feedback</div></div></div>` : ''}
        </div>
      </section>

      ${factsHtml(funFacts(r.acts))}

      <div class="nerd-only">${compareHtml(r)}</div>

      <div class="grid cols-2 nerd-only">
        ${distancesHtml(r)}
        ${r.mix.length > 1 ? `<section class="card">
          <div class="card-head"><div><h2>How you spent your time</h2><p class="muted small">All activities in ${escapeHtml(year)}, by time.</p></div></div>
          ${mixHtml(r.mix)}
        </section>` : ''}
      </div>

      <section class="card rv-share">
        <div><h2>Share your year</h2><p class="muted small">A poster of your year (1080×1350), ready for Instagram, stories or the group chat.</p></div>
        <div class="row">
          ${canShareFiles() ? '<button class="btn primary" id="poster-share">Share image</button>' : ''}
          <button class="btn${canShareFiles() ? '' : ' primary'}" id="poster">Download image</button>
        </div>
      </section>
      `}
    </div>
    <div class="rv-tip" id="tip" hidden></div>`;

  el.querySelectorAll('[data-year]').forEach((b) => b.addEventListener('click', () => (location.hash = `#/review/${b.dataset.year}`)));
  el.querySelectorAll('[data-focus]').forEach((b) => b.addEventListener('click', () => { localStorage.setItem(FOCUS_KEY, b.dataset.focus); render(el, [year]); }));
  bindNerdSwitch(el);
  if (!r.acts.length) return;

  const art = routeArt(r.topArea, 900, 24);
  el.querySelector('#art').innerHTML = art.paths.length
    ? `<svg class="rv-art-svg" viewBox="0 0 ${art.width} ${art.height}" role="img" aria-label="All your routes in your main area, drawn together">${art.paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`
    : '<p class="muted">No GPS routes this year.</p>';
  el.querySelector('#cal').innerHTML = calendarSvg(r, year);
  el.querySelector('#months').innerHTML = monthsSvg(r);
  el.querySelector('#clock').innerHTML = clockSvg(r.rhythm.hours);
  el.querySelector('#dows').innerHTML = dowSvg(r.rhythm.dows);
  el.querySelector('#poster').addEventListener('click', () => downloadPoster(r, art, soFar));
  el.querySelector('#poster-share')?.addEventListener('click', () => downloadPoster(r, art, soFar, true));
  bindTips(el);
  fillWhere(el.querySelector('#where-body'), r, year, focus);
}

// ---- places ----------------------------------------------------------------
function spotsHtml(r, focus) {
  const spots = favouriteSpots(r.acts);
  const routes = goToRoutes(r.acts).slice(0, 3);
  if (!spots.length && !routes.length) return '';
  const n = (x) => actNoun(focus, x);
  const osm = (at) => `https://www.openstreetmap.org/?mlat=${at[0].toFixed(5)}&mlon=${at[1].toFixed(5)}#map=16/${at[0].toFixed(5)}/${at[1].toFixed(5)}`;
  const top = spots[0];
  return `<section class="card">
    <div class="card-head"><div><h2>Your spots</h2><p class="muted small">The places you keep coming back to. A pass is each separate time you went through, so every lap of a loop counts.</p></div></div>
    ${top ? `<div class="rv-spot-hero">
      ${spotArt(r.acts, top.at)}
      <div>
        <div class="rv-kicker">Favourite spot</div>
        <div class="rv-spot-big">${fmtNum(top.passes)}<span> passes</span></div>
        <p>You went through here on <b>${top.acts} ${n(top.acts)}</b>${top.most > 1 ? `, and did up to <b>${top.most} laps</b> in one go (${escapeHtml(top.mostAct.name)}, ${fmtDate(localDate(top.mostAct), { day: 'numeric', month: 'short' })})` : ''}.</p>
        <p class="small"><a href="${osm(top.at)}" target="_blank" rel="noopener">See this spot on a map ↗</a></p>
      </div>
    </div>` : ''}
    ${spots.length > 1 ? `<div class="rv-spot-list">${spots.slice(1).map((s, i) => `<div class="rv-spot-row">${spotArt(r.acts, s.at, 72)}<div><b>${fmtNum(s.passes)} passes</b> on ${s.acts} ${n(s.acts)}${s.most > 1 ? ` · up to ${s.most} laps` : ''}<div class="small"><a href="${osm(s.at)}" target="_blank" rel="noopener">Spot #${i + 2} on a map ↗</a></div></div></div>`).join('')}</div>` : ''}
    ${routes.length ? `<h3 class="rv-sub">Go-to routes</h3>
    <div class="rv-routes">${routes.map((g) => `<a class="rv-route" href="#/activities/${encodeURIComponent(g.best.id)}">
      <div class="rv-hl-thumb">${routeSvg(g.rep.polyline, 64)}</div>
      <div><b>${g.count}×</b> <span class="muted">· ${km(g.typical, 1)} km</span>
        <div class="muted small">${fmtNum(g.distance / 1000, 0)} km in total${focus === 'Run' ? ` · best ${fmtPace(paceOf(g.best))}` : ''} · last ${fmtDate(g.last, { day: 'numeric', month: 'short' })}</div></div>
    </a>`).join('')}</div>` : ''}
  </section>`;
}

/** Every track near `at`, clipped to a circle, with the spot pinned in the middle. */
function spotArt(acts, at, size = 200, radius = 700) {
  const k = Math.cos((at[0] * Math.PI) / 180);
  const scale = (size / 2 - 6) / (radius / 111320);
  const xy = (p) => [size / 2 + (p[1] - at[1]) * k * scale, size / 2 - (p[0] - at[0]) * scale];
  const paths = [];
  for (const a of acts) {
    if (!a.polyline) continue;
    let d = '', pen = false;
    for (const p of decode(a.polyline)) {
      if (metres(p, at) > radius) { pen = false; continue; }
      const [x, y] = xy(p);
      d += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
      pen = true;
    }
    if (d) paths.push(d);
  }
  return `<svg class="rv-spot-art" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}" class="bg"/>
    ${paths.map((d) => `<path d="${d}"/>`).join('')}
    <circle cx="${size / 2}" cy="${size / 2}" r="${Math.max(4, size / 28)}" class="pin"/>
  </svg>`;
}

async function fillWhere(box, r, year, focus) {
  try {
    const f = focusFilter(focus);
    const before = store.activities.filter((a) => f(a) && localDate(a) < `${year}-01-01`);
    const pts = [...r.acts, ...before].map(startOf);
    const res = await whereAll(pts);
    if (!box.isConnected) return;
    const now = res.slice(0, r.acts.length), then = res.slice(r.acts.length);
    const seenC = new Set(then.filter(Boolean).map((x) => x.country));
    const seenS = new Set(then.filter(Boolean).map((x) => `${x.country}|${x.state}`));
    const countries = new Map();
    now.forEach((x, i) => {
      if (!x) return;
      const c = countries.get(x.country) || { code: x.country, name: x.countryName, count: 0, states: new Map() };
      c.count++;
      const st = c.states.get(x.state) || { name: x.state, type: x.stateType, count: 0, isNew: !seenS.has(`${x.country}|${x.state}`) };
      st.count++;
      c.states.set(x.state, st);
      countries.set(x.country, c);
    });
    if (!countries.size) { box.textContent = 'No GPS locations this year.'; return; }
    const list = [...countries.values()].sort((a, b) => b.count - a.count);
    const nStates = list.reduce((s, c) => s + c.states.size, 0);
    const newC = list.filter((c) => !seenC.has(c.code));
    const newS = list.flatMap((c) => [...c.states.values()].filter((s) => s.isNew && seenC.has(c.code)));
    const anyBefore = then.some(Boolean);
    box.classList.remove('muted', 'small');
    box.innerHTML = `
      <div class="rv-where-stats">
        <div><b>${list.length}</b><span>${list.length === 1 ? 'country' : 'countries'}</span></div>
        <div><b>${nStates}</b><span>states & regions</span></div>
        ${anyBefore ? `<div><b>${newC.length + newS.length}</b><span>new to you this year</span></div>` : ''}
      </div>
      <ul class="rv-countries">${list.map((c) => `<li>
        <div class="rv-country"><span class="rv-flag" aria-hidden="true">${flag(c.code)}</span><b>${escapeHtml(c.name)}</b>${anyBefore && !seenC.has(c.code) ? '<span class="chip new">New</span>' : ''}<span class="muted small">${c.count} ${actNoun(focus, c.count)}</span></div>
        <div class="rv-states">${[...c.states.values()].sort((a, b) => b.count - a.count).map((s) => `<span class="chip${anyBefore && s.isNew ? ' fresh' : ''}" title="${escapeHtml(s.type)}">${escapeHtml(s.name)} · ${s.count}</span>`).join('')}</div>
      </li>`).join('')}</ul>`;
  } catch (err) {
    box.textContent = 'Couldn’t work out locations right now.';
    console.warn(err);
  }
}

// ---------------------------------------------------------------------------
const daysIn = (y) => (new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1 ? 366 : 365);
const daysSoFar = (y) => Math.round((Date.parse(today()) - Date.UTC(y, 0, 1)) / 86400000) + 1;

function equiv(icon, big, label, sub) {
  return `<div class="card rv-eq"><div class="rv-eq-ico" aria-hidden="true">${icon}</div><div><b>${big}</b> ${label}<div class="muted small">${sub}</div></div></div>`;
}

function hl(label, a, value) {
  if (!a) return '';
  const icon = { Longest: '📏', 'Fastest 5K+': '⚡', 'Most climbing': '⛰️', 'Longest time out': '⏳' }[label];
  return `<a class="card rv-hl" href="#/activities/${encodeURIComponent(a.id)}">
    <div class="rv-hl-thumb">${a.polyline ? routeSvg(a.polyline, 64) : `<span aria-hidden="true">${icon}</span>`}</div>
    <div><div class="muted small">${label}</div><b>${value(a)}</b><div class="muted small">${escapeHtml(a.name)} · ${fmtDate(localDate(a), { day: 'numeric', month: 'short' })}</div></div>
  </a>`;
}

function rhythmLine(r) {
  const { early, evening, favDay, earliest } = r.rhythm;
  const who = early >= 0.5 ? `<b>Early bird</b>: ${Math.round(early * 100)}% started before 9 am` : evening >= 0.5 ? `<b>Night owl</b>: ${Math.round(evening * 100)}% started after 5 pm` : `<b>All-day athlete</b>: no single time of day dominates`;
  return `${who}. Favourite day: <b>${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][favDay]}</b>.${earliest ? ` Earliest start: ${earliest.start_date_local.slice(11, 16)}.` : ''}`;
}

function compareHtml(r) {
  if (!r.prev.count) return '';
  const row = (label, now, prev, fmt, higherIsBetter = true) => {
    const d = prev ? (now - prev) / prev : 0;
    const good = higherIsBetter ? d > 0 : d < 0;
    return `<tr><td>${label}</td><td class="num muted">${fmt(prev)}</td><td class="num"><b>${fmt(now)}</b></td><td class="num ${Math.abs(d) >= 0.005 && good ? 'up' : ''}">${prev && Math.abs(d) >= 0.005 ? `${d > 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100))}%` : '–'}</td></tr>`;
  };
  const p = r.pace, faster = isFinite(p.now) && isFinite(p.prev) ? Math.round(p.prev - p.now) : null;
  return `<section class="card">
    <div class="card-head"><div><h2>${r.year} vs ${Number(r.year) - 1}</h2>${faster != null && r.focus === 'Run' ? `<p class="muted small">Your typical run pace ${faster > 0 ? `got <b>${faster} s/km faster</b>` : faster < 0 ? `was ${-faster} s/km slower` : 'held steady'} (${fmtPace(p.prev)} → ${fmtPace(p.now)}).</p>` : ''}</div></div>
    <table class="rv-compare"><thead><tr><th><span class="sr-only">Measure</span></th><th class="num">${Number(r.year) - 1}</th><th class="num">${r.year}</th><th class="num">Change</th></tr></thead><tbody>
      ${row('Distance', r.totals.distance, r.prev.distance, (v) => `${km(v)} km`)}
      ${row(actNoun(r.focus, 2)[0].toUpperCase() + actNoun(r.focus, 2).slice(1), r.totals.count, r.prev.count, (v) => fmtNum(v))}
      ${row('Time moving', r.totals.time, r.prev.time, (v) => `${fmtNum(v / 3600, 0)} h`)}
      ${row('Climbing', r.totals.elevation, r.prev.elevation, (v) => `${fmtNum(v, 0)} m`)}
      ${r.focus === 'Run' && isFinite(p.now) && isFinite(p.prev) ? row('Typical pace', p.now, p.prev, (v) => fmtPace(v), false) : ''}
    </tbody></table>
  </section>`;
}

const MIX_LABEL = { Walk: 'Walk & hike' };
const mixLabel = (g) => MIX_LABEL[g] || g;
const MIX_VARS = ['--series-1', '--series-2', '--series-3', '--series-4'];
function mixHtml(mix) {
  const total = mix.reduce((s, m) => s + m.time, 0) || 1;
  const top = mix.slice(0, 3);
  const rest = mix.slice(3);
  const parts = rest.length ? [...top, { group: 'Other', time: rest.reduce((s, m) => s + m.time, 0), count: rest.reduce((s, m) => s + m.count, 0) }] : top;
  return `<div class="rv-mix" role="img" aria-label="${parts.map((p) => `${mixLabel(p.group)}: ${Math.round((p.time / total) * 100)}%`).join(', ')}">${parts
    .map((p, i) => { const pct = (p.time / total) * 100; return `<div style="flex:${p.time};background:var(${MIX_VARS[i]})" data-tip="${escapeHtml(mixLabel(p.group))}: ${fmtDuration(p.time)} · ${p.count} activities · ${Math.round(pct)}%">${pct >= 9 ? `${Math.round(pct)}%` : ''}</div>`; })
    .join('')}</div>
    <div class="legend" style="margin-top:10px">${parts.map((p, i) => `<span><span class="dot" style="background:var(${MIX_VARS[i]})"></span>${escapeHtml(mixLabel(p.group))} · ${fmtDuration(p.time)}</span>`).join('')}</div>`;
}

function table(head, rows) {
  return `<table><thead><tr>${head.map((h, i) => `<th class="${i ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

// ---- SVG infographics --------------------------------------------------------
function calendarSvg(r, year) {
  const cell = 13, gap = 3, top = 18, left = 30;
  const jan1 = `${year}-01-01`;
  const start = weekStart(jan1);
  const end = `${year}-12-31`;
  const vals = [...r.daily.values()].sort((a, b) => a - b);
  const q = (t) => vals[Math.floor(t * (vals.length - 1))] || 0;
  const cuts = [q(0.2), q(0.45), q(0.7), q(0.9)];
  const level = (v) => (!v ? 0 : 1 + cuts.filter((c) => v > c).length);
  let cells = '', months = '', col = 0;
  for (let w = start; w <= end; w = addDays(w, 7), col++) {
    for (let d = 0; d < 7; d++) {
      const day = addDays(w, d);
      if (day < jan1 || day > end) continue;
      const v = r.daily.get(day) || 0;
      cells += `<rect class="q${level(v)}" x="${left + col * (cell + gap)}" y="${top + d * (cell + gap)}" width="${cell}" height="${cell}" rx="3" data-tip="${fmtDate(day, { weekday: 'short', day: 'numeric', month: 'short' })}: ${v ? `${km(v, 1)} km` : 'rest day'}"/>`;
      if (day.slice(8) === '01') months += `<text x="${left + col * (cell + gap)}" y="11">${MONTHS[Number(day.slice(5, 7)) - 1]}</text>`;
    }
  }
  const days = [0, 2, 4].map((d) => `<text x="0" y="${top + d * (cell + gap) + 10}">${DAYS[d]}</text>`).join('');
  const width = left + col * (cell + gap);
  return `<svg class="rv-cal" viewBox="0 0 ${width} ${top + 7 * (cell + gap)}" width="${width}" role="img" aria-label="Calendar of daily distance">${months}${days}${cells}</svg>`;
}

function monthsSvg(r) {
  const W = 520, H = 220, top = 22, bottom = 22, left = 4;
  const max = Math.max(...r.months.map((m) => m.distance), 1);
  const slot = (W - left) / 12, bw = Math.min(24, slot * 0.6);
  const best = r.bestMonth.month;
  const bars = r.months.map((m, i) => {
    const h = ((H - top - bottom) * m.distance) / max;
    const x = left + i * slot + (slot - bw) / 2, y = H - bottom - h;
    const path = h > 0 ? `M${x},${H - bottom}V${y + Math.min(4, h)}Q${x},${y} ${x + Math.min(4, bw / 2)},${y}H${x + bw - Math.min(4, bw / 2)}Q${x + bw},${y} ${x + bw},${y + Math.min(4, h)}V${H - bottom}Z` : '';
    return `<g data-tip="${MONTHS[i]}: ${km(m.distance, 1)} km · ${m.count} ${actNoun(r.focus, m.count)}">
      <rect x="${left + i * slot}" y="0" width="${slot}" height="${H}" fill="transparent"/>
      ${path ? `<path d="${path}" class="${i === best ? 'best' : ''}"/>` : ''}
      ${i === best ? `<text class="val" x="${x + bw / 2}" y="${y - 6}" text-anchor="middle">${km(m.distance)} km</text>` : ''}
      <text x="${left + i * slot + slot / 2}" y="${H - 6}" text-anchor="middle">${MONTHS[i].slice(0, 1)}</text>
    </g>`;
  }).join('');
  return `<svg class="rv-months" viewBox="0 0 ${W} ${H}" role="img" aria-label="Distance per month"><line x1="0" x2="${W}" y1="${H - bottom}" y2="${H - bottom}" class="base"/>${bars}</svg>`;
}

function clockSvg(hours) {
  const S = 220, c = S / 2, r0 = 34, r1 = 98;
  const max = Math.max(...hours, 1);
  const bars = hours.map((n, h) => {
    const a = ((h + 0.5) / 24) * 2 * Math.PI - Math.PI / 2;
    const len = r0 + ((r1 - r0) * n) / max;
    const x0 = c + r0 * Math.cos(a), y0 = c + r0 * Math.sin(a), x1 = c + len * Math.cos(a), y1 = c + len * Math.sin(a);
    return `<g data-tip="${String(h).padStart(2, '0')}:00–${String(h).padStart(2, '0')}:59 · ${n} started"><line x1="${x0}" y1="${y0}" x2="${x1 + 0.01}" y2="${y1}" class="${n ? '' : 'zero'}"/><line x1="${c + r0 * Math.cos(a)}" y1="${c + r0 * Math.sin(a)}" x2="${c + r1 * Math.cos(a)}" y2="${c + r1 * Math.sin(a)}" class="hit"/></g>`;
  }).join('');
  const labels = [[0, 'midnight'], [6, '6am'], [12, 'noon'], [18, '6pm']].map(([h, t]) => {
    const a = (h / 24) * 2 * Math.PI - Math.PI / 2;
    return `<text x="${c + (r1 + 12) * Math.cos(a)}" y="${c + (r1 + 12) * Math.sin(a) + 4}" text-anchor="middle">${t}</text>`;
  }).join('');
  return `<svg class="rv-clock" viewBox="-30 -10 ${S + 60} ${S + 20}" role="img" aria-label="Start times by hour of day"><circle cx="${c}" cy="${c}" r="${r0 - 6}" class="face"/>${bars}${labels}</svg>`;
}

function factsHtml(facts) {
  if (!facts.length) return '';
  return `<section>
    <h2 class="rv-h2">Fun facts</h2>
    <div class="rv-facts-grid">${facts.map((f) => `
      <div class="card rv-fact">
        <div class="rv-fact-ico" aria-hidden="true">${f.icon}</div>
        <div class="rv-fact-val"><b>${typeof f.value === 'number' ? fmtNum(f.value) : escapeHtml(f.value)}</b> ${escapeHtml(f.unit)}</div>
        <p class="muted small">${escapeHtml(f.text)}</p>
      </div>`).join('')}</div>
  </section>`;
}

/** How many activities fell into each distance band, as a bar list. */
function distancesHtml(r) {
  const edges = r.focus === 'Ride' ? [0, 20, 40, 60, 80, 100, 150, Infinity] : [0, 3, 5, 8, 10, 15, 21.1, 30, Infinity];
  const bins = edges.slice(0, -1).map((lo, i) => ({ lo, hi: edges[i + 1], n: 0 }));
  for (const a of r.acts) if (a.distance > 0) { const k = a.distance / 1000; bins.find((b) => k >= b.lo && k < b.hi).n++; }
  while (bins.length > 1 && !bins.at(-1).n) bins.pop();
  if (!bins.some((b) => b.n)) return '';
  const label = (b) => (b.lo === 0 ? `Under ${b.hi} km` : b.hi === Infinity ? `${b.lo} km+` : `${b.lo}–${b.hi} km`);
  const max = Math.max(...bins.map((b) => b.n)), top = bins.find((b) => b.n === max);
  return `<section class="card">
    <div class="card-head"><div><h2>How far you went</h2><p class="muted small">Most of your ${actNoun(r.focus, 2)} were <b>${label(top).replace('Under', 'under')}</b>.</p></div></div>
    <div class="rv-dows rv-dists">${bins.map((b) => `<div data-tip="${label(b)}: ${b.n}"><span>${label(b)}</span><div class="track"><div class="${b === top ? 'best' : ''}" style="width:${(b.n / max) * 100}%"></div></div><span class="n">${b.n}</span></div>`).join('')}</div>
  </section>`;
}

function dowSvg(dows) {
  const max = Math.max(...dows, 1), fav = dows.indexOf(Math.max(...dows));
  return `<div class="rv-dows">${dows.map((n, i) => `<div data-tip="${DAYS[i]}: ${n}"><span>${DAYS[i]}</span><div class="track"><div class="${i === fav ? 'best' : ''}" style="width:${(n / max) * 100}%"></div></div><span class="n">${n}</span></div>`).join('')}</div>`;
}

function bindTips(el) {
  const tip = el.querySelector('#tip');
  el.addEventListener('pointermove', (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
    tip.style.transform = `translate(${x}px, ${e.clientY + 14}px)`;
  });
  el.addEventListener('pointerleave', () => (tip.hidden = true));
}

// ---- poster ------------------------------------------------------------------
/** Phones can hand an image straight to Instagram, WhatsApp and so on. */
function canShareFiles() {
  try { return !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'x.png', { type: 'image/png' })] }); } catch { return false; }
}

function downloadPoster(r, art, soFar, share = false) {
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const accent = '#ff7a2f';
  const font = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#16110e'); g.addColorStop(1, '#0b0b0b');
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  // route art (top area)
  if (art.paths.length) {
    const box = { x: 80, y: 360, w: W - 160, h: 520 };
    const s = Math.min(box.w / art.width, box.h / art.height);
    x.save();
    x.translate(box.x + (box.w - art.width * s) / 2, box.y + (box.h - art.height * s) / 2);
    x.scale(s, s);
    x.globalCompositeOperation = 'lighter';
    x.strokeStyle = 'rgba(255,122,47,0.32)';
    x.lineWidth = 2.2 / s; x.lineJoin = x.lineCap = 'round';
    for (const d of art.paths) x.stroke(new Path2D(d));
    x.restore();
  }

  x.fillStyle = accent; x.font = font(700, 34);
  x.fillText(`${r.year}${soFar ? ' SO FAR' : ''} · YEAR IN ${noun[r.focus].toUpperCase()}`, 80, 120);
  x.fillStyle = '#ffffff'; x.font = font(800, 170);
  const big = km(r.totals.distance);
  x.fillText(big, 72, 290);
  const bw = x.measureText(big).width;
  x.font = font(600, 64); x.fillStyle = '#bdbdbd'; x.fillText('km', 72 + bw + 18, 290);

  const stats = [[r.totals.count, actNoun(r.focus, r.totals.count)], [fmtNum(r.totals.time / 3600, 0), 'hours'], [fmtNum(r.totals.elevation, 0), 'm climbed'], [r.activeDays, 'active days']];
  stats.forEach(([v, l], i) => {
    const sx = 80 + i * 240;
    x.fillStyle = '#ffffff'; x.font = font(700, 52); x.fillText(String(v), sx, 1000);
    x.fillStyle = '#9c9c9c'; x.font = font(500, 26); x.fillText(l, sx, 1040);
  });

  // month bars
  const max = Math.max(...r.months.map((m) => m.distance), 1);
  const by = 1230, bh = 120, slot = (W - 160) / 12;
  r.months.forEach((m, i) => {
    const h = Math.max(m.distance ? 4 : 0, (bh * m.distance) / max);
    x.fillStyle = i === r.bestMonth.month ? accent : '#3a3a3a';
    x.beginPath(); x.roundRect(80 + i * slot + slot * 0.2, by - h, slot * 0.6, h, [6, 6, 0, 0]); x.fill();
    x.fillStyle = '#7a7a7a'; x.font = font(500, 22); x.textAlign = 'center';
    x.fillText(MONTHS[i].slice(0, 1), 80 + i * slot + slot / 2, by + 34); x.textAlign = 'left';
  });
  x.fillStyle = '#6a6a6a'; x.font = font(500, 22);
  x.textAlign = 'right'; x.fillText('Training Log', W - 80, H - 30); x.textAlign = 'left';

  const name = `year-in-review-${r.year}.png`;
  if (share) {
    // Built synchronously so the share sheet still counts as a response to the tap (Safari is strict).
    const bin = atob(c.toDataURL('image/png').split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    navigator.share({ files: [new File([bytes], name, { type: 'image/png' })], title: `My ${r.year} in training` })
      .catch((e) => { if (e.name !== 'AbortError') toast('Couldn’t open sharing. Use Download image instead.'); });
    return;
  }
  c.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
}

import '@fontsource-variable/nunito';
import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import './lib/install.js';
import { loadAll, store, onChange, hasData, isDemo, syncNow, exitDemo, toast } from './store.js';
import { escapeHtml } from './lib/format.js';
import { preloadGoogle } from './lib/drive.js';
import * as dashboard from './views/dashboard.js';
// The map (Leaflet + MapLibre) is only downloaded when someone opens the Heatmap.
const heatmap = {
  fullBleed: true,
  render(el, params) {
    let off = null, gone = false;
    el.innerHTML = '<div class="loading">Loading the map…</div>';
    Promise.all([import('./views/heatmap.js'), import('leaflet/dist/leaflet.css')])
      .then(([m]) => { if (!gone) { el.innerHTML = ''; off = m.render(el, params) || null; } })
      .catch(() => { if (!gone) el.innerHTML = '<div class="empty">Couldn’t load the map. Check your connection and try again.</div>'; });
    return () => { gone = true; off?.(); };
  },
};
import * as activities from './views/activities.js';
import * as plans from './views/plans.js';
import * as settings from './views/settings.js';
import * as start from './views/start.js';
import * as review from './views/review.js';
import * as help from './views/help.js';
import * as about from './views/about.js';
import { enabled } from './features.js';
import { applyPrefs } from './lib/prefs.js';

// Plans is out of the menu but still reachable by link (races link to a matching plan).
const routes = { '': dashboard, map: heatmap, activities, plans, settings, start, review, help, about };
const app = document.getElementById('app');
let cleanup = null;

function relTime(iso) {
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / 1440)} days ago`;
}

function accountChip() {
  if (isDemo()) return `<span class="chip">Demo data</span><button class="link small" data-act="exit-demo">Use my own data</button>`;
  if (store.mode === 'google') {
    const a = store.account || {};
    const s = store.sync;
    const status = {
      syncing: '<span class="sync-dot busy"></span>Saving to Drive…',
      pending: '<span class="sync-dot busy"></span>Saving to Drive…',
      synced: `<span class="sync-dot ok"></span>Saved to Drive${s.at ? ` · ${relTime(s.at)}` : ''}`,
      idle: '<span class="sync-dot ok"></span>Google Drive',
      'needs-auth': '<button class="link small" data-act="sync">Sync with Google Drive</button>',
      error: `<button class="link small" data-act="sync" title="${escapeHtml(s.error || '')}">Couldn’t sync · Retry</button>`,
    }[s.state] || '';
    return `<span class="acct-status">${status}</span><a class="avatar" href="#/settings" title="${escapeHtml(a.email || '')}">${a.picture ? `<img src="${escapeHtml(a.picture)}" alt="" referrerpolicy="no-referrer" />` : escapeHtml((a.name || '?')[0])}</a>`;
  }
  if (store.mode === 'device' && hasData()) return '<a class="small muted" href="#/settings">Saved on this device only</a>';
  return '';
}

function renderChrome() {
  const onboarding = !hasData() && !isDemo();
  document.querySelectorAll('#nav [data-feature]').forEach((a) => { a.hidden = !enabled(a.dataset.feature); });
  document.getElementById('nav').hidden = onboarding;
  document.body.classList.toggle('no-nav', onboarding);
  const acct = document.getElementById('sync-status');
  acct.innerHTML = accountChip();
  acct.querySelector('[data-act=sync]')?.addEventListener('click', () => syncNow().catch((e) => toast(e.message, 6000)));
  acct.querySelector('[data-act=exit-demo]')?.addEventListener('click', exitDemo);

  const banner = document.getElementById('banner');
  banner.innerHTML = isDemo()
    ? `<div class="banner"><strong>You're looking at demo data.</strong><span class="muted">It's made up, and changes aren't saved.</span><span class="spacer"></span><button class="btn primary" data-act="exit-demo">Use my own Strava data</button></div>`
    : '';
  banner.querySelector('[data-act=exit-demo]')?.addEventListener('click', exitDemo);

  document.getElementById('footer-source').innerHTML = store.mode === 'google'
    ? 'Your data is stored in your browser and in your own Google Drive, never on this site.'
    : 'Your Strava data is processed in your browser and never uploaded to this site.';
}

// Re-draw the page when data arrives from Google Drive (but not on every plan edit).
// Re-render the page when the data behind it changes (an import, or a sync that brought edits from another device).
const dataSig = () => `${store.activities.length}|${store.activities.at(-1)?.id || ''}|${store.meta.last_sync || ''}|${JSON.stringify(store.goals)}|${JSON.stringify(store.gear)}`;
let lastSig = '';

function route({ keepScroll = false } = {}) {
  const y = window.scrollY;
  let [name = '', ...params] = location.hash.replace(/^#\/?/, '').split('/');
  // Nothing imported yet: everything leads to the welcome / setup page.
  if (!hasData() && !isDemo() && name !== 'start' && name !== 'settings' && name !== 'help' && name !== 'about') { location.replace('#/start'); return; }
  if (routes[name]?.feature && !enabled(routes[name].feature)) name = '';
  const view = routes[name] || dashboard;
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#/${name}`));
  cleanup?.();
  app.className = view.fullBleed ? 'full' : '';
  app.innerHTML = '';
  lastSig = dataSig();
  cleanup = view.render(app, params.map(decodeURIComponent)) || null;
  window.scrollTo(0, keepScroll ? y : 0);
}

applyPrefs();
await loadAll();
preloadGoogle();
renderChrome();
onChange(() => {
  renderChrome();
  if (dataSig() !== lastSig) route({ keepScroll: true });
});
window.addEventListener('hashchange', () => route());
window.addEventListener('beforeunload', (e) => { if (store.sync.state === 'syncing') e.preventDefault(); });
route();

// Offline support and "Add to Home Screen". Only in the built site: in dev it would cache stale code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (document.readyState === 'complete') register(); else window.addEventListener('load', register);
}

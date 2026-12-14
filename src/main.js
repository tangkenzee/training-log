import './style.css';
import 'leaflet/dist/leaflet.css';
import { loadAll, store, onChange, publishPlans, discardDraft, toast, saveImport, isLocal } from './store.js';
import { isConfigured } from './lib/github.js';
import { escapeHtml } from './lib/format.js';
import * as dashboard from './views/dashboard.js';
import * as heatmap from './views/heatmap.js';
import * as activities from './views/activities.js';
import * as plans from './views/plans.js';
import * as settings from './views/settings.js';
import * as start from './views/start.js';
import * as review from './views/review.js';
import * as unlock from './views/unlock.js';
import { enabled } from './features.js';

const routes = { '': dashboard, map: heatmap, activities, plans, settings, start, review, unlock };
const app = document.getElementById('app');
let cleanup = null;

function relTime(iso) {
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 60) return `${mins} min ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / 1440)} days ago`;
}

const ownerLocked = () => !isLocal() && store.locked;

function renderChrome() {
  document.querySelectorAll('#nav [data-feature]').forEach((a) => { a.hidden = !enabled(a.dataset.feature, isLocal()); });
  // The owner's data is encrypted and this device hasn't unlocked it: visitors only get the setup page.
  document.getElementById('nav').hidden = ownerLocked();
  document.body.classList.toggle('no-nav', ownerLocked());
  const m = store.meta;
  if (ownerLocked()) {
    document.getElementById('sync-status').textContent = '';
    document.getElementById('footer-source').innerHTML = 'Your Strava data is read only in your browser';
    document.getElementById('banner').innerHTML = '';
    return;
  }
  if (isLocal()) {
    document.getElementById('sync-status').textContent = store.activities.length ? `Your data · updated ${relTime(m.last_sync)}` : 'Your data';
    document.getElementById('footer-source').innerHTML = 'Your data is stored only in this browser · from your Strava export · <a href="#/start">Add a newer export</a>';
    document.getElementById('banner').innerHTML = '';
    return;
  }
  document.getElementById('sync-status').textContent = m.last_sync ? `${m.demo ? 'Demo data' : 'Synced'} ${relTime(m.last_sync)}` : '';
  const src = { strava: 'Strava', 'strava-archive': 'Strava export', intervals: 'intervals.icu', demo: 'demo data' }[m.source] || '—';
  document.getElementById('footer-source').innerHTML =
    `Data from ${src}${m.source === 'strava' ? ' · Powered by Strava' : ''}${m.athlete?.name && !m.demo ? ` · ${escapeHtml(m.athlete.name)}` : ''} · <a href="#/start">Use this with your own Strava data</a>`;

  const banner = document.getElementById('banner');
  const parts = [];
  if (m.demo) parts.push(`<div class="banner"><strong>Showing synthetic demo data.</strong><span class="muted">Import your Strava export or connect intervals.icu to replace it.</span><span class="spacer"></span><a class="btn" href="#/settings">Import data</a></div>`);
  if (store.pendingImport) {
    parts.push(`<div class="banner"><strong>Imported data isn't saved yet</strong><span class="muted">${isConfigured() ? 'Save to commit it to your repo; the site redeploys in about 2 minutes.' : 'Add a GitHub token in Settings to save straight to the repo, or download the files and upload them to public/data/.'}</span><span class="spacer"></span><button class="btn primary" data-act="save-import">${isConfigured() ? 'Save to repo' : 'Download files'}</button></div>`);
  }
  if (store.dirty) {
    parts.push(`<div class="banner"><strong>Unsaved plan changes</strong><span class="muted">${isConfigured() ? 'Publish to commit them to the repo.' : 'Add a GitHub token in Settings to save to the repo, or download the file.'}</span><span class="spacer"></span><button class="btn" data-act="discard">Discard</button><button class="btn primary" data-act="publish">${isConfigured() ? 'Publish' : 'Download plans.json'}</button></div>`);
  }
  banner.innerHTML = parts.join('');
  banner.querySelector('[data-act=publish]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const r = await publishPlans();
      toast(r.committed ? 'Plans committed. The site redeploys in about a minute.' : 'Downloaded plans.json. Commit it to public/data/ in your repo.');
    } catch (err) {
      toast(err.message, 6000);
      e.target.disabled = false;
    }
  });
  banner.querySelector('[data-act=save-import]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const r = await saveImport();
      toast(r.committed ? 'Saved. The site redeploys in about 2 minutes.' : 'Downloaded activities.json and meta.json. Upload both to public/data/ in your repo.', 6000);
    } catch (err) {
      toast(err.message, 6000);
      e.target.disabled = false;
    }
  });
  banner.querySelector('[data-act=discard]')?.addEventListener('click', () => confirm('Discard unsaved plan changes?') && discardDraft());
}

function route() {
  let [name = '', ...params] = location.hash.replace(/^#\/?/, '').split('/');
  // In own-data mode with nothing imported yet, everything leads to the setup steps.
  if (isLocal() && !store.activities.length && name !== 'start' && name !== 'settings') { location.replace('#/start'); return; }
  if (ownerLocked() && name !== 'start' && name !== 'unlock') { location.replace('#/start'); return; }
  if (!ownerLocked() && name === 'unlock') { location.replace('#/'); return; }
  if (routes[name]?.feature && !enabled(routes[name].feature, isLocal())) name = '';
  const view = routes[name] || dashboard;
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#/${name}`));
  cleanup?.();
  app.className = view.fullBleed ? 'full' : '';
  app.innerHTML = '';
  cleanup = view.render(app, params.map(decodeURIComponent)) || null;
  window.scrollTo(0, 0);
}

await loadAll();
renderChrome();
onChange(renderChrome);
window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', (e) => { if (store.pendingImport) e.preventDefault(); });
route();

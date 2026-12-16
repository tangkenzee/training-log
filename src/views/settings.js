// Account, sync and data management. There is no server: data lives in this browser and,
// when signed in, in a file in the person's own Google Drive.
import { nerdSwitchHtml, bindNerdSwitch, THEMES, getTheme, setTheme } from '../lib/prefs.js';
import { store, toast, isDemo, importFile, downloadBackup, signIn, signOut, syncNow, deleteAllData, regenerateFeedback, exitDemo } from '../store.js';
import { googleConfigured, FILE_NAME } from '../lib/drive.js';
import { localDate } from '../lib/dates.js';
import { fmtDate, escapeHtml } from '../lib/format.js';

export function render(el) {
  const n = store.activities.length;
  const google = store.mode === 'google';
  const a = store.account || {};
  const s = store.sync;
  const syncText = { synced: `Saved ${s.at ? new Date(s.at).toLocaleString() : ''}`, syncing: 'Saving…', pending: 'Changes waiting to be saved', 'needs-auth': 'Sign in again to sync this session', error: `Couldn't sync: ${s.error || 'unknown error'}`, idle: '–' }[s.state] || '–';

  if (isDemo()) {
    el.innerHTML = `<div class="page-head"><div><h1>Settings</h1></div></div>
      <section class="card"><p>You're looking at demo data. Nothing here is saved.</p><button class="btn primary" id="exit">Use my own Strava data</button></section>
      ${displayHtml()}`;
    el.querySelector('#exit').addEventListener('click', exitDemo);
    bindDisplay(el);
    return;
  }

  el.innerHTML = `
    <div class="page-head"><div><h1>Settings</h1><div class="muted small">${google ? 'Your data is saved in this browser and in your Google Drive.' : 'Your data is saved only in this browser.'}</div></div></div>
    <div class="grid cols-2">
      <section class="card">
        <div class="card-head"><div><h2>Account</h2></div></div>
        ${google ? `
          <div class="acct-row">
            <span class="avatar big">${a.picture ? `<img src="${escapeHtml(a.picture)}" alt="" referrerpolicy="no-referrer" />` : escapeHtml((a.name || '?')[0])}</span>
            <div><b>${escapeHtml(a.name || '')}</b><div class="muted small">${escapeHtml(a.email || '')}</div></div>
          </div>
          <table style="margin-top:12px">
            <tr><td class="muted">Google Drive</td><td>${escapeHtml(syncText)}</td></tr>
            <tr><td class="muted">File</td><td>“${FILE_NAME}” in your Drive</td></tr>
          </table>
          <div class="row" style="margin-top:14px">
            <button class="btn primary" id="sync">Sync now</button>
            <button class="btn" id="signout">Sign out</button>
          </div>
          <p class="muted small">Signing out removes the copy on this device. Your data stays safe in your Google Drive. The site can only see the one file it created there.</p>`
        : `
          <p class="muted small">You're using the site without an account, so your data lives only in this browser. Clearing your browser data deletes it.</p>
          <button class="btn google" id="signin" ${googleConfigured() ? '' : 'disabled'}>Sign in with Google</button>
          <p class="muted small">${googleConfigured() ? 'Keeps a copy in a file in <b>your own Google Drive</b>, so it’s on all your devices. What’s already here is kept and added to it.' : 'Google sign-in is coming soon.'}</p>
          <p id="signin-status" class="small"></p>`}
      </section>

      ${displayHtml()}

      <section class="card">
        <div class="card-head"><div><h2>Your data</h2></div></div>
        <table>
          <tr><td class="muted">Activities</td><td>${n}${n ? ` (${fmtDate(localDate(store.activities[0]))} → ${fmtDate(localDate(store.activities.at(-1)))})` : ''}</td></tr>
          <tr><td class="muted">Training plans</td><td>${store.plans.length}</td></tr>
          <tr><td class="muted">Races</td><td>${store.races.length}</td></tr>
          <tr><td class="muted">Last import</td><td>${store.meta.last_sync ? new Date(store.meta.last_sync).toLocaleString() : '–'}</td></tr>
        </table>
        <div class="row" style="margin-top:14px">
          <a class="btn primary" href="#/start">Add a newer Strava export</a>
          <label class="btn" style="cursor:pointer" title="From a Coros, Garmin or other watch app">Add activity files<input type="file" id="tracks" multiple accept=".fit,.gpx,.tcx,.gz" hidden /></label>
          <button class="btn" id="regen" ${n ? '' : 'disabled'} title="Recompute feedback for every activity, e.g. after adding a plan that covers past dates">Regenerate feedback</button>
        </div>
        <p class="muted small" id="tracks-status">Got a Coros or Garmin watch? Export .fit, .gpx or .tcx files from its app and add them here. Activities already on Strava aren’t doubled.</p>
      </section>

      <section class="card">
        <div class="card-head"><div><h2>Backup</h2><p class="muted small">A file with all your activities and plans. Use it to keep a copy of your own, or to move to a device where you don't sign in.</p></div></div>
        <div class="row">
          <button class="btn" id="backup" ${n ? '' : 'disabled'}>Download backup</button>
          <label class="btn" style="cursor:pointer">Restore a backup<input type="file" id="restore" accept=".json,application/json" hidden /></label>
        </div>
        <p class="muted small" id="restore-status"></p>
      </section>

      <section class="card">
        <div class="card-head"><div><h2>Delete my data</h2><p class="muted small">Removes everything from this browser${google ? ' and deletes the file in your Google Drive' : ''}. This can't be undone unless you have a backup or your Strava export.</p></div></div>
        <button class="btn danger" id="delete" ${n || google ? '' : 'disabled'}>Delete my data</button>
      </section>
    </div>`;

  bindDisplay(el);
  el.querySelector('#sync')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { await syncNow(); toast('Synced with Google Drive.'); render(el); } catch (err) { toast(err.message, 6000); e.target.disabled = false; }
  });
  el.querySelector('#signout')?.addEventListener('click', () => {
    if (store.sync.state === 'pending' || store.sync.state === 'needs-auth' || store.sync.state === 'error') {
      if (!confirm('Some changes haven’t been saved to Google Drive yet. Sign out anyway and lose them?')) return;
    }
    signOut();
  });
  el.querySelector('#signin')?.addEventListener('click', async (e) => {
    const st = el.querySelector('#signin-status');
    e.target.disabled = true;
    st.textContent = 'Signing in…';
    try { await signIn(); toast('Signed in. Your data is now saved to Google Drive.'); render(el); } catch (err) { st.textContent = `✗ ${err.message}`; e.target.disabled = false; }
  });
  el.querySelector('#regen').addEventListener('click', async () => { await regenerateFeedback(); toast('Feedback regenerated.'); });
  el.querySelector('#backup').addEventListener('click', downloadBackup);
  el.querySelector('#restore').addEventListener('change', async (e) => {
    const st = el.querySelector('#restore-status');
    try {
      const r = await importFile(e.target.files[0], (t) => (st.textContent = t));
      toast(`Restored. ${r.added} activities added.`);
      st.textContent = '';
    } catch (err) { st.textContent = `✗ ${err.message}`; }
    e.target.value = '';
  });
  el.querySelector('#tracks').addEventListener('change', async (e) => {
    const st = el.querySelector('#tracks-status');
    try {
      const r = await importFile(e.target.files, (t) => (st.textContent = t));
      toast(`Added ${r.added} ${r.added === 1 ? 'activity' : 'activities'}${r.duplicates ? ` (${r.duplicates} already here)` : ''}${r.failed ? `. ${r.failed} file${r.failed === 1 ? '' : 's'} couldn’t be read` : ''}.`, 6000);
    } catch (err) { st.textContent = `✗ ${err.message}`; }
    e.target.value = '';
  });
  el.querySelector('#delete').addEventListener('click', async () => {
    if (!confirm(`Delete all your activities and plans${google ? ', including the file in your Google Drive' : ''}? This can't be undone.`)) return;
    try { await deleteAllData(); } catch (err) { toast(err.message, 6000); }
  });
}

function displayHtml() {
  return `
      <section class="card">
        <div class="card-head"><div><h2>Display</h2></div></div>
        ${nerdSwitchHtml('Show every chart, table and extra number on the dashboard and in Year in review.')}
        <div class="seg theme-seg" role="group" aria-label="Colour theme">
          ${Object.entries(THEMES).map(([k, label]) => `<button data-theme-pick="${k}" aria-pressed="${k === getTheme()}">${label}</button>`).join('')}
        </div>
      </section>`;
}

function bindDisplay(el) {
  bindNerdSwitch(el);
  el.querySelectorAll('[data-theme-pick]').forEach((b) => b.addEventListener('click', () => {
    setTheme(b.dataset.themePick);
    el.querySelectorAll('[data-theme-pick]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
}

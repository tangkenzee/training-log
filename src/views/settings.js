import { store, toast, setImported, isLocal, leaveLocalMode, downloadBackup, importFile, enableEncryption, lockDevice } from '../store.js';
import { localDate } from '../lib/dates.js';
import { mergeActivities } from '../lib/merge.js';
import { generateFeedback } from '../lib/feedback.js';
import { getSettings, saveSettings, testAccess, triggerSync, latestRun, isConfigured } from '../lib/github.js';
import { fmtDate, escapeHtml } from '../lib/format.js';

export function render(el) {
  if (isLocal()) return renderLocal(el);
  const s = getSettings();
  const m = store.meta;
  el.innerHTML = `
    <div class="page-head"><div><h1>Settings</h1><div class="muted small">Stored only in this browser.</div></div></div>
    <div class="grid cols-2">
      <section class="card">
        <div class="card-head"><div><h2>GitHub connection</h2><p class="muted small">Lets this page publish plan changes and start a sync. Use a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a> limited to this one repository, with <b>Contents: read & write</b> and <b>Actions: read & write</b>.</p></div></div>
        <form id="gh" class="stack" style="gap:12px">
          <div class="form-grid">
            <label class="field">Owner<input name="owner" value="${escapeHtml(s.owner)}" placeholder="your-github-username" required /></label>
            <label class="field">Repository<input name="repo" value="${escapeHtml(s.repo)}" placeholder="training-log" required /></label>
            <label class="field">Branch<input name="branch" value="${escapeHtml(s.branch)}" required /></label>
          </div>
          <label class="field">Token<input name="token" type="password" value="${escapeHtml(s.token)}" placeholder="github_pat_…" autocomplete="off" /></label>
          <div class="row"><button class="btn primary">Save & test</button><button class="btn" type="button" id="forget">Forget token</button><span id="gh-status" class="small muted"></span></div>
        </form>
      </section>

      <section class="card">
        <div class="card-head"><div><h2>Data sync</h2><p class="muted small">A GitHub Action syncs new activities every 2 hours, generates feedback and redeploys the site.</p></div></div>
        <table>
          <tr><td class="muted">Source</td><td>${escapeHtml({ strava: 'Strava', intervals: 'intervals.icu', demo: 'Demo data (not connected yet)' }[m.source] || '–')}</td></tr>
          <tr><td class="muted">Last sync</td><td>${m.last_sync ? new Date(m.last_sync).toLocaleString() : '–'}</td></tr>
          <tr><td class="muted">Activities</td><td>${store.activities.length}${store.activities.length ? ` (${fmtDate(store.activities[0].start_date_local)} → ${fmtDate(store.activities.at(-1).start_date_local)})` : ''}</td></tr>
          ${m.skipped_strava_stubs ? `<tr><td class="muted">Skipped</td><td>${m.skipped_strava_stubs} Strava-imported activities that intervals.icu can't share</td></tr>` : ''}
          ${m.partial ? `<tr><td class="muted">Note</td><td>Last sync hit an API rate limit. The rest will arrive on the next run.</td></tr>` : ''}
          <tr><td class="muted">Latest workflow run</td><td id="run">${isConfigured() ? 'Checking…' : 'Connect GitHub to see it'}</td></tr>
        </table>
        <div class="row" style="margin-top:14px">
          <button class="btn primary" id="sync" ${isConfigured() ? '' : 'disabled'}>Sync now</button>
          <button class="btn" id="full" ${isConfigured() ? '' : 'disabled'}>Full re-sync</button>
          <button class="btn" id="regen" ${isConfigured() ? '' : 'disabled'} title="Recompute feedback for every activity, e.g. after changing plans">Regenerate feedback</button>
        </div>
      </section>
      ${privacyCard()}
      <section class="card" style="grid-column: 1 / -1">
        <div class="card-head"><div><h2>Import Strava export</h2>
          <p class="muted small">Free alternative to the Strava API. On strava.com go to <b>Settings → My Account → Download or Delete Your Account → Request your archive</b>. Strava emails you a zip (usually within a few hours). Choose it below. It's read <b>entirely in this browser</b>: only the activity summaries and simplified routes get saved to your repo, never the archive itself. Re-import a newer archive any time; activities you already have are kept.</p></div></div>
        <div class="row">
          <label class="btn primary" style="cursor:pointer">Choose export_….zip<input type="file" id="archive" accept=".zip,application/zip" hidden /></label>
          <span id="imp-status" class="small muted"></span>
        </div>
      </section>
    </div>`;

  const status = el.querySelector('#gh-status');
  el.querySelector('#gh').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    saveSettings({ owner: f.owner.trim(), repo: f.repo.trim(), branch: f.branch.trim() || 'main', token: f.token.trim() });
    status.textContent = 'Testing…';
    try {
      const r = await testAccess();
      status.textContent = `✓ Connected to ${r.full_name}${r.permissions?.push ? '' : ' (but no write permission!)'}`;
      setTimeout(() => location.reload(), 900);
    } catch (err) {
      status.textContent = `✗ ${err.message}`;
    }
  });
  el.querySelector('#forget').addEventListener('click', () => { saveSettings({ ...getSettings(), token: '' }); location.reload(); });

  const dispatch = async (btn, inputs, msg) => {
    btn.disabled = true;
    try { await triggerSync(inputs); toast(msg); setTimeout(showRun, 4000); } catch (err) { toast(err.message, 6000); }
    btn.disabled = false;
  };
  el.querySelector('#sync').addEventListener('click', (e) => dispatch(e.target, {}, 'Sync started. Refresh in 1–2 minutes.'));
  el.querySelector('#full').addEventListener('click', (e) => confirm('Re-download your full history?') && dispatch(e.target, { full_sync: 'true' }, 'Full sync started.'));
  el.querySelector('#regen').addEventListener('click', (e) => {
    if (!store.encrypted) return dispatch(e.target, { regenerate_feedback: 'true' }, 'Regenerating feedback…');
    // Encrypted data can't be read by the GitHub Action (unless it has the passphrase), so do it here.
    for (const a of store.activities) a.feedback = generateFeedback(a, store.activities, JSON.parse(store.publishedPlans));
    setImported(store.activities, store.meta);
    toast('Feedback regenerated. Click Save in the banner to publish it.', 6000);
  });
  bindPrivacy(el);

  el.querySelector('#archive').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const st = el.querySelector('#imp-status');
    const say = (t) => { st.textContent = t; };
    try {
      say('Loading parser…');
      const { parseArchive } = await import('../lib/archive.js');
      const res = await parseArchive(file, say);
      if (!res.activities.length) throw new Error('No activities found in this archive.');
      say('Generating feedback…');
      await new Promise((r) => setTimeout(r, 30));
      const base = store.meta.demo ? [] : store.activities;
      const merged = mergeActivities(base, res.activities, { markNew: base.length > 0 });
      for (const a of merged.all) if (!a.feedback) a.feedback = generateFeedback(a, merged.all, store.plans);
      setImported(merged.all, {
        ...(store.meta.demo ? {} : store.meta),
        source: 'strava-archive', demo: false, last_sync: new Date().toISOString(), count: merged.all.length,
        new_ids: merged.newIds.slice(-20), partial: false, athlete: store.meta.demo ? null : store.meta.athlete,
      });
      toast(`Imported ${merged.newIds.length} new activities (${res.withGps} with GPS). Review the site, then click Save in the banner.`, 7000);
      say(`✓ ${res.activities.length} activities read, ${merged.newIds.length} new, ${merged.duplicates} duplicates skipped${res.failed ? `, ${res.failed} files unreadable (kept without a route)` : ''}.`);
    } catch (err) {
      say(`✗ ${err.message}`);
    }
    e.target.value = '';
  });

  async function showRun() {
    if (!isConfigured()) return;
    const cell = el.querySelector('#run');
    if (!cell) return;
    try {
      const r = await latestRun();
      cell.innerHTML = r ? `<a href="${r.html_url}" target="_blank" rel="noopener">${escapeHtml(r.status === 'completed' ? r.conclusion : r.status)}</a> · ${new Date(r.created_at).toLocaleString()}` : 'None yet';
    } catch (err) { cell.textContent = err.message; }
  }
  showRun();
}

// ---- privacy: encrypt the owner's data ----------------------------------------
function privacyCard() {
  if (store.encrypted) {
    return `<section class="card">
      <div class="card-head"><div><h2>Privacy: encrypted 🔒</h2><p class="muted small">Your activities, routes and plans are stored encrypted. Visitors and friends only see the “use your own Strava data” page. This device is unlocked and remembers your passphrase.</p></div></div>
      <div class="row"><button class="btn" id="lock-device">Lock this device</button></div>
      <p class="muted small">Lock a shared or borrowed computer when you're done. You'll need the passphrase to unlock it again.</p>
    </section>`;
  }
  return `<section class="card" style="grid-column: 1 / -1">
    <div class="card-head"><div><h2>Privacy: your data is public</h2><p class="muted small">Anyone with the link can see your training and full GPS routes, and anyone can download the data files from the repo. Set a passphrase to encrypt them. Afterwards, visitors and friends only see the “use your own Strava data” page, and you unlock your own view once per device.</p></div></div>
    <form id="enc" class="stack" style="gap:12px;max-width:520px">
      <label class="field">New passphrase<input type="password" name="p1" autocomplete="new-password" minlength="10" required /></label>
      <div class="pass-meter" aria-hidden="true"><div></div></div>
      <label class="field">Type it again<input type="password" name="p2" autocomplete="new-password" required /></label>
      <p class="muted small">Use at least 10 characters. A few random words works well. <b>Save it in your password manager: if you forget it, the data can't be recovered</b> (you'd re-import your Strava export instead).</p>
      <div class="row"><button class="btn primary" ${isConfigured() ? '' : 'disabled'}>Encrypt my data</button><span id="enc-status" class="small muted" role="status">${isConfigured() ? '' : 'Connect GitHub above first.'}</span></div>
    </form>
  </section>`;
}

function bindPrivacy(el) {
  el.querySelector('#lock-device')?.addEventListener('click', () => {
    if (!confirm('Lock this device? You will need your passphrase to see your training here again.')) return;
    lockDevice();
    location.hash = '#/';
    location.reload();
  });
  const form = el.querySelector('#enc');
  if (!form) return;
  const meter = form.querySelector('.pass-meter > div');
  form.p1.addEventListener('input', () => {
    const v = form.p1.value, kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^\w]/, /\s/].filter((r) => r.test(v)).length;
    const score = Math.min(1, v.length / 20 + kinds * 0.08);
    meter.style.width = `${Math.round(score * 100)}%`;
    meter.style.background = score > 0.75 ? 'var(--good)' : score > 0.45 ? 'var(--warning)' : 'var(--critical)';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const st = el.querySelector('#enc-status');
    if (form.p1.value !== form.p2.value) { st.textContent = '✗ The two passphrases don’t match.'; return; }
    if (store.pendingImport || store.dirty) { st.textContent = '✗ Save or discard your unsaved changes (banner at the top) first.'; return; }
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      await enableEncryption(form.p1.value, (t) => (st.textContent = t));
      st.textContent = '✓ Encrypted. The site redeploys in about 2 minutes.';
      toast('Your data is now encrypted. The public files are being replaced.', 6000);
      setTimeout(() => location.reload(), 2500);
    } catch (err) {
      st.textContent = `✗ ${err.message}`;
      btn.disabled = false;
    }
  });
}

/** Settings for someone using the site with their own data (stored in this browser). */
function renderLocal(el) {
  const n = store.activities.length;
  el.innerHTML = `
    <div class="page-head"><div><h1>Settings</h1><div class="muted small">You're using this site with your own data, stored only in this browser.</div></div></div>
    <div class="grid cols-2">
      <section class="card">
        <div class="card-head"><div><h2>Your data on this device</h2></div></div>
        <table>
          <tr><td class="muted">Activities</td><td>${n}${n ? ` (${fmtDate(localDate(store.activities[0]))} → ${fmtDate(localDate(store.activities.at(-1)))})` : ''}</td></tr>
          <tr><td class="muted">Training plans</td><td>${store.plans.length}</td></tr>
          <tr><td class="muted">Last updated</td><td>${store.meta.last_sync ? new Date(store.meta.last_sync).toLocaleString() : '–'}</td></tr>
        </table>
        <div class="row" style="margin-top:14px">
          <a class="btn primary" href="#/start">Add a newer Strava export</a>
          <label class="btn" style="cursor:pointer">Restore a backup<input type="file" id="restore" accept=".json,application/json" hidden /></label>
        </div>
        <p class="muted small" id="restore-status"></p>
      </section>
      <section class="card">
        <div class="card-head"><div><h2>Backup & other devices</h2><p class="muted small">Your data lives only in this browser. Clearing browser data deletes it. Download a backup to keep it safe, or to move it to another device (open this site there and choose <b>Restore a backup</b>).</p></div></div>
        <div class="row"><button class="btn" id="backup" ${n ? '' : 'disabled'}>Download backup</button></div>
      </section>
      <section class="card">
        <div class="card-head"><div><h2>Leave “your own data” mode</h2><p class="muted small">Stop using your data in this browser. You can keep it here for later, or delete it.</p></div></div>
        <div class="row">
          <button class="btn" id="leave">Leave, keep my data</button>
          <button class="btn danger" id="delete">Delete my data from this device</button>
        </div>
      </section>
    </div>`;

  el.querySelector('#backup').addEventListener('click', downloadBackup);
  el.querySelector('#restore').addEventListener('change', async (e) => {
    const st = el.querySelector('#restore-status');
    try {
      const r = await importFile(e.target.files[0], (t) => (st.textContent = t));
      st.textContent = `✓ Restored. ${r.added} activities added.`;
      setTimeout(() => location.reload(), 800);
    } catch (err) { st.textContent = `✗ ${err.message}`; }
  });
  const leave = async (deleteData) => {
    await leaveLocalMode({ deleteData });
    location.hash = '#/';
    location.reload();
  };
  el.querySelector('#leave').addEventListener('click', () => leave(false));
  el.querySelector('#delete').addEventListener('click', () => confirm('Delete all your activities and plans from this browser? This cannot be undone unless you have a backup.') && leave(true));
}

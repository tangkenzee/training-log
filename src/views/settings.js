import { store, toast } from '../store.js';
import { getSettings, saveSettings, testAccess, triggerSync, latestRun, isConfigured } from '../lib/github.js';
import { fmtDate, escapeHtml } from '../lib/format.js';

export function render(el) {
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
  el.querySelector('#regen').addEventListener('click', (e) => dispatch(e.target, { regenerate_feedback: 'true' }, 'Regenerating feedback…'));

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

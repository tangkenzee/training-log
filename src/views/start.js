// Onboarding for someone using the site with their own Strava data (no GitHub, no setup).
// Data is processed and stored only in their browser.
import { store, isLocal, enterLocalMode, leaveLocalMode, importFile, toast } from '../store.js';
import { fmtDate } from '../lib/format.js';
import { localDate } from '../lib/dates.js';

const STRAVA_EXPORT_URL = 'https://www.strava.com/athlete/delete_your_account';

export function render(el) {
  const local = isLocal();
  const have = local && store.activities.length;

  el.innerHTML = `
    <div class="start">
      <h1>See your own Strava training</h1>
      <p class="lead muted">A heatmap of everywhere you've been, charts of your training, training plans, and feedback on every activity. Free, with no sign-up.</p>

      <div class="privacy"><span aria-hidden="true">🔒</span><div><b>Your data stays on this device.</b> Your Strava file is opened and analysed inside this browser. Nothing is uploaded, and the site owner can't see it.</div></div>

      ${have ? `<div class="card have"><div><b>You have ${store.activities.length} activities on this device</b><div class="muted small">${fmtDate(localDate(store.activities[0]))} → ${fmtDate(localDate(store.activities.at(-1)))}. To add newer ones, get a fresh file from Strava (steps 1–2) and drop it below.</div></div><a class="btn primary" href="#/">Open my dashboard</a></div>` : ''}

      <ol class="steps">
        <li class="card">
          <div class="num">1</div>
          <div>
            <h2>Ask Strava for your data</h2>
            <p>Open Strava's account page <b>in a web browser</b> (the Strava phone app can't do this), sign in, and under <b>“Download Request”</b> click <b>“Request Your Archive”</b>.</p>
            <a class="btn" href="${STRAVA_EXPORT_URL}" target="_blank" rel="noopener">Open Strava's account page ↗</a>
            <p class="muted small">The page is called “Download or Delete Your Account”. Requesting your archive <b>doesn't delete anything</b>. If the button doesn't take you there: strava.com → Settings → My Account → Download or Delete Your Account → Get Started.</p>
          </div>
        </li>
        <li class="card">
          <div class="num">2</div>
          <div>
            <h2>Download the file Strava emails you</h2>
            <p>Strava emails you a download link, usually within a few hours. Download the file. It's named something like <code>export_12345678.zip</code>. <b>Don't open or unzip it.</b></p>
          </div>
        </li>
        <li class="card">
          <div class="num">3</div>
          <div style="flex:1">
            <h2>Drop the file here</h2>
            <label class="drop" id="drop">
              <input type="file" id="file" accept=".zip,.json,application/zip,application/json" hidden />
              <span class="big">Drop your <code>export_….zip</code> here</span>
              <span class="muted small">or click to choose it · a backup .json from this site also works</span>
            </label>
            <div id="progress" class="small muted" role="status"></div>
          </div>
        </li>
      </ol>

      ${local ? '' : store.locked
        ? `<p class="muted small rv-owner">Is this your site? <a href="#/unlock">Unlock your training</a></p>`
        : `<p class="muted small">This site currently shows the owner's training. Adding your file switches <b>this browser</b> to your own data. You can switch back or delete your data at any time in Settings.</p>`}
    </div>`;

  const drop = el.querySelector('#drop');
  const progress = el.querySelector('#progress');
  const say = (t) => { progress.textContent = t; };

  async function handle(file) {
    if (!file) return;
    drop.classList.add('busy');
    const wasLocal = isLocal();
    try {
      if (!wasLocal) await enterLocalMode();
      const r = await importFile(file, say);
      say(`✓ Added ${r.added} activities${r.duplicates ? ` (${r.duplicates} already here)` : ''}.`);
      toast(r.added ? `Added ${r.added} activities.` : 'Everything in that file was already here.');
      location.hash = '#/';
    } catch (e) {
      say(`✗ ${e.message}`);
      // Don't leave someone stranded in an empty "own data" mode after a failed first import.
      if (!wasLocal && !store.activities.length) await leaveLocalMode();
    } finally {
      drop.classList.remove('busy');
    }
  }

  el.querySelector('#file').addEventListener('change', (e) => handle(e.target.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); });
}

// Welcome page: choose how to keep your data (Google Drive or this device), then add a Strava export.
// The export is always processed in the browser; nothing is uploaded to this site.
import { store, hasData, importFile, toast, signIn, useWithoutAccount, startDemo } from '../store.js';
import { googleConfigured } from '../lib/drive.js';
import { escapeHtml } from '../lib/format.js';
import { fmtDate } from '../lib/format.js';
import { localDate } from '../lib/dates.js';
import { routeArt } from '../lib/review.js';
import { startOf, metres } from '../lib/places.js';
import '@fontsource-variable/archivo/wdth.css';

const STRAVA_EXPORT_URL = 'https://www.strava.com/athlete/delete_your_account';

const GOOGLE_ICON = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';

export function render(el) {
  // First visit: explain what this is, with one clear button. Afterwards: the setup steps.
  if (store.mode === 'none' && !hasData()) return renderLanding(el);
  return renderSetup(el);
}

// ---- landing ------------------------------------------------------------------------
function renderLanding(el) {
  el.innerHTML = `
    <div class="lp">
      <section class="lp-hero">
        <div class="lp-map" aria-hidden="true"></div>
        <div class="lp-copy">
          <h1 class="lp-title">Every run you’ve ever done, on one map.</h1>
          <p class="lp-sub">Training Log turns your Strava history into a heatmap of your routes, charts of your training, race countdowns and a year in review. It’s free, and only you can see it.</p>
          <div class="lp-cta">
            <button class="lp-google" data-act="google" ${googleConfigured() ? '' : 'disabled'}>${GOOGLE_ICON}<span>Continue with Google</span></button>
            <button class="lp-demo" data-act="demo">Try it with sample data</button>
          </div>
          <p class="lp-alt">Rather not sign in? <button class="link" data-act="device">Use it without an account</button></p>
          <p id="g-status" class="lp-status" role="status"></p>
        </div>
      </section>

      <section class="lp-how" aria-labelledby="lp-how-h">
        <h2 id="lp-how-h">How it works</h2>
        <ol>
          <li><span class="lp-n">1</span><div><b>Ask Strava for your data.</b><p>It's a button on Strava's website. They email you a file, usually within a few hours.</p></div></li>
          <li><span class="lp-n">2</span><div><b>Drop the file in.</b><p>It's read right here on your device. Nothing is uploaded to us.</p></div></li>
          <li><span class="lp-n">3</span><div><b>Explore.</b><p>Your routes, your trends, feedback on every run and your year in review.</p></div></li>
        </ol>
        <p class="lp-guide">Stuck? <a href="#/help">See the step-by-step guide</a>, including how to do it on a phone.</p>
      </section>

      <p class="lp-privacy">Your data stays yours. Signing in saves it to a file in <b>your own Google Drive</b>, and the site can’t see anything else there. <a href="privacy.html">Privacy policy</a></p>
    </div>`;

  drawHeroMap(el.querySelector('.lp-map'));
  bindChoices(el);
}

/** Sample routes from the demo data, drawn once like lines on a night map. */
async function drawHeroMap(box) {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}demo/activities.json`);
    const { activities = [] } = await res.json();
    // Keep the routes around the usual starting area, so one trip away doesn't shrink the rest to a dot.
    const runs = activities.filter((a) => a.polyline && startOf(a));
    const mid = (k) => runs.map((a) => startOf(a)[k]).sort((x, y) => x - y)[runs.length >> 1];
    const home = [mid(0), mid(1)];
    const near = runs.filter((a) => metres(startOf(a), home) < 8000).slice(-160);
    const art = routeArt(near, 900, 0);
    if (!box.isConnected || !art.paths.length) return;
    const n = art.paths.length;
    box.innerHTML = `<svg viewBox="0 0 ${art.width} ${art.height}" preserveAspectRatio="xMidYMid slice">${art.paths
      .map((d, i) => `<path d="${d}" pathLength="1" style="--d:${((i / n) * 1.6).toFixed(2)}s"/>`).join('')}</svg>`;
    requestAnimationFrame(() => box.classList.add('on'));
  } catch { /* the panel still works without the drawing */ }
}

function bindChoices(el) {
  const gStatus = el.querySelector('#g-status');
  el.querySelectorAll('[data-act=google]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    gStatus.textContent = 'Signing in…';
    try {
      await signIn();
      gStatus.textContent = '';
      location.hash = hasData() ? '#/' : '#/start';
      render(el);
    } catch (e) {
      gStatus.textContent = `✗ ${e.message}`;
      b.disabled = false;
    }
  }));
  el.querySelector('[data-act=device]')?.addEventListener('click', () => { useWithoutAccount(); render(el); });
  el.querySelector('[data-act=demo]')?.addEventListener('click', startDemo);
}

// ---- setup: get the Strava file in ----------------------------------------------------
function renderSetup(el) {
  const have = hasData();
  const mode = store.mode;
  const chosen = mode === 'google' || mode === 'device';

  el.innerHTML = `
    <div class="start">
      <h1>${have ? 'Add newer activities' : 'Add your Strava data'}</h1>
      <p class="lead muted">${have ? 'Get a fresh file from Strava and drop it in. Activities you already have are kept.' : 'Three steps, and the first one is waiting for Strava’s email. You can close this page while you wait: come back and pick up at step 3.'}</p>

      ${have ? `<div class="card have"><div><b>You have ${store.activities.length} activities${mode === 'google' ? '' : ' on this device'}</b><div class="muted small">${fmtDate(localDate(store.activities[0]))} → ${fmtDate(localDate(store.activities.at(-1)))}. To add newer ones, get a fresh file from Strava (steps 1–2) and drop it below.</div></div><a class="btn primary" href="#/">Open my dashboard</a></div>` : ''}

      ${mode === 'google'
        ? `<div class="privacy"><span aria-hidden="true">☁️</span><div><b>Signed in as ${escapeHtml(store.account?.email || '')}.</b> Your data is saved to a file in your own Google Drive, so it's there on any device you sign in on. This site can only see that one file, and the site owner can't see it at all.</div></div>`
        : mode === 'device'
          ? `<div class="privacy"><span aria-hidden="true">🔒</span><div><b>Your data stays on this device.</b> Nothing is uploaded. Want it on your other devices too? <button class="link" data-act="google" ${googleConfigured() ? '' : 'disabled'}>Sign in with Google</button> to keep a copy in your own Google Drive.</div></div>`
          : `<section class="choose">
              <h2>Where should your data live?</h2>
              <div class="choose-grid">
                <div class="card choice">
                  <b>Sign in with Google</b>
                  <p class="muted small">Saved to a file in <b>your own Google Drive</b>, so it's on all your devices and survives clearing your browser. The site can only see that one file, never the rest of your Drive.</p>
                  <button class="btn google" data-act="google" ${googleConfigured() ? '' : 'disabled'}>${GOOGLE_ICON} Sign in with Google</button>
                  ${googleConfigured() ? '' : '<p class="muted small">Coming soon.</p>'}
                </div>
                <div class="card choice">
                  <b>Use without an account</b>
                  <p class="muted small">Stays <b>only in this browser</b> on this device. You can download a backup any time, and sign in later to keep it in Google Drive.</p>
                  <button class="btn" data-act="device">Continue without an account</button>
                </div>
              </div>
              <p class="muted small">Either way, your Strava file is read inside your browser and never uploaded to this site. Just looking? <button class="link" data-act="demo">See a demo with made-up data</button>. <a href="privacy.html">Privacy policy</a></p>
            </section>`}
      <p id="g-status" class="small" role="status"></p>

      <ol class="steps"${chosen || have ? '' : ' hidden'}>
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
              <input type="file" id="file" multiple accept=".zip,.json,.fit,.gpx,.tcx,.gz,application/zip,application/json" hidden />
              <span class="big">Drop your <code>export_….zip</code> here</span>
              <span class="muted small">or click to choose it · a backup .json from this site, or .fit, .gpx and .tcx files from your watch, also work</span>
            </label>
            <div id="progress" class="small muted" role="status"></div>
          </div>
        </li>
      </ol>

    </div>`;

  const drop = el.querySelector('#drop');
  const progress = el.querySelector('#progress');
  const say = (t) => { progress.textContent = t; };

  async function handle(files) {
    if (!files?.length) return;
    drop.classList.add('busy');
    try {
      const r = await importFile(files, say);
      say(`✓ Added ${r.added} activities${r.duplicates ? ` (${r.duplicates} already here)` : ''}.`);
      toast(r.added ? `Added ${r.added} activities.` : 'Everything in that file was already here.');
      location.hash = '#/';
    } catch (e) {
      say(`✗ ${e.message}`);
    } finally {
      drop.classList.remove('busy');
    }
  }

  bindChoices(el);

  el.querySelector('#file').addEventListener('change', (e) => handle(e.target.files));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files); });
}

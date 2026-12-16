// Drives the built site (dist/) in a real browser, the way a user would, and saves proof.
//
//   npm run verify                      build, then run every journey
//   node scripts/verify/verify.mjs      run every journey against the current dist/
//   node scripts/verify/verify.mjs import goal     run only these journeys
//   node scripts/verify/verify.mjs --list          list journeys
//   node scripts/verify/verify.mjs --doctor        is dist/ current and can a browser start?
//
// Evidence (screenshots, report.json) goes to verify-artifacts/<run>/, which is git-ignored and
// survives the run. Google sign-in, Drive and map tiles are faked, so no account or network is
// needed and nothing real is touched. Exit code is non-zero if any journey fails.
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, writeFileSync, statSync, readdirSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { makeArchive, fit } from '../../test/fixtures.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = join(ROOT, 'dist');
const BASE = '/training-log/'; // same path as GitHub Pages, so relative URLs and the service worker scope are real
const RUN = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = join(ROOT, 'verify-artifacts', RUN);
const PHONE = devices['iPhone 13'];
const DESKTOP = { viewport: { width: 1280, height: 900 } };

// ---- static server for dist/ under /training-log/ ----------------------------------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
function serve() {
  return new Promise((resolve) => {
    const srv = createServer((req, res) => {
      const path = decodeURIComponent(req.url.split('?')[0]);
      if (!path.startsWith(BASE)) { res.writeHead(404); return res.end(); }
      let file = join(DIST, path.slice(BASE.length));
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!existsSync(file)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      createReadStream(file).pipe(res);
    }).listen(0, '127.0.0.1', () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}${BASE}` }));
  });
}

// ---- fakes: Google sign-in + Drive (one shared "Drive" per run), map tiles ------------
const drive = { file: null, mod: 0 };
async function context(browser, opts = DESKTOP, { sw = false } = {}) {
  const ctx = await browser.newContext({ ...opts, serviceWorkers: sw ? 'allow' : 'block' });
  await ctx.addInitScript(() => {
    window.google = { accounts: { oauth2: {
      initTokenClient: (cfg) => ({ requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: 'fake', expires_in: 3600, scope: cfg.scope }), 20) }),
      hasGrantedAllScopes: () => true, revoke: (t, cb) => cb?.() } } };
  });
  await ctx.route('https://accounts.google.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await ctx.route('https://www.googleapis.com/**', (r) => {
    const q = r.request(), u = new URL(q.url()), m = q.method();
    const meta = () => ({ id: 'f1', modifiedTime: new Date(Date.UTC(2026, 0, 1, 0, 0, drive.mod)).toISOString() });
    if (u.pathname === '/oauth2/v3/userinfo') return r.fulfill({ json: { email: 'runner@example.com', name: 'Test Runner', picture: '' } });
    if (u.pathname === '/drive/v3/files' && m === 'GET') return r.fulfill({ json: { files: drive.file ? [meta()] : [] } });
    if (u.pathname === '/drive/v3/files/f1' && m === 'GET') return drive.file ? r.fulfill({ json: u.searchParams.get('alt') === 'media' ? drive.file : { ...meta(), trashed: false } }) : r.fulfill({ status: 404, json: {} });
    if (u.pathname === '/upload/drive/v3/files' && m === 'POST') { drive.file = JSON.parse(q.postData().split('\r\n\r\n')[2].split('\r\n--')[0]); drive.mod++; return r.fulfill({ json: meta() }); }
    if (u.pathname === '/upload/drive/v3/files/f1' && m === 'PATCH') { drive.file = JSON.parse(q.postData()); drive.mod++; return r.fulfill({ json: meta() }); }
    if (u.pathname === '/drive/v3/files/f1' && m === 'DELETE') { drive.file = null; return r.fulfill({ status: 204 }); }
    return r.fulfill({ status: 500, json: { error: { message: `not faked: ${m} ${u.pathname}` } } });
  });
  const tile = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await ctx.route(/arcgisonline|tile\.openstreetmap|openfreemap|googleusercontent/, (r) => r.fulfill({ contentType: 'image/png', body: tile }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (/Content Security Policy|Refused to/.test(m.text())) page.problems.push(`CSP: ${m.text().slice(0, 200)}`); });
  return page;
}

// ---- journeys ----------------------------------------------------------------------
const files = join(OUT, 'files');
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const text = async (page, sel) => { const el = await page.$(sel); if (!el) throw new Error(`${sel} is not on the page`); return (await el.textContent()).replace(/\s+/g, ' ').trim(); };

const journeys = {
  async landing({ b, url, shot }) {
    const p = await context(b, PHONE);
    await p.goto(url);
    await p.waitForSelector('.lp-hero');
    ok(await p.isVisible('.lp-google') && await p.isVisible('.lp-demo') && await p.isVisible('[data-act=device]'), 'landing is missing a way in (Google, demo or no account)');
    ok(await p.isHidden('#nav'), 'nav should be hidden before there is data');
    await shot(p, 'landing-phone', true);
    return p;
  },

  async demo({ b, url, shot }) {
    const p = await context(b);
    await p.goto(url); await p.click('.lp-demo'); await p.waitForSelector('.tiles');
    ok(/demo data/i.test(await text(p, '#banner')), 'demo banner missing');
    ok(/You ran/.test(await text(p, '.race-result')), 'race day result card missing in demo');
    ok(/week streak/.test(await text(p, '.streak')), 'weekly streak missing in demo');
    for (const sel of ['#races .race-num', '#predictions .predict', '.goal-bar', '.gear-card .gear']) ok(await p.$(sel), `dashboard is missing ${sel}`);
    await shot(p, 'dashboard', true);
    for (const r of ['activities', 'review', 'help', 'settings', 'about']) {
      await p.goto(`${url}#/${r}`); await p.waitForSelector('#app h1');
      await shot(p, r);
    }
    return p;
  },

  async import({ b, url, shot }) {
    const p = await context(b, PHONE);
    await p.goto(url); await p.click('[data-act=device]');
    await p.setInputFiles('#file', join(files, 'export_123.zip'));
    await p.waitForSelector('.tiles', { timeout: 20000 });
    ok(/4 activities/.test(await text(p, '.page-head')), `expected 4 activities, got: ${await text(p, '.page-head')}`);
    ok(await p.$('.stale'), 'old data should show the "add a fresh Strava file" nudge');
    ok(/Pegasus 40, blue/.test(await text(p, '.gear-card')), 'shoe from the export missing');
    await shot(p, 'imported-phone', true);
    await p.reload(); await p.waitForSelector('.tiles');
    ok(/4 activities/.test(await text(p, '.page-head')), 'activities did not survive a reload');
    await p.goto(`${url}#/settings`); await p.waitForSelector('#tracks', { state: 'attached' });
    await p.setInputFiles('#tracks', [join(files, 'watch-run.fit'), join(files, 'junk.fit')]);
    await p.waitForSelector('.toast');
    ok(/Added 1 activity\. 1 file couldn’t be read/.test(await text(p, '.toast')), `watch file import said: ${await text(p, '.toast')}`);
    await shot(p, 'watch-files');
    return p;
  },

  async theme({ b, url, shot }) {
    const p = await context(b);
    await p.goto(url); await p.click('.lp-demo'); await p.waitForSelector('.tiles');
    const bg = () => p.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    await p.goto(url + '#/settings'); await p.click('[data-theme-pick=light]');
    const light = await bg();
    await p.click('[data-theme-pick=dark]');
    const dark = await bg();
    ok(light !== dark, 'picking light or dark does not change the page colours');
    await p.reload(); await p.waitForSelector('[data-theme-pick=dark][aria-pressed=true]');
    ok(await bg() === dark, 'theme choice is forgotten after reload');
    await p.goto(url + '#/'); await p.waitForSelector('.tiles');
    await shot(p, 'dashboard-dark');
    return p;
  },
  async goal({ b, url, shot }) {
    const p = await context(b);
    await p.goto(url); await p.click('.lp-demo'); await p.waitForSelector('.tiles');
    await p.click('[data-group=Ride]'); await p.waitForSelector('.goal-set');
    await p.click('.goal-set'); await p.fill('dialog input[name=km]', '500');
    ok(/about 9\.6 km a week/.test(await text(p, 'dialog [data-hint]')), 'goal hint wrong');
    await p.click('dialog button[value=save]'); await p.waitForSelector('.goal-bar');
    ok(/of 500 km/.test(await text(p, '.goal-text')), 'goal not shown after saving');
    await shot(p, 'goal');
    return p;
  },

  async heatmap({ b, url, shot }) {
    const p = await context(b);
    await p.goto(url); await p.click('.lp-demo'); await p.waitForSelector('.tiles');
    await p.click('#nav a[data-route=map]'); await p.waitForSelector('.leaflet-container');
    await p.waitForFunction(() => /\d+ activities/.test(document.querySelector('#m-count')?.textContent || ''));
    ok((await p.$eval('#m-base', (s) => s.value)) === 'satellite', 'satellite should be the default basemap');
    await shot(p, 'heatmap');
    return p;
  },

  async route({ b, url, shot }) {
    const p = await context(b, PHONE);
    await p.goto(url); await p.click('.lp-demo'); await p.waitForSelector('.tiles');
    await p.goto(url + '#/activities'); await p.waitForSelector('[data-map]');
    await p.click('[data-map]');
    await p.waitForSelector('.route-dlg .leaflet-interactive');
    ok(await p.$$eval('.route-dlg .leaflet-interactive', (e) => e.length) >= 3, 'route map should draw the line and start and finish dots');
    await shot(p, 'route');
    await p.click('.route-dlg [data-close]');
    await p.waitForSelector('.route-dlg', { state: 'detached' });
    return p;
  },

  async share({ b, url, shot }) {
    const p = await context(b, PHONE);
    await p.addInitScript(() => { navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = d.files.map((f) => [f.name, f.type, f.size]); }; });
    await p.goto(url); await p.click('.lp-demo'); await p.waitForSelector('.tiles');
    await p.goto(`${url}#/review`); await p.click('#poster-share'); await p.waitForFunction(() => window.__shared);
    const [[name, type, size]] = await p.evaluate(() => window.__shared);
    ok(/year-in-review-\d{4}\.png/.test(name) && type === 'image/png' && size > 100000, `shared ${name} ${type} ${size}`);
    await shot(p, 'share');
    return p;
  },

  async sync({ b, url, shot }) {
    drive.file = null;
    const a = await context(b);
    await a.goto(url); await a.click('.lp-google'); await a.waitForSelector('.steps:not([hidden])');
    await a.setInputFiles('#file', join(files, 'export_123.zip')); await a.waitForSelector('.tiles');
    await a.waitForFunction(() => /Saved to Drive/.test(document.querySelector('#sync-status').textContent), null, { timeout: 10000 });
    ok(drive.file?.activities?.length === 4, `Drive should hold 4 activities, has ${drive.file?.activities?.length}`);
    const second = await context(b, PHONE); // another device, same account
    await second.goto(url); await second.click('.lp-google'); await second.waitForSelector('.tiles', { timeout: 10000 });
    ok(/4 activities/.test(await text(second, '.page-head')), 'second device did not get the data from Drive');
    await shot(second, 'sync-second-device');
    await second.goto(`${url}#/settings`); second.on('dialog', (d) => d.accept()); await second.click('#signout'); await second.waitForSelector('.lp-hero');
    ok(await second.evaluate(() => new Promise((res) => { const r = indexedDB.open('training-log'); r.onsuccess = () => { const db = r.result; const names = [...db.objectStoreNames]; if (!names.length) return res(true); const g = db.transaction(names[0]).objectStore(names[0]).count(); g.onsuccess = () => res(g.result === 0); }; r.onerror = () => res(true); })), 'signing out should clear this device');
    second.problems.push(...a.problems);
    return second;
  },

  async offline({ b, url, shot }) {
    const p = await context(b, PHONE, { sw: true });
    await p.goto(url); await p.waitForSelector('.lp-hero');
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload();
    await p.click('.lp-demo'); await p.waitForSelector('.tiles');
    await p.goto(`${url}#/review`); await p.waitForSelector('#app h1');
    await p.goto(`${url}privacy.html`);
    await p.context().setOffline(true);
    await p.goto(`${url}#/`); await p.waitForSelector('.tiles', { timeout: 8000 });
    await shot(p, 'offline');
    p.problems = p.problems.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e));
    return p;
  },
};

// ---- runner ------------------------------------------------------------------------
const args = process.argv.slice(2);
if (args.includes('--list')) { console.log(Object.keys(journeys).join('\n')); process.exit(0); }
const names = args.filter((a) => !a.startsWith('--'));
const pick = names.length ? names : Object.keys(journeys);
const unknown = pick.filter((n) => !journeys[n]);
if (unknown.length) { console.error(`Unknown journey: ${unknown.join(', ')}. Try --list.`); process.exit(2); }
if (!existsSync(join(DIST, 'index.html'))) { console.error('No dist/ build. Run npm run build first (npm run verify does both).'); process.exit(2); }

// Doctor: is this build worth driving? A dist/ older than the source would "verify" old code.
const newest = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((m, e) => Math.max(m, e.isDirectory() ? newest(join(dir, e.name)) : statSync(join(dir, e.name)).mtimeMs), 0);
const built = statSync(join(DIST, 'index.html')).mtimeMs;
const stale = Math.max(newest(join(ROOT, 'src')), newest(join(ROOT, 'public')), statSync(join(ROOT, 'index.html')).mtimeMs) > built;
if (args.includes('--doctor')) {
  const b = await chromium.launch().catch((e) => { console.error(`✗ browser: ${e.message.split('\n')[0]}`); process.exit(1); });
  await b.close();
  console.log(`${stale ? '✗' : '✓'} dist/ ${stale ? 'is older than src/, public/ or index.html: run npm run build' : 'is up to date'}\n✓ browser launches`);
  process.exit(stale ? 1 : 0);
}
if (stale) { console.error('dist/ is older than the source, so this would check old code. Run npm run verify (it builds first).'); process.exit(2); }

mkdirSync(files, { recursive: true });
writeFileSync(join(files, 'export_123.zip'), makeArchive());
writeFileSync(join(files, 'watch-run.fit'), fit(Date.UTC(2026, 11, 10, 6, 30, 0)));
writeFileSync(join(files, 'junk.fit'), 'not a fit file');

const { srv, url } = await serve();
const b = await chromium.launch();
const report = [];
for (const name of pick) {
  const t0 = Date.now();
  const shot = (page, label, fullPage = false) => page.screenshot({ path: join(OUT, `${name}--${label}.png`), fullPage });
  let page, error = null;
  try {
    page = await journeys[name]({ b, url, shot });
    if (page?.problems?.length) error = page.problems.join('\n');
  } catch (e) { error = e.message.split('\n')[0]; }
  report.push({ journey: name, ok: !error, ms: Date.now() - t0, error });
  console.log(`${error ? '✗' : '✓'} ${name.padEnd(9)} ${String(Date.now() - t0).padStart(6)} ms${error ? `\n    ${error}` : ''}`);
}
await b.close(); srv.close();
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\nEvidence: ${OUT}`);
process.exit(report.every((r) => r.ok) ? 0 : 1);

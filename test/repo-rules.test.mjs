// Rules for this repo, written as checks so they hold without anyone remembering them.
// Each failure message says what to do. AGENTS.md lists these rules and what enforces each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { emptyData, mergeData } from '../src/lib/syncmerge.js';
import { cleanData } from '../src/lib/sanitize.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('every hand-edited list is sanitised, merged across devices and remembers deletions', () => {
  const lists = Object.keys(emptyData()).filter((k) => Array.isArray(emptyData()[k]) && k !== 'activities');
  const storeLists = JSON.parse(src('src/store.js').match(/const LISTS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  for (const k of lists) {
    assert.ok(storeLists.includes(k), `Add '${k}' to LISTS in src/store.js so deletions of ${k} sync.`);
    assert.deepEqual(cleanData({ [k]: [null, 'junk', 42] })[k], [], `cleanData must clean ${k}: add a clean function for it in src/lib/sanitize.js.`);
    assert.ok(Array.isArray(cleanData({ [`deleted_${k}`]: ['a'] })[`deleted_${k}`]), `cleanData must keep deleted_${k}.`);
    const merged = mergeData({ [k]: [{ id: 'r' }] }, { [k]: [{ id: 'l' }], [`deleted_${k}`]: [] });
    assert.equal(merged[k]?.length, 2, `mergeData must merge ${k} by id: add it in src/lib/syncmerge.js.`);
  }
});

test('text from people’s data is escaped before it goes into HTML', () => {
  // Fixed values from the code itself, not from anyone's data.
  const allowed = new Set(['src/views/heatmap.js:${b.name}']);
  const field = /\$\{([\w.?]+)\.(name|gear|notes|description|title|text|headline)\}/g;
  const bad = [];
  for (const f of readdirSync(new URL('../src/views/', import.meta.url))) {
    src(`src/views/${f}`).split('\n').forEach((line, i) => {
      if (!line.includes('<')) return; // only HTML templates (confirm() and chart labels are plain text)
      for (const m of line.matchAll(field)) if (!allowed.has(`src/views/${f}:${m[0]}`)) bad.push(`src/views/${f}:${i + 1} ${m[0]}`);
    });
  }
  assert.deepEqual(bad, [], 'Wrap these in escapeHtml(...) from src/lib/format.js.');
});

test('the Content Security Policy stays strict', () => {
  const csp = src('index.html').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(csp, 'index.html must keep its Content-Security-Policy meta tag.');
  const dir = Object.fromEntries(csp.split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  assert.ok(!dir['script-src'].includes("'unsafe-inline'") && !dir['script-src'].includes("'unsafe-eval'"), 'No inline or eval scripts: move code into a module.');
  assert.deepEqual(dir['object-src'], ["'none'"]);
  assert.ok(dir['default-src'].length === 1 && dir['default-src'][0] === "'self'", "default-src must stay 'self'. Add a new host to the one directive that needs it.");
});

test('no one’s real training data is committed', () => {
  const tracked = execFileSync('git', ['ls-files'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).split('\n');
  const exports = tracked.filter((f) => /\.(zip|fit|gpx|tcx)(\.gz)?$|(^|\/)activities\.csv$|training-log-backup/i.test(f));
  assert.deepEqual(exports, [], 'Strava exports, watch files and backups belong to people, not the repo. Generate test data in test/fixtures.mjs.');
  assert.equal(JSON.parse(src('public/demo/meta.json')).demo, true, 'public/demo must stay made-up demo data (npm run demo).');
});

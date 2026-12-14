#!/usr/bin/env node
// Pulls new activities from Strava or intervals.icu, generates rule-based feedback for
// each new one, and writes public/data/*.json for the static site.
//
// Env:  STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET / STRAVA_REFRESH_TOKEN   (Strava)
//       INTERVALS_API_KEY / INTERVALS_ATHLETE_ID                         (intervals.icu)
//       SYNC_SOURCE=strava|intervals  (only needed if both are configured)
//       FULL_SYNC=1                   (re-download everything)
//       REGENERATE_FEEDBACK=1         (recompute feedback for all activities)
//       DATA_PASSPHRASE               (needed once the data is encrypted: public/data/vault.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as strava from './sources/strava.mjs';
import * as intervals from './sources/intervals.mjs';
import { generateFeedback } from '../src/lib/feedback.js';
import { mergeActivities } from '../src/lib/merge.js';
import { VAULT_FILE, openWithPassphrase, seal } from '../src/lib/vault.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'public', 'data');
const env = process.env;
const log = (...a) => console.log(...a);

const readJson = (f, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')); } catch { return fallback; }
};
const writeJson = (f, v) => fs.writeFileSync(path.join(dataDir, f), JSON.stringify(v) + '\n');

function pickSource() {
  const want = (env.SYNC_SOURCE || '').toLowerCase();
  if (want === 'intervals' && intervals.isConfigured(env)) return ['intervals', intervals];
  if (want === 'strava' && strava.isConfigured(env)) return ['strava', strava];
  if (strava.isConfigured(env)) return ['strava', strava];
  if (intervals.isConfigured(env)) return ['intervals', intervals];
  return [null, null];
}

function summary(md) {
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, md + '\n');
}
function output(k, v) {
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `${k}=${v}\n`);
}

async function main() {
  fs.mkdirSync(dataDir, { recursive: true });
  const [name, source] = pickSource();
  if (!source) {
    log('No API source configured (STRAVA_* or INTERVALS_API_KEY secrets). Keeping existing data.');
    summary('### Sync skipped\nNo Strava API or intervals.icu credentials configured. Existing data (demo or imported archive) is kept.');
    output('new_count', 0);
    return;
  }

  // Encrypted data (vault.json) is read and written with DATA_PASSPHRASE; otherwise plain JSON files.
  const vault = readJson(VAULT_FILE, null);
  let meta, store, plans, vaultKey;
  if (vault) {
    if (!env.DATA_PASSPHRASE) {
      log('Data is encrypted but the DATA_PASSPHRASE secret is not set. Keeping existing data.');
      summary('### Sync skipped\nYour data is encrypted. Add the repo secret `DATA_PASSPHRASE` (the passphrase you set on the site) so the sync can read and update it.');
      output('new_count', 0);
      return;
    }
    const opened = await openWithPassphrase(vault, env.DATA_PASSPHRASE);
    vaultKey = opened.key;
    ({ meta = {}, plans = [] } = opened.payload);
    store = { activities: opened.payload.activities || [] };
  } else {
    meta = readJson('meta.json', {});
    store = readJson('activities.json', { activities: [] });
    plans = readJson('plans.json', { plans: [] }).plans || [];
  }
  const full = env.FULL_SYNC === '1';
  // Demo data is always dropped. A full sync re-downloads this source's activities but keeps
  // activities from other sources (e.g. an imported Strava archive).
  let kept = meta.demo ? [] : store.activities;
  if (full) kept = kept.filter((a) => a.source !== name);

  // Re-fetch the last 3 days too, to pick up edits (renames, crops) of recent activities.
  const latest = kept.filter((a) => a.source === name).reduce((m, a) => (a.start_date > m ? a.start_date : m), '');
  const since = latest ? new Date(new Date(latest).getTime() - 3 * 86400000) : null;
  log(`Syncing from ${name} ${since ? `since ${since.toISOString()}` : '(full history)'}${meta.demo ? ' (replacing demo data)' : ''}`);

  const haveMap = new Set(kept.filter((a) => a.polyline || a.map_checked).map((a) => a.id));
  const res = await source.fetchActivities(env, since, log, haveMap);

  // Don't flag a first-ever import as "new" (that would badge the whole history).
  const merged = mergeActivities(kept, res.activities, { markNew: kept.length > 0 });
  const newIds = merged.newIds;
  if (merged.duplicates) log(`  skipped ${merged.duplicates} activities already present from another source`);

  const all = merged.all;
  const regen = env.REGENERATE_FEEDBACK === '1';
  let generated = 0;
  for (const a of all) {
    if (a.feedback && !regen) continue;
    a.feedback = generateFeedback(a, all, plans);
    generated++;
  }

  const newMeta = {
    source: name,
    demo: false,
    last_sync: new Date().toISOString(),
    count: all.length,
    new_ids: newIds,
    partial: res.partial || false,
    skipped_strava_stubs: res.skipped || 0,
    athlete: res.athlete || meta.athlete || null,
  };
  if (vault) {
    writeJson(VAULT_FILE, await seal({ activities: all, meta: newMeta, plans }, vaultKey, vault.kdf.salt, vault.kdf.iterations));
  } else {
    writeJson('activities.json', { activities: all });
    writeJson('meta.json', newMeta);
  }

  log(`Done: ${all.length} activities total, ${newIds.length} new, feedback generated for ${generated}.`);
  output('new_count', newIds.length);
  const fresh = all.filter((a) => newIds.includes(a.id)).slice(-20);
  summary(`### Synced ${newIds.length} new activit${newIds.length === 1 ? 'y' : 'ies'} from ${name}\n` +
    fresh.map((a) => `- **${a.name}** (${a.start_date_local.slice(0, 10)}): ${a.feedback.headline}`).join('\n'));
}

main().catch((e) => {
  console.error(e.message || e);
  summary(`### Sync failed\n\`\`\`\n${e.message}\n\`\`\``);
  process.exit(1);
});

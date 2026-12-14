#!/usr/bin/env node
// Pulls new activities from Strava or intervals.icu, generates rule-based feedback for
// each new one, and writes public/data/*.json for the static site.
//
// Env:  STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET / STRAVA_REFRESH_TOKEN   (Strava)
//       INTERVALS_API_KEY / INTERVALS_ATHLETE_ID                         (intervals.icu)
//       SYNC_SOURCE=strava|intervals  (only needed if both are configured)
//       FULL_SYNC=1                   (re-download everything)
//       REGENERATE_FEEDBACK=1         (recompute feedback for all activities)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as strava from './sources/strava.mjs';
import * as intervals from './sources/intervals.mjs';
import { generateFeedback } from '../src/lib/feedback.js';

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
    log('No data source configured (set STRAVA_* or INTERVALS_API_KEY secrets). Keeping existing data.');
    summary('### Sync skipped\nNo Strava or intervals.icu credentials configured. The site is showing existing (demo) data.');
    output('new_count', 0);
    return;
  }

  const meta = readJson('meta.json', {});
  const store = readJson('activities.json', { activities: [] });
  const plans = readJson('plans.json', { plans: [] }).plans || [];
  const reset = meta.demo || meta.source !== name || env.FULL_SYNC === '1';
  const existing = new Map(reset ? [] : store.activities.map((a) => [a.id, a]));

  // Re-fetch the last 3 days too, to pick up edits (renames, crops) of recent activities.
  const latest = [...existing.values()].reduce((m, a) => (a.start_date > m ? a.start_date : m), '');
  const since = latest ? new Date(new Date(latest).getTime() - 3 * 86400000) : null;
  log(`Syncing from ${name} ${since ? `since ${since.toISOString()}` : '(full history)'}${reset && meta.demo ? ' (replacing demo data)' : ''}`);

  const haveMap = new Set([...existing.values()].filter((a) => a.polyline || a.map_checked).map((a) => a.id));
  const res = await source.fetchActivities(env, since, log, haveMap);

  const newIds = [];
  for (const a of res.activities) {
    const old = existing.get(a.id);
    if (!old) newIds.push(a.id);
    existing.set(a.id, {
      ...a,
      polyline: a.polyline ?? old?.polyline ?? null,
      map_checked: a.map_checked || old?.map_checked || undefined,
      feedback: old?.feedback,
      synced_at: old?.synced_at || (reset ? undefined : new Date().toISOString()),
    });
  }

  const all = [...existing.values()].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const regen = env.REGENERATE_FEEDBACK === '1';
  let generated = 0;
  for (const a of all) {
    if (a.feedback && !regen) continue;
    a.feedback = generateFeedback(a, all, plans);
    generated++;
  }

  writeJson('activities.json', { activities: all });
  writeJson('meta.json', {
    source: name,
    demo: false,
    last_sync: new Date().toISOString(),
    count: all.length,
    new_ids: newIds,
    partial: res.partial || false,
    skipped_strava_stubs: res.skipped || 0,
    athlete: res.athlete || meta.athlete || null,
  });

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

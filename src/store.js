// Loads the JSON data the sync job publishes, and keeps an editable copy of plans.
// In "local" mode (a friend using the site with their own Strava export) everything is read
// from and written to IndexedDB in their browser instead of the repo.
import { commitFile, isConfigured } from './lib/github.js';
import { idbGet, idbSet, idbDelete } from './lib/localdb.js';
import { mergeActivities } from './lib/merge.js';
import { generateFeedback } from './lib/feedback.js';

const DRAFT_KEY = 'tl.plansDraft';
const MODE_KEY = 'tl.mode';
const DATASET = 'dataset';
export const store = { activities: [], meta: {}, plans: [], publishedPlans: '[]', dirty: false, pendingImport: false, listeners: new Set() };

export const isLocal = () => localStorage.getItem(MODE_KEY) === 'local';
const saveLocal = () => idbSet(DATASET, { activities: store.activities, meta: store.meta, plans: store.plans });

async function getJson(path, fallback) {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/${path}?t=${Date.now()}`, { cache: 'no-store' });
    return res.ok ? await res.json() : fallback;
  } catch {
    return fallback;
  }
}

export async function loadAll() {
  if (isLocal()) {
    const d = await idbGet(DATASET).catch(() => null);
    store.activities = (d?.activities || []).sort((a, b) => a.start_date.localeCompare(b.start_date));
    store.meta = d?.meta || { source: 'strava-archive', demo: false };
    store.plans = d?.plans || [];
    store.publishedPlans = JSON.stringify(store.plans);
    store.dirty = false;
    store.pendingImport = false;
    return;
  }
  const [acts, meta, plans] = await Promise.all([getJson('activities.json', { activities: [] }), getJson('meta.json', {}), getJson('plans.json', { plans: [] })]);
  store.activities = (acts.activities || []).sort((a, b) => a.start_date.localeCompare(b.start_date));
  store.meta = meta;
  store.publishedPlans = JSON.stringify(plans.plans || []);
  const draft = localStorage.getItem(DRAFT_KEY);
  if (draft && draft !== store.publishedPlans) {
    store.plans = JSON.parse(draft);
    store.dirty = true;
  } else {
    localStorage.removeItem(DRAFT_KEY);
    store.plans = plans.plans || [];
    store.dirty = false;
  }
}

export function onChange(fn) {
  store.listeners.add(fn);
  return () => store.listeners.delete(fn);
}
const emit = () => store.listeners.forEach((fn) => fn());

/** Replace plans locally (kept as a draft until published). */
export function setPlans(plans) {
  store.plans = plans;
  if (isLocal()) {
    store.publishedPlans = JSON.stringify(plans);
    store.dirty = false;
    saveLocal().catch((e) => toast(`Couldn't save: ${e.message}`, 6000));
    return emit();
  }
  const json = JSON.stringify(plans);
  store.dirty = json !== store.publishedPlans;
  if (store.dirty) localStorage.setItem(DRAFT_KEY, json);
  else localStorage.removeItem(DRAFT_KEY);
  emit();
}

export async function publishPlans() {
  const content = JSON.stringify({ plans: store.plans }, null, 2) + '\n';
  if (!isConfigured()) {
    downloadFile('plans.json', content);
    return { downloaded: true };
  }
  await commitFile('public/data/plans.json', content, 'Update training plans');
  store.publishedPlans = JSON.stringify(store.plans);
  store.dirty = false;
  localStorage.removeItem(DRAFT_KEY);
  emit();
  return { committed: true };
}

export function discardDraft() {
  localStorage.removeItem(DRAFT_KEY);
  store.plans = JSON.parse(store.publishedPlans);
  store.dirty = false;
  emit();
}

export function downloadFile(name, content, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function toast(msg, ms = 3500) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.append(el);
  setTimeout(() => el.remove(), ms);
}

/** Replace activities locally after an archive import (unsaved until saveImport). */
export async function setImported(activities, meta) {
  store.activities = activities;
  store.meta = meta;
  if (isLocal()) await saveLocal();
  else store.pendingImport = true;
  emit();
}

/**
 * Import a Strava export zip (or a backup .json made by this site) into the current dataset.
 * @param say progress callback (text)
 */
export async function importFile(file, say = () => {}) {
  let incoming, extra = {};
  if (/\.json$/i.test(file.name)) {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.activities)) throw new Error("That file isn't a Training Log backup.");
    incoming = data.activities;
    if (Array.isArray(data.plans) && data.plans.length) extra.plans = data.plans;
  } else {
    say('Loading…');
    const { parseArchive } = await import('./lib/archive.js');
    const res = await parseArchive(file, say);
    incoming = res.activities;
    extra.withGps = res.withGps;
    extra.failed = res.failed;
  }
  if (!incoming.length) throw new Error('No activities found in this file.');
  say('Generating feedback…');
  await new Promise((r) => setTimeout(r, 30));
  const base = store.meta.demo ? [] : store.activities;
  const merged = mergeActivities(base, incoming, { markNew: base.length > 0 });
  if (extra.plans) {
    const ids = new Set(extra.plans.map((p) => p.id));
    store.plans = [...store.plans.filter((p) => !ids.has(p.id)), ...extra.plans];
  }
  for (const a of merged.all) if (!a.feedback) a.feedback = generateFeedback(a, merged.all, store.plans);
  await setImported(merged.all, {
    ...(store.meta.demo ? {} : store.meta),
    source: 'strava-archive', demo: false, last_sync: new Date().toISOString(), count: merged.all.length,
    new_ids: merged.newIds.slice(-20), partial: false, athlete: store.meta.demo ? null : store.meta.athlete || null,
  });
  return { read: incoming.length, added: merged.newIds.length, duplicates: merged.duplicates, withGps: extra.withGps, failed: extra.failed || 0 };
}

/** Switch this browser to "your own data" mode (starts empty until an import). */
export async function enterLocalMode() {
  localStorage.setItem(MODE_KEY, 'local');
  await loadAll();
  emit();
}

/** Back to the site owner's published data. Local data is kept unless deleted. */
export async function leaveLocalMode({ deleteData = false } = {}) {
  if (deleteData) await idbDelete(DATASET);
  localStorage.removeItem(MODE_KEY);
  await loadAll();
  emit();
}

export function downloadBackup() {
  const day = new Date().toISOString().slice(0, 10);
  downloadFile(`training-log-backup-${day}.json`, JSON.stringify({ activities: store.activities, plans: store.plans, meta: store.meta }));
}

export async function saveImport() {
  const acts = JSON.stringify({ activities: store.activities }) + '\n';
  const meta = JSON.stringify(store.meta) + '\n';
  if (!isConfigured()) {
    downloadFile('activities.json', acts);
    setTimeout(() => downloadFile('meta.json', meta), 400);
    return { downloaded: true };
  }
  await commitFile('public/data/activities.json', acts, `Import Strava archive (${store.activities.length} activities)`);
  await commitFile('public/data/meta.json', meta, 'Update meta after Strava archive import');
  store.pendingImport = false;
  emit();
  return { committed: true };
}

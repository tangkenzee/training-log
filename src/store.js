// Where everyone's data lives.
//
// Every person's activities, plans and feedback are kept in their own browser (IndexedDB),
// so the site opens instantly. If they sign in with Google, a copy is also kept in a file in
// their own Google Drive, so it follows them to other devices and survives clearing the browser.
// Nothing is stored on this site's server; the site owner never sees anyone's data.
//
// Modes:  none   – first visit, nothing yet            (localStorage tl.mode unset)
//         device – "use without an account"             (tl.mode = 'local')
//         google – signed in, synced to Google Drive    (tl.mode = 'google', tl.account)
//         demo   – read-only sample data for this tab   (sessionStorage tl.demo)
import { idbGet, idbSet, idbDelete } from './lib/localdb.js';
import { mergeActivities } from './lib/merge.js';
import { generateFeedback } from './lib/feedback.js';
import { cleanData, cleanActivities, cleanPlans, cleanRaces, cleanGoals, cleanGearPrefs } from './lib/sanitize.js';
import { mergeData, emptyData } from './lib/syncmerge.js';
import * as drive from './lib/drive.js';

const MODE_KEY = 'tl.mode';
const ACCOUNT_KEY = 'tl.account';
const DEMO_KEY = 'tl.demo';
const DATASET = 'dataset';

export const store = {
  activities: [], meta: {}, plans: [], races: [], goals: [], gear: [],
  mode: 'none', account: null,
  sync: { state: 'idle', at: null, error: null }, // idle | pending | syncing | synced | error | needs-auth
  listeners: new Set(),
};
// Lists edited by hand, kept in step across devices by id. Deleting one remembers its id until the next sync.
const LISTS = ['plans', 'races', 'goals', 'gear'];
const noDeletions = () => Object.fromEntries(LISTS.map((k) => [`deleted_${k}`, []]));
let record = { ...emptyData(), ...noDeletions(), remote: null, dirty: false };

export const hasData = () => store.activities.length > 0;
export const isDemo = () => store.mode === 'demo';
export const isSignedIn = () => store.mode === 'google';

export function onChange(fn) {
  store.listeners.add(fn);
  return () => store.listeners.delete(fn);
}
const emit = () => store.listeners.forEach((fn) => fn());

function apply(rec) {
  record = { ...emptyData(), ...noDeletions(), remote: null, dirty: false, ...cleanData(rec) };
  store.activities = [...(record.activities || [])].sort((a, b) => a.start_date.localeCompare(b.start_date));
  store.meta = record.meta || {};
  store.plans = record.plans || [];
  store.races = record.races || [];
  store.goals = record.goals || [];
  store.gear = record.gear || [];
}

async function getJson(url, fallback) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    return res.ok ? await res.json() : fallback;
  } catch { return fallback; }
}

export async function loadAll() {
  if (sessionStorage.getItem(DEMO_KEY)) {
    store.mode = 'demo';
    const base = `${import.meta.env.BASE_URL}demo/`;
    const [a, m, p] = await Promise.all([getJson(base + 'activities.json', {}), getJson(base + 'meta.json', {}), getJson(base + 'plans.json', {})]);
    apply({ activities: demoGear(a.activities || []), meta: m, plans: p.plans || [], gear: [{ name: 'Pegasus 40', retired: true }], races: demoRaces(a.activities || []), goals: [{ year: Number(new Date().getFullYear()), group: 'Run', km: 1500 }] });
    return;
  }
  const mode = localStorage.getItem(MODE_KEY);
  store.mode = mode === 'google' ? 'google' : mode === 'local' ? 'device' : 'none';
  store.account = store.mode === 'google' ? JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null') : null;
  apply((await idbGet(DATASET).catch(() => null)) || {});
  if (store.mode === 'google') {
    store.sync = { state: record.dirty ? 'pending' : 'idle', at: null, error: null };
    // Within the same browser session we still have a token: pull/push quietly.
    if (drive.currentToken()) syncNow({ interactive: false });
    else store.sync.state = 'needs-auth';
  }
}

// ---- saving ----------------------------------------------------------------------
let pushTimer = null;
async function persist() {
  record = { ...record, activities: store.activities, meta: store.meta, plans: store.plans, races: store.races, goals: store.goals, gear: store.gear, updated_at: new Date().toISOString() };
  if (isDemo()) return;
  if (store.mode === 'none') { localStorage.setItem(MODE_KEY, 'local'); store.mode = 'device'; }
  if (store.mode === 'google') record.dirty = true;
  await idbSet(DATASET, record);
  if (store.mode === 'google') {
    store.sync = { ...store.sync, state: drive.currentToken() ? 'pending' : 'needs-auth' };
    clearTimeout(pushTimer);
    if (drive.currentToken()) pushTimer = setTimeout(() => syncNow({ interactive: false }), 1200);
  }
}

/** Replace one of the hand-edited lists (saved straight away), remembering what was deleted. */
function setList(key, items) {
  const ids = new Set(items.map((x) => x.id));
  const del = `deleted_${key}`;
  record[del] = [...new Set([...(record[del] || []), ...store[key].filter((x) => !ids.has(x.id)).map((x) => x.id)])];
  store[key] = items;
  if (isDemo()) { toast('This is demo data, so changes aren’t saved.'); return emit(); }
  persist().catch((e) => toast(`Couldn't save: ${e.message}`, 6000));
  emit();
}
/** Replace plans (saved straight away). */
export const setPlans = (plans) => setList('plans', cleanPlans(plans));
export const setRaces = (races) => setList('races', cleanRaces(races));
export const setGoals = (goals) => setList('goals', cleanGoals(goals));
/** Per-shoe/bike settings (wear limit, retired). */
export const setGear = (gear) => setList('gear', cleanGearPrefs(gear));

/** Sample shoes and a bike for the demo, so the gear card has something to show. */
function demoGear(acts) {
  return acts.map((a) => ({ ...a, gear: a.sport_type === 'Ride' ? 'Canyon Endurace'
    : /tempo|interval/i.test(a.name) ? 'Vaporfly 3'
    : a.start_date < '2026-02-01' ? 'Pegasus 40' : a.start_date < '2026-09-15' ? 'Novablast 4' : 'Novablast 5' }));
}

/** Sample races for the demo, placed relative to today so the countdown always means something. */
function demoRaces(acts) {
  const day = new Date();
  // A finished race on the day of the latest ~10 km demo run, so the result card has something to show.
  const tenK = acts.filter((x) => x.sport_type === 'Run' && x.distance >= 9500 && x.distance <= 10800).at(-1);
  const at = (n) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + n).toLocaleDateString('en-CA');
  return [
    { id: 'race_demo1', name: 'Riverside Half Marathon', date: at(45), distance_km: 21.1, goal_time: 6300 },
    { id: 'race_demo2', name: 'Parkrun', date: at(4), distance_km: 5, goal_time: null },
    ...(tenK ? [{ id: 'race_demo3', name: 'Harbour 10K', date: (tenK.start_date_local || tenK.start_date).slice(0, 10), distance_km: 10, goal_time: Math.round((tenK.moving_time * (10000 / tenK.distance) ** 1.06) / 60) * 60 + 60 }] : []),
  ];
}

export async function setImported(activities, meta) {
  store.activities = activities;
  store.meta = meta;
  await persist();
  emit();
}

// ---- Google Drive sync -------------------------------------------------------------
let syncing = null;
/**
 * Bring this device and Google Drive in line: pull changes made elsewhere, push ours.
 * interactive: allowed to open Google's popup (only from a click).
 */
export function syncNow({ interactive = true } = {}) {
  if (store.mode !== 'google') return Promise.resolve();
  syncing ||= (async () => {
    try {
      let token = drive.currentToken();
      if (!token) {
        if (!interactive) { store.sync = { ...store.sync, state: 'needs-auth' }; return; }
        token = await drive.requestToken({ hint: store.account?.email });
      }
      store.sync = { ...store.sync, state: 'syncing', error: null };
      emit();
      const file = await drive.findFile(token, record.remote?.id);
      let next = record;
      if (file && file.modifiedTime !== record.remote?.modifiedTime) {
        const remote = await drive.download(token, file.id);
        next = record.dirty || !record.remote ? { ...record, ...mergeData(remote, record), dirty: true } : { ...record, ...remote, dirty: false };
        next.remote = { id: file.id, modifiedTime: file.modifiedTime };
      }
      if (next.dirty || !file) {
        const { remote, dirty, ...data } = next;
        for (const k of LISTS) delete data[`deleted_${k}`];
        const saved = await drive.upload(token, { ...data, version: 1, updated_at: new Date().toISOString() }, file?.id);
        next = { ...next, remote: { id: saved.id, modifiedTime: saved.modifiedTime }, dirty: false, ...noDeletions() };
      }
      apply(next);
      await idbSet(DATASET, record);
      store.sync = { state: 'synced', at: new Date().toISOString(), error: null };
    } catch (e) {
      store.sync = { ...store.sync, state: e.expired ? 'needs-auth' : 'error', error: e.message };
      if (interactive && !e.expired) throw e;
    } finally {
      syncing = null;
      emit();
    }
  })();
  return syncing;
}

/** Sign in with Google (from a click). Anything already on this device is merged into Drive. */
export async function signIn() {
  const token = await drive.requestToken({ consent: false });
  const account = await drive.userInfo(token);
  const prev = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
  // A different Google account on this browser: don't mix their data with the last person's.
  if (store.mode === 'google' && prev && prev.email !== account.email) apply({});
  if (store.mode === 'device' || store.mode === 'none') record.dirty = hasData();
  if (prev?.email !== account.email) record.remote = null;
  localStorage.setItem(MODE_KEY, 'google');
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
  sessionStorage.removeItem(DEMO_KEY);
  store.mode = 'google';
  store.account = account;
  await syncNow({ interactive: true });
  emit();
}

/** Sign out and remove the copy on this device (it's safe in Google Drive). */
export async function signOut() {
  drive.forgetToken();
  localStorage.removeItem(MODE_KEY);
  localStorage.removeItem(ACCOUNT_KEY);
  await idbDelete(DATASET);
  location.hash = '#/start';
  location.reload();
}

/** Use the site without an account: data stays on this device only. */
export function useWithoutAccount() {
  sessionStorage.removeItem(DEMO_KEY);
  if (store.mode === 'none') { localStorage.setItem(MODE_KEY, 'local'); store.mode = 'device'; }
  emit();
}

/** Delete everything: this device, and the Drive file if signed in. */
export async function deleteAllData() {
  if (store.mode === 'google' && record.remote?.id) {
    const token = drive.currentToken() || (await drive.requestToken({ hint: store.account?.email }));
    await drive.removeFile(token, record.remote.id);
  }
  drive.forgetToken();
  localStorage.removeItem(MODE_KEY);
  localStorage.removeItem(ACCOUNT_KEY);
  await idbDelete(DATASET);
  location.hash = '#/start';
  location.reload();
}

export function startDemo() { sessionStorage.setItem(DEMO_KEY, '1'); location.hash = '#/'; location.reload(); }
export function exitDemo() { sessionStorage.removeItem(DEMO_KEY); location.hash = '#/start'; location.reload(); }

// ---- import / backup -----------------------------------------------------------------
/**
 * Import a Strava export zip, a backup .json made by this site, or one or more activity files
 * (.fit/.gpx/.tcx, e.g. from a Coros or Garmin watch) into this person's data.
 * @param input a File, or a list of Files
 * @param say progress callback (text)
 */
export async function importFile(input, say = () => {}) {
  if (isDemo()) throw new Error('Leave the demo first, then add your own file.');
  const files = input instanceof Blob ? [input] : Array.from(input || []);
  if (!files.length) throw new Error('No file chosen.');
  const file = files[0];
  let incoming, extra = {};
  const { TRACK_FILE } = await import('./lib/archive.js');
  if (files.every((f) => TRACK_FILE.test(f.name))) {
    say('Loading…');
    const { buildFromTrackFiles } = await import('./lib/archive.js');
    const res = await buildFromTrackFiles(await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))), say);
    incoming = cleanActivities(res.activities);
    extra.withGps = res.withGps;
    extra.failed = res.failed;
    if (!incoming.length) throw new Error(files.length === 1 ? 'Couldn’t read an activity from that file.' : 'Couldn’t read an activity from those files.');
  } else if (files.length > 1) {
    throw new Error('Add one Strava export (.zip) at a time, or any number of .fit, .gpx or .tcx files.');
  } else if (/\.json$/i.test(file.name)) {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.activities)) throw new Error("That file isn't a Training Log backup.");
    incoming = cleanActivities(data.activities);
    if (Array.isArray(data.plans) && data.plans.length) extra.plans = cleanPlans(data.plans);
    if (Array.isArray(data.races) && data.races.length) extra.races = cleanRaces(data.races);
    if (Array.isArray(data.goals) && data.goals.length) extra.goals = cleanGoals(data.goals);
    if (Array.isArray(data.gear) && data.gear.length) extra.gear = cleanGearPrefs(data.gear);
  } else {
    say('Loading…');
    const { parseArchive } = await import('./lib/archive.js');
    const res = await parseArchive(file, say);
    incoming = cleanActivities(res.activities);
    extra.withGps = res.withGps;
    extra.failed = res.failed;
  }
  if (!incoming.length) throw new Error('No activities found in this file.');
  say('Generating feedback…');
  await new Promise((r) => setTimeout(r, 30));
  const base = store.activities;
  const merged = mergeActivities(base, incoming, { markNew: base.length > 0 });
  if (extra.plans) {
    const ids = new Set(extra.plans.map((p) => p.id));
    store.plans = [...store.plans.filter((p) => !ids.has(p.id)), ...extra.plans];
  }
  if (extra.races) {
    const ids = new Set(extra.races.map((r) => r.id));
    store.races = [...store.races.filter((r) => !ids.has(r.id)), ...extra.races];
  }
  if (extra.gear) {
    const ids = new Set(extra.gear.map((g) => g.id));
    store.gear = [...store.gear.filter((g) => !ids.has(g.id)), ...extra.gear];
  }
  if (extra.goals) {
    const ids = new Set(extra.goals.map((g) => g.id));
    store.goals = [...store.goals.filter((g) => !ids.has(g.id)), ...extra.goals];
  }
  for (const a of merged.all) if (!a.feedback) a.feedback = generateFeedback(a, merged.all, store.plans);
  await setImported(merged.all, {
    ...store.meta,
    source: store.meta.source || 'strava-archive', demo: false, last_sync: new Date().toISOString(), count: merged.all.length,
    new_ids: merged.newIds.slice(-20),
  });
  return { read: incoming.length, added: merged.newIds.length, duplicates: merged.duplicates, withGps: extra.withGps, failed: extra.failed || 0 };
}

/** Recompute feedback for every activity (e.g. after adding a plan that covers past dates). */
export async function regenerateFeedback() {
  for (const a of store.activities) a.feedback = generateFeedback(a, store.activities, store.plans);
  await setImported(store.activities, store.meta);
}

export function downloadBackup() {
  const day = new Date().toISOString().slice(0, 10);
  downloadFile(`training-log-backup-${day}.json`, JSON.stringify({ activities: store.activities, plans: store.plans, races: store.races, goals: store.goals, gear: store.gear, meta: store.meta }));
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

// Loads the JSON data the sync job publishes, and keeps an editable copy of plans.
import { commitFile, isConfigured } from './lib/github.js';

const DRAFT_KEY = 'tl.plansDraft';
export const store = { activities: [], meta: {}, plans: [], publishedPlans: '[]', dirty: false, pendingImport: false, listeners: new Set() };

async function getJson(path, fallback) {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/${path}?t=${Date.now()}`, { cache: 'no-store' });
    return res.ok ? await res.json() : fallback;
  } catch {
    return fallback;
  }
}

export async function loadAll() {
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
export function setImported(activities, meta) {
  store.activities = activities;
  store.meta = meta;
  store.pendingImport = true;
  emit();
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

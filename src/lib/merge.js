// Merges incoming activities into existing ones.
// - Same id → updated in place (feedback and first-seen time are kept).
// - Different id but same start time (±3 min) and similar distance → treated as the same
//   activity recorded via another source (e.g. Strava export vs intervals.icu) and skipped.
const DUP_WINDOW_MS = 3 * 60 * 1000;

function isSameActivity(a, b) {
  if (Math.abs(Date.parse(a.start_date) - Date.parse(b.start_date)) > DUP_WINDOW_MS) return false;
  if (!a.distance || !b.distance) return true;
  return Math.abs(a.distance - b.distance) / Math.max(a.distance, b.distance) < 0.15;
}

export function mergeActivities(existing, incoming, { now = new Date().toISOString(), markNew = true } = {}) {
  const byId = new Map(existing.map((a) => [a.id, a]));
  const sorted = [...existing].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const newIds = [];
  let duplicates = 0;

  for (const a of incoming) {
    const old = byId.get(a.id);
    if (old) {
      byId.set(a.id, { ...a, polyline: a.polyline ?? old.polyline ?? null, map_checked: a.map_checked || old.map_checked || undefined, feedback: old.feedback, synced_at: old.synced_at });
      continue;
    }
    const t = Date.parse(a.start_date);
    // Binary-search-free scan is fine for a few thousand activities.
    if (sorted.some((b) => b.id !== a.id && Math.abs(Date.parse(b.start_date) - t) <= DUP_WINDOW_MS && isSameActivity(a, b))) {
      duplicates++;
      continue;
    }
    byId.set(a.id, { ...a, synced_at: markNew ? now : undefined });
    newIds.push(a.id);
  }
  const all = [...byId.values()].sort((a, b) => a.start_date.localeCompare(b.start_date));
  return { all, newIds, duplicates };
}

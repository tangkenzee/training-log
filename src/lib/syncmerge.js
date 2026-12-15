// Combining two copies of someone's data (this device vs. their Google Drive file).
import { mergeActivities } from './merge.js';

export const emptyData = () => ({ version: 1, activities: [], plans: [], races: [], goals: [], gear: [], meta: {}, updated_at: null });

/**
 * Merge `remote` (Drive) and `local` (this device). Activities are unioned and de-duplicated;
 * plans are unioned by id with this device's version winning (it has the unsynced edits);
 * plans deleted here stay deleted unless they changed elsewhere since. Races, goals and gear settings work the same way.
 */
export function mergeData(remote, local) {
  const r = { ...emptyData(), ...(remote || {}) }, l = { ...emptyData(), ...(local || {}) };
  const { all } = mergeActivities(r.activities, l.activities, { markNew: false });
  const byId = (theirs, ours, deleted) => {
    const m = new Map((theirs || []).map((x) => [x.id, x]));
    for (const id of deleted || []) m.delete(id);
    for (const x of ours || []) m.set(x.id, x);
    return [...m.values()];
  };
  const newer = (a, b) => ((a.meta?.last_sync || '') >= (b.meta?.last_sync || '') ? a : b);
  return {
    version: 1,
    activities: all.sort((a, b) => a.start_date.localeCompare(b.start_date)),
    plans: byId(r.plans, l.plans, l.deleted_plans),
    races: byId(r.races, l.races, l.deleted_races),
    goals: byId(r.goals, l.goals, l.deleted_goals),
    gear: byId(r.gear, l.gear, l.deleted_gear),
    meta: { ...newer(r, l).meta, count: all.length },
    updated_at: new Date().toISOString(),
  };
}

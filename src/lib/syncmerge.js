// Combining two copies of someone's data (this device vs. their Google Drive file).
import { mergeActivities } from './merge.js';

export const emptyData = () => ({ version: 1, activities: [], plans: [], meta: {}, updated_at: null });

/**
 * Merge `remote` (Drive) and `local` (this device). Activities are unioned and de-duplicated;
 * plans are unioned by id with this device's version winning (it has the unsynced edits);
 * plans deleted here stay deleted unless they changed elsewhere since.
 */
export function mergeData(remote, local) {
  const r = { ...emptyData(), ...(remote || {}) }, l = { ...emptyData(), ...(local || {}) };
  const { all } = mergeActivities(r.activities, l.activities, { markNew: false });
  const plans = new Map(r.plans.map((p) => [p.id, p]));
  for (const id of l.deleted_plans || []) plans.delete(id);
  for (const p of l.plans) plans.set(p.id, p);
  const newer = (a, b) => ((a.meta?.last_sync || '') >= (b.meta?.last_sync || '') ? a : b);
  return {
    version: 1,
    activities: all.sort((a, b) => a.start_date.localeCompare(b.start_date)),
    plans: [...plans.values()],
    meta: { ...newer(r, l).meta, count: all.length },
    updated_at: new Date().toISOString(),
  };
}

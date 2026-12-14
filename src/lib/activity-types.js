const RUN_TYPES = new Set(['Run', 'TrailRun', 'VirtualRun']);
const RIDE_TYPES = new Set(['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'EBikeRide', 'EMountainBikeRide']);

export const typeOf = (a) => a.sport_type || a.type;
export const isRun = (a) => RUN_TYPES.has(typeOf(a));
export const isRide = (a) => RIDE_TYPES.has(typeOf(a));

/** Coarse group used for filters: Run / Ride / Walk / Other */
export function groupOf(a) {
  const t = typeOf(a);
  if (RUN_TYPES.has(t)) return 'Run';
  if (RIDE_TYPES.has(t)) return 'Ride';
  if (t === 'Walk' || t === 'Hike') return 'Walk';
  return 'Other';
}

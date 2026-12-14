// intervals.icu source. Auth: HTTP Basic, username "API_KEY", password = your API key
// (intervals.icu → Settings → Developer Settings). NOTE: intervals.icu cannot return
// activities it imported *from Strava* (they come back as empty stubs). Only activities
// synced directly from Garmin/Coros/Polar/Suunto/Wahoo/uploads have data.
import { getJson, downsample, RateLimitError } from './http.mjs';
import { encode } from '../../src/lib/polyline.js';

const API = 'https://intervals.icu/api/v1';

export const isConfigured = (env) => !!env.INTERVALS_API_KEY;

const normalize = (a, polyline, mapChecked) => ({
  id: `icu_${a.id}`,
  source: 'intervals',
  name: a.name || a.type,
  sport_type: a.type,
  start_date: a.start_date || a.start_date_local,
  start_date_local: a.start_date_local,
  distance: a.distance ?? a.icu_distance ?? 0,
  moving_time: a.moving_time || 0,
  elapsed_time: a.elapsed_time || 0,
  total_elevation_gain: a.total_elevation_gain || 0,
  average_speed: a.average_speed || (a.distance && a.moving_time ? a.distance / a.moving_time : 0),
  max_speed: a.max_speed || 0,
  average_heartrate: a.average_heartrate || null,
  max_heartrate: a.max_heartrate || null,
  training_load: a.icu_training_load ?? null,
  start_latlng: null,
  polyline,
  map_checked: mapChecked,
  url: `https://intervals.icu/activities/${a.id}`,
});

/** @param haveMap Set of ids whose map was already fetched (skip refetching) */
export async function fetchActivities(env, since, log, haveMap = new Set()) {
  const athleteId = env.INTERVALS_ATHLETE_ID || '0'; // "0" = the athlete who owns the key
  const headers = { Authorization: 'Basic ' + Buffer.from(`API_KEY:${env.INTERVALS_API_KEY}`).toString('base64') };
  const athlete = await getJson(`${API}/athlete/${athleteId}`, headers).catch(() => null);

  const oldest = since ? since.toISOString().slice(0, 19) : '2000-01-01';
  const raw = await getJson(`${API}/athlete/${athleteId}/activities?oldest=${encodeURIComponent(oldest)}`, headers);
  const usable = raw.filter((a) => a.type && a.start_date_local);
  const skipped = raw.length - usable.length;
  if (skipped) log(`  skipped ${skipped} Strava-imported activities (intervals.icu can't share Strava data via its API)`);

  const out = [];
  let partial = false;
  for (const a of usable) {
    const id = `icu_${a.id}`;
    let polyline = null, checked = false;
    const hasGps = !a.stream_types || a.stream_types.includes('latlng');
    if (!hasGps) checked = true;
    else if (!haveMap.has(id) && !partial) {
      try {
        const map = await getJson(`${API}/activity/${a.id}/map`, headers);
        const pts = (map?.latlngs || []).filter((p) => p && p[0] != null && p[1] != null);
        if (pts.length > 1) polyline = encode(downsample(pts, 500));
        checked = true;
      } catch (e) {
        if (e instanceof RateLimitError) { partial = true; log(`  ${e.message}; remaining maps fetched next run.`); }
        else if (e.status === 404) checked = true;
        else log(`  map for ${a.id}: ${e.message}`);
      }
    }
    out.push(normalize(a, polyline, checked));
  }
  log(`  ${out.length} activities`);
  return { activities: out, partial, athlete: athlete && { name: athlete.name || '', profile: athlete.profile_medium || null }, skipped };
}

// Strava API v3 source. Works with a free Strava account: create a personal API
// application at https://www.strava.com/settings/api, then run `npm run auth`.
import { execFileSync } from 'node:child_process';
import { getJson, RateLimitError } from './http.mjs';

const API = 'https://www.strava.com/api/v3';

export const isConfigured = (env) => !!(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET && env.STRAVA_REFRESH_TOKEN);

async function accessToken(env, log) {
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.STRAVA_CLIENT_ID,
      client_secret: env.STRAVA_CLIENT_SECRET,
      grant_type: 'refresh_token',
      refresh_token: env.STRAVA_REFRESH_TOKEN,
    }),
  });
  if (!res.ok) throw new Error(`Strava token refresh failed: ${res.status} ${await res.text()}. Re-run "npm run auth" and update the STRAVA_REFRESH_TOKEN secret.`);
  const tok = await res.json();
  if (tok.refresh_token && tok.refresh_token !== env.STRAVA_REFRESH_TOKEN) {
    if (env.GITHUB_ACTIONS) console.log(`::add-mask::${tok.refresh_token}`);
    if (env.GH_SECRETS_TOKEN && env.GITHUB_REPOSITORY) {
      // Strava rotated the refresh token. Store the new one so the next run still works.
      execFileSync('gh', ['secret', 'set', 'STRAVA_REFRESH_TOKEN', '--repo', env.GITHUB_REPOSITORY, '--body', tok.refresh_token], {
        env: { ...process.env, GH_TOKEN: env.GH_SECRETS_TOKEN },
        stdio: 'ignore',
      });
      log('Strava rotated the refresh token. Updated the STRAVA_REFRESH_TOKEN secret.');
    } else {
      log('WARNING: Strava returned a new refresh token. Add a GH_SECRETS_TOKEN secret so it can be saved automatically (see README).');
    }
  }
  return tok.access_token;
}

const normalize = (a) => ({
  id: String(a.id),
  source: 'strava',
  name: a.name,
  sport_type: a.sport_type || a.type,
  start_date: a.start_date,
  start_date_local: a.start_date_local,
  distance: a.distance || 0,
  moving_time: a.moving_time || 0,
  elapsed_time: a.elapsed_time || 0,
  total_elevation_gain: a.total_elevation_gain || 0,
  average_speed: a.average_speed || 0,
  max_speed: a.max_speed || 0,
  average_heartrate: a.average_heartrate || null,
  max_heartrate: a.max_heartrate || null,
  start_latlng: a.start_latlng?.length ? a.start_latlng : null,
  polyline: a.map?.summary_polyline || null,
  url: `https://www.strava.com/activities/${a.id}`,
});

/** @param since Date|null — fetch activities starting after this time */
export async function fetchActivities(env, since, log) {
  const token = await accessToken(env, log);
  const headers = { Authorization: `Bearer ${token}` };
  const athlete = await getJson(`${API}/athlete`, headers).catch(() => null);
  const after = since ? Math.floor(since.getTime() / 1000) : 0;
  const out = [];
  let partial = false;
  try {
    for (let page = 1; ; page++) {
      const batch = await getJson(`${API}/athlete/activities?after=${after}&per_page=200&page=${page}`, headers);
      out.push(...batch.map(normalize));
      log(`  page ${page}: ${batch.length} activities`);
      if (batch.length < 200) break;
    }
  } catch (e) {
    if (!(e instanceof RateLimitError)) throw e;
    partial = true;
    log(`  ${e.message}. Saving what we have; the next run continues from there.`);
  }
  return {
    activities: out,
    partial,
    athlete: athlete && { name: [athlete.firstname, athlete.lastname].filter(Boolean).join(' '), profile: athlete.profile_medium || null },
    skipped: 0,
  };
}

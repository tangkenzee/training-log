// Parses a Strava "Download your data" archive (zip) into the site's activity format.
// Runs entirely in the browser; nothing is uploaded except the resulting JSON.
import { unzip, gunzipSync, strFromU8 } from 'fflate';
import FitParser from 'fit-file-parser';
import { encode } from './polyline.js';

// ---------------------------------------------------------------------------
// CSV
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', i = 0, quoted = false;
  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i += 2; continue; }
      if (c === '"') { quoted = false; i++; continue; }
      field += c; i++; continue;
    }
    if (c === '"') { quoted = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || r[0]);
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** Strava's export dates are UTC, e.g. "Dec 13, 2026, 7:02:11 AM" or "13 Dec 2026, 07:02:11". */
export function parseStravaDate(s) {
  if (!s) return null;
  const m = s.match(/([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4}),? (\d{1,2}):(\d{2}):(\d{2})\s*([AP]M)?/i) ||
    s.match(/(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2}):(\d{2})\s*([AP]M)?/i);
  if (!m) { const t = Date.parse(s); return Number.isFinite(t) ? t : null; }
  let [, a, b, y, h, mi, se, ap] = m;
  const [mon, day] = isNaN(a) ? [a, b] : [b, a];
  let hour = Number(h);
  if (ap) { if (/pm/i.test(ap) && hour < 12) hour += 12; if (/am/i.test(ap) && hour === 12) hour = 0; }
  const mo = MONTHS[mon.slice(0, 3).toLowerCase()];
  if (mo == null) return null;
  return Date.UTC(Number(y), mo, Number(day), hour, Number(mi), Number(se));
}

const num = (v) => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : null; };

// ---------------------------------------------------------------------------
// Track files → { pts: [lat,lng][], times: ms[], hr: number[], ele: number[], dist?: number, sport?: string }
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
const inner = (xml, name) => xml.match(new RegExp(`<(?:\\w+:)?${name}>([^<]*)</(?:\\w+:)?${name}>`))?.[1];

export function parseGpx(xml) {
  const out = { pts: [], times: [], hr: [], ele: [], sport: inner(xml.split('<trkseg')[0], 'type') };
  for (const m of xml.matchAll(/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g)) {
    const lat = num(attr(m[1], 'lat')), lon = num(attr(m[1], 'lon'));
    if (lat == null || lon == null) continue;
    out.pts.push([lat, lon]);
    out.times.push(Date.parse(inner(m[2], 'time')) || NaN);
    out.ele.push(num(inner(m[2], 'ele')));
    out.hr.push(num(inner(m[2], 'hr')));
  }
  return out;
}

export function parseTcx(xml) {
  const out = { pts: [], times: [], hr: [], ele: [], dist: null, sport: xml.match(/<Activity\s+Sport="([^"]+)"/)?.[1] };
  for (const m of xml.matchAll(/<Trackpoint>([\s\S]*?)<\/Trackpoint>/g)) {
    const t = m[1];
    const lat = num(inner(t, 'LatitudeDegrees')), lon = num(inner(t, 'LongitudeDegrees'));
    const d = num(inner(t, 'DistanceMeters'));
    if (d != null) out.dist = d;
    const hr = num(t.match(/<HeartRateBpm[^>]*>\s*<Value>([^<]+)<\/Value>/)?.[1]);
    if (lat == null || lon == null) { if (hr != null) out.hr.push(hr); continue; }
    out.pts.push([lat, lon]);
    out.times.push(Date.parse(inner(t, 'Time')) || NaN);
    out.ele.push(num(inner(t, 'AltitudeMeters')));
    out.hr.push(hr);
  }
  return out;
}

export async function parseFit(bytes) {
  const data = await new FitParser({ force: true, mode: 'list', lengthUnit: 'm', speedUnit: 'm/s' }).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const out = { pts: [], times: [], hr: [], ele: [], dist: null, sport: data.sessions?.[0]?.sport, session: data.sessions?.[0] };
  for (const r of data.records || []) {
    if (r.heart_rate != null && (r.position_lat == null || r.position_long == null)) { out.hr.push(r.heart_rate); continue; }
    if (r.position_lat == null || r.position_long == null) continue;
    out.pts.push([r.position_lat, r.position_long]);
    out.times.push(r.timestamp ? new Date(r.timestamp).getTime() : NaN);
    out.ele.push(r.enhanced_altitude ?? r.altitude ?? null);
    out.hr.push(r.heart_rate ?? null);
    if (r.distance != null) out.dist = r.distance;
  }
  return out;
}

const R = 6371000, rad = (d) => (d * Math.PI) / 180;
export function haversine([a, b], [c, d]) {
  const x = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** Distance, moving time, elevation gain and heart rate summarised from a track. */
export function trackStats(tr) {
  let dist = 0, moving = 0, gain = 0;
  for (let i = 1; i < tr.pts.length; i++) {
    const d = haversine(tr.pts[i - 1], tr.pts[i]);
    dist += d;
    const dt = (tr.times[i] - tr.times[i - 1]) / 1000;
    if (dt > 0 && dt < 60 && d / dt > 0.5) moving += dt;
  }
  // Elevation gain with a 3 m hysteresis to ignore GPS/barometer noise.
  let ref = null;
  for (const e of tr.ele) {
    if (e == null) continue;
    if (ref == null) ref = e;
    else if (e - ref >= 3) { gain += e - ref; ref = e; }
    else if (e < ref) ref = e;
  }
  const hrs = tr.hr.filter((h) => h > 30 && h < 250);
  const t = tr.times.filter(Number.isFinite);
  return {
    distance: tr.dist ?? dist,
    moving_time: Math.round(moving),
    elapsed_time: t.length > 1 ? Math.round((t[t.length - 1] - t[0]) / 1000) : 0,
    gain,
    avgHr: hrs.length ? hrs.reduce((s, h) => s + h, 0) / hrs.length : null,
    maxHr: hrs.length ? hrs.reduce((m, h) => (h > m ? h : m), 0) : null,
    start: t[0] ?? null,
  };
}

function downsample(points, max = 500) {
  if (points.length <= max) return points;
  const step = Math.ceil(points.length / max);
  const out = points.filter((_, i) => i % step === 0);
  out.push(points[points.length - 1]);
  return out;
}

/** UTC ms → wall-clock time in this browser's time zone, in Strava's "local + Z" format. */
export function toLocalIso(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}Z`;
}

const SPORT_ALIASES = { running: 'Run', cycling: 'Ride', biking: 'Ride', walking: 'Walk', hiking: 'Hike', swimming: 'Swim' };
const normType = (t) => SPORT_ALIASES[String(t || '').toLowerCase()] || String(t || 'Workout').replace(/\s+/g, '').replace(/^Virtual(Run|Ride)$/, 'Virtual$1');

async function parseTrack(name, bytes) {
  let n = name.toLowerCase();
  if (n.endsWith('.gz')) { bytes = gunzipSync(bytes); n = n.slice(0, -3); }
  if (n.endsWith('.gpx')) return parseGpx(strFromU8(bytes));
  if (n.endsWith('.tcx')) return parseTcx(strFromU8(bytes).trimStart());
  if (n.endsWith('.fit')) return parseFit(bytes);
  return null;
}

/**
 * Build activities from the CSV rows plus a lookup of activity files.
 * @param csvText  contents of activities.csv
 * @param getFile  (relativePath) => Uint8Array | undefined
 */
export async function buildActivities(csvText, getFile, onProgress = () => {}) {
  const [header, ...rows] = parseCsv(csvText);
  const idx = (name, which = 'first') => {
    const all = header.map((h, i) => (h.trim().toLowerCase() === name.toLowerCase() ? i : -1)).filter((i) => i >= 0);
    return which === 'last' ? all[all.length - 1] : all[0];
  };
  const distCols = header.map((h, i) => (h.trim() === 'Distance' ? i : -1)).filter((i) => i >= 0);
  const c = {
    id: idx('Activity ID'), date: idx('Activity Date'), name: idx('Activity Name'), type: idx('Activity Type'),
    file: idx('Filename'), elapsed: idx('Elapsed Time', 'last'), moving: idx('Moving Time'), gain: idx('Elevation Gain'),
    avgHr: idx('Average Heart Rate'), maxHr: idx('Max Heart Rate'), maxSpeed: idx('Max Speed'),
    gear: idx('Activity Gear'), temp: idx('Weather Temperature'),
  };
  if (c.id == null || c.date == null) throw new Error("This doesn't look like a Strava archive: activities.csv is missing the expected columns.");

  const out = [];
  let withGps = 0, failed = 0;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (r % 20 === 0) onProgress(r, rows.length);
    const id = row[c.id]?.trim();
    if (!id) continue;
    let tr = null;
    const fname = c.file != null ? row[c.file]?.trim() : '';
    if (fname) {
      const bytes = getFile(fname);
      if (bytes) {
        try { tr = await parseTrack(fname, bytes); } catch { failed++; }
      }
    }
    const ts = tr && tr.pts.length > 1 ? trackStats(tr) : null;

    // CSV distance: newer exports have a second "Distance" column in metres.
    let csvDist = null;
    if (distCols.length > 1) csvDist = num(row[distCols[distCols.length - 1]]);
    if (csvDist == null && distCols.length) { const v = num(row[distCols[0]]); if (v != null) csvDist = v > 300 ? v : v * 1000; }

    const startMs = ts?.start ?? parseStravaDate(row[c.date]);
    if (!startMs) continue;
    const distance = csvDist || ts?.distance || 0;
    const moving = num(row[c.moving]) || ts?.moving_time || num(row[c.elapsed]) || ts?.elapsed_time || 0;
    const polyline = ts ? encode(downsample(tr.pts)) : null;
    if (polyline) withGps++;

    out.push({
      id,
      source: 'strava-archive',
      name: row[c.name]?.trim() || normType(row[c.type]),
      sport_type: normType(row[c.type] || tr?.sport),
      start_date: new Date(startMs).toISOString().replace('.000', ''),
      start_date_local: toLocalIso(startMs),
      distance: Math.round(distance),
      moving_time: Math.round(moving),
      elapsed_time: Math.round(num(row[c.elapsed]) || ts?.elapsed_time || moving),
      total_elevation_gain: Math.round(num(row[c.gain]) ?? ts?.gain ?? 0),
      average_speed: moving ? distance / moving : 0,
      max_speed: num(row[c.maxSpeed]) || 0,
      average_heartrate: num(row[c.avgHr]) || (ts?.avgHr ? Math.round(ts.avgHr) : null),
      max_heartrate: num(row[c.maxHr]) || ts?.maxHr || null,
      start_latlng: tr?.pts[0] || null,
      gear: (c.gear != null && row[c.gear]?.trim()) || null,
      temp: c.temp != null ? num(row[c.temp]) : null,
      polyline,
      url: `https://www.strava.com/activities/${id}`,
    });
  }
  onProgress(rows.length, rows.length);
  return { activities: out, withGps, failed };
}

export const TRACK_FILE = /\.(fit|gpx|tcx)(\.gz)?$/i;
const partOfDay = (h) => (h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night');
const LABEL = { Run: 'run', Ride: 'ride', Walk: 'walk', Hike: 'hike', Swim: 'swim', TrailRun: 'trail run' };

/**
 * Activities from single activity files (.fit/.gpx/.tcx, optionally .gz), e.g. exported from a
 * Coros or Garmin watch. Each file is one activity; the id comes from its start time, so adding
 * the same file twice changes nothing.
 * @param files [{ name, bytes: Uint8Array }]
 */
export async function buildFromTrackFiles(files, onProgress = () => {}) {
  const out = [];
  let withGps = 0, failed = 0;
  for (let i = 0; i < files.length; i++) {
    onProgress(`Reading file ${i + 1} of ${files.length}…`);
    let tr;
    try { tr = await parseTrack(files[i].name, files[i].bytes); } catch { tr = null; }
    const ts = tr && tr.pts.length > 1 ? trackStats(tr) : null;
    const ses = tr?.session || {};
    const start = (ses.start_time ? new Date(ses.start_time).getTime() : null) ?? ts?.start;
    if (!tr || !start) { failed++; continue; }
    const type = normType(tr.sport || 'Workout');
    const distance = ses.total_distance ?? ts?.distance ?? 0;
    const moving = ses.total_timer_time ?? ts?.moving_time ?? 0;
    const polyline = ts ? encode(downsample(tr.pts)) : null;
    if (polyline) withGps++;
    out.push({
      id: `file_${Math.round(start / 1000)}`,
      source: 'file',
      name: `${partOfDay(new Date(start).getHours())} ${LABEL[type] || type.toLowerCase()}`,
      sport_type: type,
      start_date: new Date(start).toISOString().replace('.000', ''),
      start_date_local: toLocalIso(start),
      distance: Math.round(distance),
      moving_time: Math.round(moving),
      elapsed_time: Math.round(ses.total_elapsed_time ?? ts?.elapsed_time ?? moving),
      total_elevation_gain: Math.round(ses.total_ascent ?? ts?.gain ?? 0),
      average_speed: moving ? distance / moving : 0,
      max_speed: ses.max_speed || 0,
      average_heartrate: ses.avg_heart_rate ?? (ts?.avgHr ? Math.round(ts.avgHr) : null),
      max_heartrate: ses.max_heart_rate ?? ts?.maxHr ?? null,
      start_latlng: tr.pts[0] || null,
      polyline,
    });
  }
  return { activities: out, withGps, failed };
}

/** Unzips only activities.csv and activities/* from the archive, then builds activities. */
export function parseArchive(file, onProgress = () => {}) {
  return new Promise(async (resolve, reject) => {
    const buf = new Uint8Array(await file.arrayBuffer());
    onProgress('Unzipping…');
    unzip(buf, { filter: (f) => /(^|\/)activities\.csv$/.test(f.name) || /(^|\/)activities\/[^/]+$/.test(f.name) }, async (err, files) => {
      if (err) return reject(new Error("That file couldn't be opened as a zip. Make sure you chose the export_….zip Strava emailed you, and that it finished downloading."));
      try {
        const csvKey = Object.keys(files).find((k) => /(^|\/)activities\.csv$/.test(k));
        if (!csvKey) throw new Error("No activities.csv found. Make sure you chose the zip Strava emailed you (export_….zip).");
        const prefix = csvKey.slice(0, -'activities.csv'.length);
        const res = await buildActivities(strFromU8(files[csvKey]), (p) => files[prefix + p] || files[p], (i, n) => onProgress(`Reading activity ${i} of ${n}…`));
        resolve(res);
      } catch (e) { reject(e); }
    });
  });
}

// Synthetic Strava-export fixtures shared by tests and the browser e2e check.
import { gzipSync, strToU8, zipSync } from 'fflate';
import { FitBaseType, FitEncoder } from 'fit-file-parser/encoder';

// Exact column layout of a real Strava export (2026): 104 columns, several names repeated.
const HEADER = 'Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Max Heart Rate,Relative Effort,Commute,Activity Private Note,Activity Gear,Filename,Athlete Weight,Bike Weight,Elapsed Time,Moving Time,Distance,Max Speed,Average Speed,Elevation Gain,Elevation Loss,Elevation Low,Elevation High,Max Grade,Average Grade,Average Positive Grade,Average Negative Grade,Max Cadence,Average Cadence,Max Heart Rate,Average Heart Rate,Max Watts,Average Watts,Calories,Max Temperature,Average Temperature,Relative Effort,Total Work,Number of Runs,Uphill Time,Downhill Time,Other Time,Perceived Exertion,Type,Start Time,Weighted Average Power,Power Count,Prefer Perceived Exertion,Perceived Relative Effort,Commute,Total Weight Lifted,From Upload,Grade Adjusted Distance,Weather Observation Time,Weather Condition,Weather Temperature,Apparent Temperature,Dewpoint,Humidity,Weather Pressure,Wind Speed,Wind Gust,Wind Bearing,Precipitation Intensity,Sunrise Time,Sunset Time,Moon Phase,Bike,Gear,Precipitation Probability,Precipitation Type,Cloud Cover,Weather Visibility,UV Index,Weather Ozone,Jump Count,Total Grit,Average Flow,Flagged,Average Elapsed Speed,Dirt Distance,Newly Explored Distance,Newly Explored Dirt Distance,Activity Count,Total Steps,Carbon Saved,Pool Length,Training Load,Intensity,Average Grade Adjusted Pace,Timer Time,Total Cycles,Recovery,With Pet,Competition,Long Run,For a Cause,With Kid,Downhill Distance,Total Sets,Total Reps,Media,Tag';

function track(startMs, n, lat0, lng0) {
  return Array.from({ length: n }, (_, i) => ({ lat: lat0 + i * 0.0001, lng: lng0 + i * 0.00005, t: new Date(startMs + i * 5000).toISOString(), ele: 10 + (i % 20), hr: 140 + (i % 10) }));
}
export const gpx = (pts) => `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><trkseg>${pts
  .map((p) => `<trkpt lat="${p.lat}" lon="${p.lng}"><ele>${p.ele}</ele><time>${p.t}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${p.hr}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>`)
  .join('')}</trkseg></trk></gpx>`;
export const tcx = (pts) => `<?xml version="1.0"?><TrainingCenterDatabase><Activities><Activity Sport="Running"><Lap><Track>${pts
  .map((p, i) => `<Trackpoint><Time>${p.t}</Time><Position><LatitudeDegrees>${p.lat}</LatitudeDegrees><LongitudeDegrees>${p.lng}</LongitudeDegrees></Position><AltitudeMeters>${p.ele}</AltitudeMeters><DistanceMeters>${i * 12}</DistanceMeters><HeartRateBpm><Value>${p.hr}</Value></HeartRateBpm></Trackpoint>`)
  .join('')}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;

export function makeArchive() {
  const t1 = Date.UTC(2026, 10, 2, 20, 30, 0), t2 = Date.UTC(2026, 10, 4, 21, 0, 0);
  const cols = HEADER.split(',');
  const at = (name, n = 0) => cols.map((c, i) => (c === name ? i : -1)).filter((i) => i >= 0)[n];
  const row = (f) => {
    const r = Array(cols.length).fill('');
    for (const [k, v] of Object.entries(f)) { const [name, n] = k.split('#'); r[at(name, Number(n || 0))] = /[",]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v; }
    return r.join(',');
  };
  const csv = [
    HEADER,
    row({ 'Activity ID': '111', 'Activity Date': 'Nov 2, 2026, 8:30:00 PM', 'Activity Name': 'Morning Run', 'Activity Gear': 'Pegasus 40, blue', 'Weather Temperature': '-2.5', 'Activity Type': 'Run', 'Activity Description': 'Easy, with a "quote"', 'Elapsed Time': '1260', Distance: '5.01', 'Max Heart Rate': '165.0', Filename: 'activities/111.gpx', 'Elapsed Time#1': '1260.0', 'Moving Time': '1200.0', 'Distance#1': '5012.5', 'Max Speed': '4.1', 'Average Speed': '4.17', 'Elevation Gain': '35.0', 'Average Heart Rate': '150.5' }),
    row({ 'Activity ID': '222', 'Activity Date': 'Nov 4, 2026, 9:00:00 PM', 'Activity Name': 'Tempo', 'Activity Type': 'Run', 'Elapsed Time': '1800', Distance: '6.00', Filename: 'activities/222.tcx.gz', 'Elapsed Time#1': '1800.0', 'Moving Time': '1750.0', 'Distance#1': '6000.0', 'Elevation Gain': '20.0' }),
    row({ 'Activity ID': '444', 'Activity Date': 'Nov 6, 2026, 7:00:00 PM', 'Activity Name': 'Watch run', 'Activity Type': 'Run', 'Elapsed Time': '1500', Filename: 'activities/444.fit.gz' }),
    row({ 'Activity ID': '333', 'Activity Date': 'Nov 5, 2026, 6:00:00 AM', 'Activity Name': 'Gym', 'Activity Type': 'Weight Training', 'Elapsed Time': '3600', Distance: '0.00', 'Elapsed Time#1': '3600.0', 'Moving Time': '3600.0', 'Distance#1': '0.0', 'Elevation Gain': '0.0' }),
  ].join('\n');
  return zipSync({
    'activities.csv': strToU8(csv),
    'activities/111.gpx': strToU8(gpx(track(t1, 240, -33.87, 151.2))),
    'activities/222.tcx.gz': gzipSync(strToU8(tcx(track(t2, 350, -33.88, 151.21)))),
    'activities/444.fit.gz': gzipSync(fit(Date.UTC(2026, 10, 6, 19, 0, 0))),
    'profile.csv': strToU8('ignored'),
    'media/photo.jpg': new Uint8Array(10),
  });
}

/** A real FIT activity: 300 GPS+HR records at 5 s intervals and a running session. */
export function fit(startMs, n = 300, lat0 = -33.9, lng0 = 151.22) {
  const enc = new FitEncoder();
  const semi = (deg) => Math.round(deg * (2 ** 31 / 180));
  enc.writeMessage(0, [{ number: 0, size: 1, baseType: FitBaseType.Enum, value: 4 }, { number: 4, size: 4, baseType: FitBaseType.Uint32, value: FitEncoder.toFitTimestamp(new Date(startMs)) }], 0);
  for (let i = 0; i < n; i++) {
    enc.writeMessage(20, [
      { number: 253, size: 4, baseType: FitBaseType.Uint32, value: FitEncoder.toFitTimestamp(new Date(startMs + i * 5000)) },
      { number: 0, size: 4, baseType: FitBaseType.Sint32, value: semi(lat0 + i * 0.0001) },
      { number: 1, size: 4, baseType: FitBaseType.Sint32, value: semi(lng0) },
      { number: 2, size: 2, baseType: FitBaseType.Uint16, value: (20 + (i % 15) + 500) * 5 },
      { number: 3, size: 1, baseType: FitBaseType.Uint8, value: 150 + (i % 6) },
    ], 1);
  }
  enc.writeMessage(18, [{ number: 5, size: 1, baseType: FitBaseType.Enum, value: 1 }], 2);
  return enc.close();
}

// Synthetic Strava-export fixtures shared by tests and the browser e2e check.
import { gzipSync, strToU8, zipSync } from 'fflate';
import { FitBaseType, FitEncoder } from 'fit-file-parser/encoder';

const HEADER = 'Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Max Heart Rate,Relative Effort,Commute,Activity Private Note,Activity Gear,Filename,Athlete Weight,Bike Weight,Elapsed Time,Moving Time,Distance,Max Speed,Average Speed,Elevation Gain,Elevation Loss,Average Heart Rate';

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
  const csv = [
    HEADER,
    `111,"Nov 2, 2026, 8:30:00 PM",Morning Run,Run,"Easy, with a ""quote""",1260,5.01,165,40,false,,,activities/111.gpx,,,1260,1200,5012.5,4.1,4.17,35,30,150.5`,
    `222,"Nov 4, 2026, 9:00:00 PM",Tempo,Run,,1800,6.00,178,80,false,,,activities/222.tcx.gz,,,1800,1750,6000,5.2,3.43,20,20,`,
    `444,"Nov 6, 2026, 7:00:00 PM",Watch run,Run,,1500,,,,false,,,activities/444.fit.gz,,,,,,,,,,`,
    `333,"Nov 5, 2026, 6:00:00 AM",Gym,Weight Training,,3600,0,,,false,,,,,,3600,3600,0,,,0,0,`,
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

# Training Log

My personal running dashboard, built from my Strava history and hosted free on GitHub Pages.

**Live site:** <https://tangkenzee.github.io/training-log/>

It turns a Strava data export into a private training site: where I've run, how my
training is trending, what my plan says I should do next, and a note on every activity.
There's no server and no database. It's a static site plus a few JSON files in this repo.

## What's in it

| Page | What it shows |
| --- | --- |
| **Dashboard** | This week / month / year at a glance, weekly volume, pace trend, monthly comparison with last year, distance mix, training days and personal bests |
| **Heatmap** | Every GPS route layered on a sharp vector map (dark, light, streets or satellite), filterable by sport and year, with a list of places I've run |
| **Activities** | Every activity with its route, stats and automatic feedback. Filter by type, date, distance and feedback, sort by distance, time, pace or climbing, and see totals for whatever is filtered |
| **Plans** | Generates a progressive 5K → marathon plan (about 10% build, cut-back weeks, taper). Every workout is editable, and each run is checked against the plan for that day |
| **Year in review** | A Strava-Wrapped-style recap: totals and fun equivalents, all routes drawn together, a calendar heatmap, streaks, monthly bars, time-of-day rhythm, highlights, favourite spots and laps, go-to routes, countries and states run in, the year against last year, and a downloadable poster |
| **Settings** | Import a newer export, save to the repo, regenerate feedback |

**Automatic feedback** is rule-based (no AI service). It covers personal records and milestones, pace against similar runs, heart-rate efficiency, mileage spikes, easy days run too hard, plan adherence and suspected GPS glitches.

## How data gets in

```
Strava "Download your data" zip
  └─ dropped into Settings → Import (parsed in the browser: GPX, TCX, FIT; gzipped or not)
       └─ "Save to repo" encrypts everything and commits public/data/vault.json
            └─ GitHub Action runs the tests, builds and deploys to Pages (about 2 min)
```

- Only activity summaries and simplified routes are kept, encrypted before they're saved. The archive itself is never uploaded.
- Re-importing a newer export adds new activities and keeps existing ones. Activities are de-duplicated by start time and distance.
- Plans are edited on the site and saved in the same encrypted file.
- Saving from the site uses a fine-grained GitHub token (this repo only, *Contents* and *Actions* read & write). It's stored only in the browser.

**Coming later:** automatic syncing through intervals.icu once I switch to a Coros watch.
The code is already here (`scripts/sync.mjs`, `scripts/sources/`). The setup steps and trade-offs are tracked in
[#1](https://github.com/tangkenzee/training-log/issues/1).

**Privacy:** my data is **encrypted** in this repo (`public/data/vault.json`, AES-256-GCM with a key derived
from a passphrase via PBKDF2). Visitors and friends only see the "use your own Strava data" page. I unlock my view
once per device at `#/unlock`. Saves from the site (imports, plans) are re-encrypted in the browser before
they're committed. A scheduled sync can update the data only if the repo secret `DATA_PASSPHRASE` is set.

## Friends can use it too

Anyone can open **[/#/start](https://tangkenzee.github.io/training-log/#/start)** (or the link in the footer),
request their own Strava export and drop the zip in. It's built for non-technical people:

- Their data is processed and stored **only in their own browser** (IndexedDB). Nothing reaches this repo.
- They can update it by dropping in a newer export, back it up or move it between devices, or delete it.
- New features can be tried on my view first. `src/features.js` controls what friends see
  (set `friends: false` on a feature to keep it to my view while testing).

## Under the hood

- **Vite** + vanilla JavaScript modules and hash routing. No framework.
- **Chart.js** for charts, **Leaflet** + **MapLibre GL** for the heatmap.
- **fflate** and **fit-file-parser** to read the export in the browser.
- **IndexedDB** for friends' data.
- **GitHub Actions** for tests, the optional scheduled sync, build and Pages deploy.
- Country and state lookups are **offline**: simplified Natural Earth boundaries ship with the site
  (`public/geo`, built once by `scripts/build-geo.mjs`), so locations are never sent to a geocoding service.

```
src/
  main.js            router, nav, banners
  features.js        feature flags (owner vs friends)
  store.js           loading/saving data (encrypted repo file or the browser)
  views/             one file per page
  lib/               pure logic: stats, feedback, plans, filters, review, places, geo, archive parsing
scripts/             sync, demo data, boundary-data builder
public/data/         my activities, plans and metadata, encrypted (vault.json)
public/geo/          offline country / state boundaries
test/                node --test suites (run in CI before every deploy)
```

## Running it locally

```bash
npm install
npm run dev     # http://localhost:5173
```

```bash
npm test
```

```bash
npm run build
```

`npm run demo` writes synthetic demo data if you want to work without real activities.

## Credits

Base maps © [OpenFreeMap](https://openfreemap.org) / © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors;
satellite imagery © Esri. Boundaries from [Natural Earth](https://www.naturalearthdata.com) (public domain).
Activity data from my Strava export.

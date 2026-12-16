# Training Log verification map

The maintained list of what a person can do in Training Log and how to prove each thing works. Read this, then open the feature file for the area you changed. Each feature names the journey in `scripts/verify/verify.mjs` that drives it.

## Baseline preconditions

- `node scripts/verify/verify.mjs --doctor` passes (current build, browser starts).
- Every journey starts from an empty browser profile at `http://127.0.0.1:<port>/training-log/`.
- Demo data comes from `public/demo/` and the "Try it with sample data" button (`.lp-demo`). Import tests use files generated from `test/fixtures.mjs`.

## Driving conventions

- Phone viewport for import, sharing and offline use. Desktop for the dashboard, heatmap and goals.
- Use ids and `data-*` attributes. Routes are hashes: `#/`, `#/map`, `#/activities`, `#/review`, `#/help`, `#/settings`, `#/about`, `#/start`.
- Assert what the person sees, plus the saved result where there is one (a reload, or the fake Drive file).

## Proof and skip reporting

- A screenshot of the end state for every journey, in `verify-artifacts/<run>/`.
- Report what couldn't be checked (real Google, real tiles, a real phone install) rather than counting it as verified.

## Features

- [Getting started and importing](./import.md): landing page, no-account mode, Strava zip, watch files. Journeys `landing`, `import`.
- [Dashboard](./dashboard.md): stat tiles, yearly goal, races, predictions, shoes, stale-data nudge. Journeys `demo`, `goal`, `import`.
- [Heatmap](./heatmap.md): routes on a map, basemaps. Journey `heatmap`.
- [Year in review](./year-in-review.md): recap, fun facts, sharing the poster. Journeys `demo`, `share`.
- [Google sync](./sync.md): sign in, save to Drive, a second device, sign out. Journey `sync`.
- [Offline and install](./offline.md): service worker, opening without a connection. Journey `offline`.

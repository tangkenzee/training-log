---
name: verify-training-log
description: Drive the Training Log web app (static Vite site) in a real browser and prove a change works the way a user would see it. Use after any change to src/, index.html, public/ or the styles, before saying it's done, and when asked to check, test or screenshot the app.
---

# Verify Training Log

Training Log is a static site. People reach it in a browser (phone first), add a Strava export or watch files, and their data stays in IndexedDB and, if they sign in, one file in their own Google Drive. There is no server to start: verification builds `dist/` and serves it at `/training-log/`, the same path GitHub Pages uses.

## Launch

```bash
npm run verify                                  # build, then drive every journey
node scripts/verify/verify.mjs import goal      # just these journeys (needs a current build)
node scripts/verify/verify.mjs --list           # journey names
```

The script starts its own server on a free port, launches Chromium, and stops both when it ends. Ready means a journey's first selector is on screen, which the script waits for. Every run starts from an empty browser profile.

## Doctor

```bash
node scripts/verify/verify.mjs --doctor
```

Checks that `dist/` is newer than `src/`, `public/` and `index.html`, and that a browser starts. A stale build would "pass" against old code, so the runner refuses to drive one.

## Drive

Journeys live in `scripts/verify/verify.mjs` under `journeys`, one async function each. Feature recipes, with the user path, selectors and proof for each one, are in [`features/README.md`](features/README.md). To prove a new behaviour, add an assertion to the matching journey, or add a journey with one feature file to go with it.

- Google sign-in, the Drive API and map tiles are faked inside the browser context. No account or network is needed, and nothing real is written.
- Test files (a Strava export zip, a .fit file and a broken file) are generated from `test/fixtures.mjs` on each run.
- Prefer stable handles: ids (`#file`, `#tracks`, `#poster-share`), `data-*` attributes (`data-act`, `data-group`, `data-goal`, `data-gear`) and route hashes. Not text positions.
- Phone first: use `PHONE` (iPhone 13) for anything a person would do on the go, `DESKTOP` otherwise.

## Evidence

Each run writes to `verify-artifacts/<timestamp>/`: one screenshot per step (`<journey>--<step>.png`) and `report.json` with pass/fail, time and error per journey. The folder is git-ignored and is never deleted by the runner. Page errors and Content Security Policy violations fail the journey even if every assertion passed.

Proof standards:
- Go through the real user path: buttons, file inputs, routes. Never call app functions from `page.evaluate`.
- Check the result the user sees and the stored side effect (what was saved to "Drive", what survives a reload).
- Look at the screenshots for layout problems. Assertions can't see overlap or clipping.

## Cleanup

Nothing to clean up: the server and browser belong to the run and close with it, and each journey's profile is thrown away. Delete old `verify-artifacts/` folders by hand when you don't need them.

## Gotchas

- `npm test` covers logic. It doesn't open a browser, so UI changes also need `npm run verify`.
- Real Google sign-in, real map tiles and installing on a real phone can't be faked. Say so when a change touches them.
- The service worker only runs in the `offline` journey (`{ sw: true }`). Everywhere else it is blocked, so a cached old build can't hide a change.

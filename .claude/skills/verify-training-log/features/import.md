# Getting started and importing

A first-time visitor understands what the site is, picks how to save (Google, no account, or the demo), and adds a Strava export zip or watch files. Activities already there are never doubled.

## Sub-features

- `landing` shows the hero with three ways in, and hides the nav until there is data.
- `device` starts without an account and shows the three-step guide.
- `zip` reads a Strava export zip: activities, routes, shoes (`Activity Gear`) and temperature.
- `persist` keeps everything after a reload (IndexedDB).
- `watch-files` adds .fit, .gpx and .tcx files from Settings, several at once, and reports files it couldn't read.
- `dedupe` skips a watch file that is already there from Strava (same start time and distance).

## How to get to it (user POV)

- Open the site with no data: you land on `#/start`.
- Press "Use it without an account", then drop the zip on step 3 or tap to choose it.
- Settings, "Add activity files".

## Driving it with verify.mjs

Preconditions: empty profile, phone viewport.

- **Landing.** Open the base URL. `.lp-hero`, `.lp-google`, `.lp-demo` and `[data-act=device]` are visible and `#nav` is hidden.
- **No account.** Click `[data-act=device]`. The file input `#file` is on the page.
- **Zip.** `setInputFiles('#file', export_123.zip)`. The dashboard (`.tiles`) shows "4 activities", the stale nudge `.stale` and the shoe "Pegasus 40, blue" in `.gear-card`.
- **Persist.** Reload. Still "4 activities".
- **Watch files.** On `#/settings`, `setInputFiles('#tracks', [watch-run.fit, junk.fit])`. The toast says "Added 1 activity. 1 file couldn’t be read."
- **Proof.** `import--imported-phone.png`, `import--watch-files.png`.

## Gotchas

- The fixture export is from November 2026, so the stale nudge always shows. That is expected.
- Settings redraws after an import, so results show in a toast (`.toast`), not in the status line.

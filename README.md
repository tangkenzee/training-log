# Training Log

A personal training dashboard, hosted free on GitHub Pages. It pulls your activities from
a **Strava export** (free), **intervals.icu**, or the **Strava API** and gives you:

- **Heatmap** of every GPS route you've recorded, filterable by sport and year
- **Stats & charts**: weekly and monthly volume, pace trend, distance distribution, training days, personal bests
- **Training plans**: generate a progressive plan for a 5K/10K/half/marathon, edit any workout, and track completion
- **Automatic feedback** on every new activity: PRs, pace vs. similar runs, aerobic efficiency, mileage spikes, plan adherence, streaks and milestones

Until you connect an account, the site shows synthetic demo data.

## How it works

```
Strava export zip ─► parsed in your browser ─► committed to public/data/
GitHub Action (every 2 h, or "Sync now")
  └─ scripts/sync.mjs ── intervals.icu / Strava API ──► new activities
       ├─ generates feedback for each new activity (src/lib/feedback.js)
       ├─ commits public/data/*.json
       └─ builds the site and deploys it to GitHub Pages
Browser
  └─ static site reads public/data/*.json
       └─ plan edits are committed back via the GitHub API (your token, stored in your browser)
```

No server and no database. Your API credentials live only in GitHub Actions secrets.

> **Privacy:** GitHub Pages sites are public, even when the repo is private, and this site
> publishes your full GPS routes, including where they start and end. Anyone with the URL
> can see where you run. The page is marked `noindex`, but treat the URL as public.

## 1. Deploy

1. Create a new GitHub repository (for example `training-log`) and push this code to `main`.
2. In the repo, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. The **Sync & deploy** workflow runs on push. Your site will be at
   `https://<your-username>.github.io/<repo>/`.

## 2. Get your data in

Three ways. They can be combined: activities are de-duplicated by start time, so an imported
history and a live source merge cleanly.

### Option A: Import your Strava export (free, any device)

1. On strava.com go to **Settings → My Account → Download or Delete Your Account → Request your archive**.
   Strava emails you a zip, usually within a few hours.
2. On the site, open **Settings → Import Strava export** and choose the zip. It's parsed **in your browser**
   (GPX, TCX and FIT, gzipped or not). Only activity summaries and simplified routes are kept; the archive
   itself is never uploaded.
3. Click **Save to repo** in the banner (needs the GitHub token from step 3), or **Download files** and upload
   `activities.json` and `meta.json` to `public/data/` on GitHub.

This is a snapshot. To add newer runs, request a fresh archive and import it again; existing activities are kept.

### Option B: intervals.icu (free, automatic)

Best if your watch syncs to intervals.icu **directly** (Coros, Garmin, Polar, Suunto, Wahoo, or uploads).

1. In intervals.icu, connect your watch account, then go to **Settings → Developer Settings** and copy your **API key**.
2. Add the repo secret `INTERVALS_API_KEY` (and optionally `INTERVALS_ATHLETE_ID`, e.g. `i12345`).

New activities then sync every 2 hours, with feedback.

> ⚠️ intervals.icu **cannot return activities it imported from Strava**: they come back as empty
> stubs because of Strava's API terms. Those are skipped. Use Option A for that history.

### Option C: Strava API (requires a Strava subscription)

Strava limits API applications to subscribers. If you subscribe, create an app at
<https://www.strava.com/settings/api> (Authorization Callback Domain: `localhost`), get a refresh token
with `STRAVA_CLIENT_ID=… STRAVA_CLIENT_SECRET=… npm run auth`, and add the secrets `STRAVA_CLIENT_ID`,
`STRAVA_CLIENT_SECRET` and `STRAVA_REFRESH_TOKEN`. Optionally add `GH_SECRETS_TOKEN` (a fine-grained token
with Secrets read & write) so a rotated refresh token is saved automatically.

## 3. Enable editing from the site (plans and "Sync now")

Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) limited to
**only this repository**, with **Contents: read & write** and **Actions: read & write**. Paste it on
the site's **Settings** page. It's stored only in that browser's localStorage.

Without a token you can still edit plans. **Publish** then downloads `plans.json`; commit it to
`public/data/` yourself.

## Share it with a friend (no setup for them)

Send them **https://<your-username>.github.io/<repo>/#/start**, or they can click *Use this with your own
Strava data* in the footer. The page walks them through requesting their Strava export and dropping in the zip.

- Their data is processed and stored **only in their browser** (IndexedDB). Nothing reaches your repo, and
  you can't see it. Unlike the owner's view, their routes are not published anywhere.
- Updates are manual: they drop in a newer export, and activities they already have are kept.
- Data is per device and browser. **Settings → Download backup** and **Restore a backup** move it between devices.
- **Settings → Switch back / Delete my data** returns that browser to your published data.

## Local development

```bash
npm install
npm run demo   # regenerate demo data
npm run dev    # http://localhost:5173
npm test
```

To sync real data locally, export the same environment variables as the secrets and run `npm run sync`.

## Notes

- GitHub pauses scheduled workflows in repos with no activity for 60 days. The sync's own data
  commits count as activity whenever you have new activities. If it's ever paused, re-enable it
  in the Actions tab.
- **Regenerate feedback** (on the Settings page) recomputes feedback for all activities, for example
  after you add a plan covering past dates.
- Map tiles © OpenStreetMap contributors and © CARTO. Strava data is shown with "Powered by Strava".

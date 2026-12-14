# Training Log

A personal training dashboard, hosted free on GitHub Pages. It pulls your activities from
**Strava** (a free account works) or **intervals.icu** and gives you:

- **Heatmap** of every GPS route you've recorded, filterable by sport and year
- **Stats & charts**: weekly and monthly volume, pace trend, distance distribution, training days, personal bests
- **Training plans**: generate a progressive plan for a 5K/10K/half/marathon, edit any workout, and track completion
- **Automatic feedback** on every new activity: PRs, pace vs. similar runs, aerobic efficiency, mileage spikes, plan adherence, streaks and milestones

Until you connect an account, the site shows synthetic demo data.

## How it works

```
GitHub Action (every 2 h, or "Sync now")
  └─ scripts/sync.mjs ── Strava / intervals.icu API ──► new activities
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

## 2. Connect your data

Pick **one** source. If both are configured, Strava wins, unless you set a repository
*variable* `SYNC_SOURCE=intervals`.

### Option A: Strava (recommended; free account is fine)

The Strava API doesn't need a subscription.

1. Go to <https://www.strava.com/settings/api> and create an application:
   - Website: your Pages URL
   - **Authorization Callback Domain: `localhost`**
2. Note the **Client ID** and **Client Secret**.
3. Get a refresh token with access to your activities. Either:
   - **With Node.js:**
     `STRAVA_CLIENT_ID=… STRAVA_CLIENT_SECRET=… npm run auth`, then follow the prompts, **or**
   - **Manually:**
     1. Open
        `https://www.strava.com/oauth/authorize?client_id=YOUR_ID&response_type=code&redirect_uri=http://localhost/exchange_token&approval_prompt=force&scope=read,activity:read_all`
     2. Click **Authorize**. The browser goes to a `localhost` page that fails to load; that's expected.
        Copy the `code=` value from the address bar.
     3. Run
        `curl -X POST https://www.strava.com/oauth/token -d client_id=YOUR_ID -d client_secret=YOUR_SECRET -d code=THE_CODE -d grant_type=authorization_code`
        and copy `refresh_token` from the response.
4. In the repo, go to **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `STRAVA_CLIENT_ID`
   - `STRAVA_CLIENT_SECRET`
   - `STRAVA_REFRESH_TOKEN`
5. *(Optional, recommended.)* Strava sometimes rotates refresh tokens. To have the workflow save
   the new one automatically, add a secret `GH_SECRETS_TOKEN`: a fine-grained personal access
   token for this repo with **Secrets: read & write**.

Strava's rate limits are 100 requests per 15 minutes and 1,000 per day. A full-history sync uses
1 request per 200 activities, so it's well within limits.

### Option B: intervals.icu

1. In intervals.icu, go to **Settings → Developer Settings** and copy your **API key**. Your athlete
   ID (for example `i12345`) is shown there too.
2. Add the repo secrets `INTERVALS_API_KEY` and (optionally) `INTERVALS_ATHLETE_ID`.

> ⚠️ intervals.icu **cannot return activities it imported from Strava**: they come back as
> empty stubs because of Strava's API terms. This option only works if your watch syncs to
> intervals.icu directly (Garmin, Coros, Polar, Suunto, Wahoo) or you upload files. If
> everything reaches intervals.icu through Strava, use Option A.

Then go to **Actions → Sync & deploy → Run workflow**. The first real sync replaces the demo data.
A demo training plan stays in place until you delete it on the Plans page.

## 3. Enable editing from the site (plans and "Sync now")

Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) limited to
**only this repository**, with **Contents: read & write** and **Actions: read & write**. Paste it on
the site's **Settings** page. It's stored only in that browser's localStorage.

Without a token you can still edit plans. **Publish** then downloads `plans.json`; commit it to
`public/data/` yourself.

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

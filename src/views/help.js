// "How to use": a plain-words guide, mainly for keeping your runs up to date.
import { store, isDemo } from '../store.js';
import { escapeHtml } from '../lib/format.js';
import { canInstall, isInstalled, onInstallChange, promptInstall } from '../lib/install.js';

const STRAVA_EXPORT_URL = 'https://www.strava.com/athlete/delete_your_account';

export function render(el) {
  const where = isDemo()
    ? 'You’re looking at sample data right now. To use your own, pick <b>Use my own Strava data</b> at the top.'
    : store.mode === 'google'
    ? `You’re signed in${store.account?.email ? ` as <b>${escapeHtml(store.account.email)}</b>` : ''}. Everything saves to your Google Drive by itself.`
    : store.mode === 'device'
    ? 'You’re using Training Log <b>without an account</b>, so your runs are kept in this browser only.'
    : 'You haven’t added any runs yet. Start with the steps below.';

  el.innerHTML = `
    <div class="help">
      <div class="page-head"><div><h1>How to use Training Log</h1><div class="muted">${where}</div></div></div>

      <section class="help-main">
        <h2 class="rv-h2">Adding your newest runs</h2>
        <p class="help-lead">Training Log doesn’t connect to Strava directly. Instead, you ask Strava for a copy of your activities and drop that file in here. Do it whenever you want to catch up. Once a month is plenty.</p>
        <ol class="help-steps">
          <li class="card">
            <span class="help-n">1</span>
            <div>
              <h3>Ask Strava for your file</h3>
              <p>Open Strava’s account page <b>in a web browser</b>, on your phone or computer. The Strava app can’t do this part. Sign in if it asks, then press <b>Request Your Archive</b>.</p>
              <a class="btn" href="${STRAVA_EXPORT_URL}" target="_blank" rel="noopener">Open Strava’s account page</a>
              <p class="muted small">The page is called “Download or Delete Your Account”. Don’t worry: requesting your archive <b>doesn’t delete anything</b>. If the button doesn’t work, go to strava.com, then Settings, My Account, and Download or Delete Your Account.</p>
            </div>
          </li>
          <li class="card">
            <span class="help-n">2</span>
            <div>
              <h3>Download the file from Strava’s email</h3>
              <p>Strava emails you a link, usually within a few hours. Tap it to download a file called something like <b>export_12345678.zip</b>.</p>
              <p class="muted small"><b>Don’t open or unzip it.</b> On an iPhone it goes to the Files app, in Downloads. On Android and computers it goes to your Downloads folder.</p>
            </div>
          </li>
          <li class="card">
            <span class="help-n">3</span>
            <div>
              <h3>Add it to Training Log</h3>
              <p>Press the button below, then drop the file in, or tap to choose it from Downloads. It takes a few seconds.</p>
              <a class="btn primary" href="#/start">Add my Strava file</a>
              <p class="muted small">Runs you’ve already added are skipped automatically, so it’s fine to add the whole file every time.</p>
            </div>
          </li>
        </ol>
      </section>

      <section>
        <h2 class="rv-h2">Good to know</h2>
        <div class="help-tips">
          <div class="card"><h3>📱 On another phone or computer</h3><p>Open the site there and press <b>Continue with Google</b> with the same Google account. All your runs appear. No need to add the file again.</p></div>
          <div class="card"><h3>🏁 Counting down to a race</h3><p>On the Dashboard, press <b>Add a race</b>. You’ll see the days left, and your time once it’s done.</p></div>
          <div class="card"><h3>🤓 Want more numbers?</h3><p>Turn on <b>I’m a stat nerd</b> at the top of the Dashboard or Year in review for every chart and table.</p></div>
          <div class="card" id="install"><h3>📲 Put it on your home screen</h3><p data-install-text>On iPhone, open this site in Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>. On Android, tap Chrome’s <b>⋮</b> menu, then <b>Add to Home screen</b>. It opens like an app, even offline.</p><button class="btn primary" data-install hidden>Install app</button></div>
          <div class="card"><h3>🔒 Who can see my runs?</h3><p>Only you. They stay in your browser and in one file in your own Google Drive. <a href="privacy.html">Privacy policy</a></p></div>
        </div>
      </section>

      <section>
        <h2 class="rv-h2">Something not working?</h2>
        <div class="card help-faq">
          ${faq('My newest runs aren’t showing', 'The Strava file is a snapshot from the day you asked for it. Ask Strava for a new one (step 1) and add it again.')}
          ${faq('It says the file isn’t a Strava archive', 'Make sure you picked the <b>.zip</b> file from Strava’s email, and that it wasn’t unzipped. If your phone unzipped it, download it again from the email.')}
          ${faq('Nothing happens when I press Continue with Google', 'Your browser may be blocking the Google sign-in window. Allow pop-ups for this site and try again.')}
          ${faq('The top bar says “Sync with Google Drive”', 'For safety, Google sign-in only lasts for one visit. Press it and anything new saves to your Google Drive. Nothing is lost in the meantime.')}
          ${faq('The top bar says “Saved on this device only”', 'You’re using it without an account, so other devices can’t see your runs. To fix that, go to Settings and press <b>Sign in with Google</b>. Your runs move across.')}
          ${faq('How do I set a yearly goal?', 'On the Dashboard, press <b>Set a goal</b> under “so far this year”. Each sport gets its own goal. The line on the bar shows where you’d be if you spread the distance evenly over the year.')}
          ${faq('Where do the race predictions come from?', 'Your fastest runs from the last 12 weeks, stretched to other distances with a formula runners have used since the 1970s. Open <b>How is this worked out?</b> under the predictions on the Dashboard for details.')}
          ${faq('I have a Coros or Garmin watch', 'If it syncs to Strava, nothing changes: keep adding your Strava file. To add a run straight from the watch, export it from the watch’s app as a <b>.fit</b>, <b>.gpx</b> or <b>.tcx</b> file, then in Settings press <b>Add activity files</b>. You can pick several at once, and runs that are already here from Strava aren’t doubled.')}
          ${faq('My shoes aren’t on the Dashboard', 'Shoes come from the gear you pick for each activity on Strava. If you added your file before shoes were supported, add it again (it only takes a few seconds and nothing is doubled). Press <b>Edit</b> on a shoe to change when it should be replaced, or to retire it.')}
          ${faq('I want to start again or remove everything', 'Go to Settings and press <b>Delete my data</b>. If you’re signed in, it also deletes the Training Log file from your Google Drive.')}
        </div>
      </section>
    </div>`;

  const card = el.querySelector('#install'), btn = card.querySelector('[data-install]');
  const sync = () => {
    if (isInstalled()) { card.querySelector('[data-install-text]').textContent = 'You’re using the app version. Nice.'; btn.hidden = true; return; }
    btn.hidden = !canInstall();
  };
  btn.addEventListener('click', () => promptInstall().then(sync));
  sync();
  return onInstallChange(sync);
}

const faq = (q, a) => `<details><summary>${q}</summary><p>${a}</p></details>`;

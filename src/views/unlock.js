// The owner's data is encrypted in the repo; this page unlocks it on this device.
import { unlock } from '../store.js';

export function render(el) {
  el.innerHTML = `
    <div class="start unlock">
      <h1>Unlock your training</h1>
      <p class="lead muted">Your training data is encrypted, so only someone with the passphrase can see it. You only need to unlock once on each device.</p>
      <form class="card stack" id="unlock" style="gap:12px">
        <label class="field">Passphrase<input type="password" name="pass" autocomplete="current-password" required autofocus /></label>
        <div class="row"><button class="btn primary">Unlock</button><span id="u-status" class="small muted" role="status"></span></div>
      </form>
      <p class="muted small">Not the owner? <a href="#/start">Use this with your own Strava data</a> instead.</p>
    </div>`;
  const form = el.querySelector('#unlock');
  const status = el.querySelector('#u-status');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button');
    btn.disabled = true;
    status.textContent = 'Unlocking…';
    try {
      await unlock(form.pass.value);
      location.hash = '#/';
    } catch (err) {
      status.textContent = err.name === 'WrongPassphrase' ? '✗ That passphrase doesn’t match.' : `✗ ${err.message}`;
      form.pass.select();
    } finally {
      btn.disabled = false;
    }
  });
}

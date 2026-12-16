// Display preferences, kept per browser.
const NERD_KEY = 'tl.nerd';

/** Stat nerd mode: show every chart, table and extra number. Off by default. */
export const isNerd = () => localStorage.getItem(NERD_KEY) === '1';

export function setNerd(on) {
  localStorage.setItem(NERD_KEY, on ? '1' : '0');
  applyPrefs();
}

/** Mirror preferences onto <body> so CSS can show or hide the extra detail. */
export function applyPrefs() {
  document.body.classList.toggle('nerd', isNerd());
  const t = getTheme();
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}

const THEME_KEY = 'tl.theme';
export const THEMES = { auto: 'Match my device', light: 'Light', dark: 'Dark' };
/** Colour theme: follow the device, or always light or dark. */
export const getTheme = () => (THEMES[localStorage.getItem(THEME_KEY)] ? localStorage.getItem(THEME_KEY) : 'auto');
export function setTheme(t) {
  localStorage.setItem(THEME_KEY, THEMES[t] ? t : 'auto');
  applyPrefs();
}

/** A labelled on/off switch for stat nerd mode. Bind it with bindNerdSwitch. */
/** Without a note it's the compact version that sits in a page header. */
export function nerdSwitchHtml(note = '') {
  return `<label class="nerd-switch${note ? '' : ' compact'}" title="Show every chart, table and extra number">
    <input type="checkbox" role="switch" data-nerd ${isNerd() ? 'checked' : ''} />
    <span class="nerd-track" aria-hidden="true"></span>
    <span><b>I’m a stat nerd 🤓</b>${note ? `<span class="muted small">${note}</span>` : ''}</span>
  </label>`;
}

export function bindNerdSwitch(root) {
  root.querySelectorAll('[data-nerd]').forEach((box) => box.addEventListener('change', () => {
    setNerd(box.checked);
    document.querySelectorAll('[data-nerd]').forEach((other) => { other.checked = box.checked; });
  }));
}

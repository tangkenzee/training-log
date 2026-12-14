export const km = (m) => m / 1000;

export function fmtKm(m, digits = 1) {
  return `${(m / 1000).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })} km`;
}

/** seconds per km → "5:12 /km" */
export function fmtPace(secPerKm, unit = true) {
  if (!isFinite(secPerKm) || secPerKm <= 0) return '–';
  let m = Math.floor(secPerKm / 60), s = Math.round(secPerKm % 60);
  if (s === 60) { m += 1; s = 0; }
  return `${m}:${String(s).padStart(2, '0')}${unit ? ' /km' : ''}`;
}

export const paceOf = (a) => (a.distance > 0 ? a.moving_time / (a.distance / 1000) : NaN);

export function fmtDuration(sec) {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s).padStart(2, '0')}s`;
}

export function fmtNum(n, digits = 0) {
  return n.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function fmtDate(day, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}

export const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

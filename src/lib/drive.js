// Google sign-in + Google Drive storage, entirely in the browser (no server).
//
// - Sign-in uses Google Identity Services' token flow: a popup asks once for permission, and
//   later visits only flash the popup (it needs a click, because browsers block popups otherwise).
// - Scope `drive.file` lets the site see ONLY files it created itself, never the rest of the
//   person's Drive. Google classes it as non-sensitive, so no app verification is needed.
// - Each person's data is one JSON file in their own Drive. The site owner can't see it.
import { GOOGLE_CLIENT_ID } from '../config.js';

export const FILE_NAME = 'Training Log data.json';
const SCOPES = 'https://www.googleapis.com/auth/drive.file openid email profile';
const TOKEN_KEY = 'tl.gtoken'; // sessionStorage: { token, exp } — gone when the browser closes
const API = 'https://www.googleapis.com';

export const googleConfigured = () => !!GOOGLE_CLIENT_ID;

let gisPromise = null;
function loadGis() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  gisPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { gisPromise = null; reject(new Error("Couldn't load Google sign-in. Check your connection or content blocker.")); };
    document.head.append(s);
  });
  return gisPromise;
}

/** Start loading Google's script early so the popup opens straight from the click. */
export const preloadGoogle = () => (googleConfigured() ? loadGis().catch(() => {}) : null);

export function currentToken() {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    return t && t.exp > Date.now() + 60_000 ? t.token : null;
  } catch { return null; }
}

/**
 * Get an access token. Must be called from a click (it may open Google's popup).
 * @param hint  email of the account to use, so returning users don't have to pick again
 */
export async function requestToken({ hint, consent = false } = {}) {
  if (!googleConfigured()) throw new Error("Google sign-in isn't set up on this site yet.");
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPES,
      login_hint: hint,
      callback: (r) => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, 'https://www.googleapis.com/auth/drive.file')) {
          return reject(new Error('Please tick “See, edit, create and delete only the specific Google Drive files you use with this app” so your data can be saved.'));
        }
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 }));
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e?.type === 'popup_closed' ? 'Sign-in was cancelled.' : e?.message || 'Sign-in failed.')),
    });
    client.requestAccessToken({ prompt: consent ? 'consent' : '' });
  });
}

export function forgetToken() {
  const t = currentToken();
  sessionStorage.removeItem(TOKEN_KEY);
  if (t && globalThis.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t, () => {});
}

async function call(token, path, opts = {}) {
  const res = await fetch(path.startsWith('http') ? path : API + path, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
  if (res.status === 401) { sessionStorage.removeItem(TOKEN_KEY); throw Object.assign(new Error('Your Google sign-in expired.'), { expired: true }); }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`Google Drive: ${body.error?.message || res.statusText} (${res.status})`);
  }
  return res.status === 204 ? null : res;
}

export async function userInfo(token) {
  const u = await (await call(token, '/oauth2/v3/userinfo')).json();
  return { email: u.email, name: u.name || u.email, picture: u.picture || '' };
}

/** The data file's id + last change, or null if this person has none yet. */
export async function findFile(token, knownId) {
  if (knownId) {
    try {
      const f = await (await call(token, `/drive/v3/files/${knownId}?fields=id,modifiedTime,trashed`)).json();
      if (!f.trashed) return f;
    } catch (e) { if (e.expired) throw e; /* deleted: search by name */ }
  }
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const r = await (await call(token, `/drive/v3/files?q=${q}&spaces=drive&orderBy=modifiedTime desc&fields=files(id,modifiedTime)`)).json();
  return r.files?.[0] || null;
}

export async function download(token, id) {
  return (await call(token, `/drive/v3/files/${id}?alt=media`)).json();
}

/** Create or overwrite the data file. Returns { id, modifiedTime }. */
export async function upload(token, data, id) {
  const body = JSON.stringify(data);
  if (id) {
    return (await call(token, `/upload/drive/v3/files/${id}?uploadType=media&fields=id,modifiedTime`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body })).json();
  }
  const boundary = 'tl' + Math.random().toString(36).slice(2);
  const meta = { name: FILE_NAME, mimeType: 'application/json', description: 'Your activities, training plans and feedback from Training Log. Keep this file to keep your data.' };
  const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  return (await call(token, `/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart })).json();
}

export async function removeFile(token, id) {
  await call(token, `/drive/v3/files/${id}`, { method: 'DELETE' });
}

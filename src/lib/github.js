// Minimal GitHub REST client used from the browser to commit plan changes and
// trigger a sync. The token lives only in this browser's localStorage.
const KEY = 'tl.github';

export function detectRepo() {
  const host = location.hostname;
  if (host.endsWith('.github.io')) {
    const owner = host.replace('.github.io', '');
    const first = location.pathname.split('/').filter(Boolean)[0];
    return { owner, repo: first || host };
  }
  return { owner: '', repo: '' };
}

export function getSettings() {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  const auto = detectRepo();
  return { owner: saved.owner || auto.owner, repo: saved.repo || auto.repo, branch: saved.branch || 'main', token: saved.token || '' };
}
export const saveSettings = (s) => localStorage.setItem(KEY, JSON.stringify(s));
export const isConfigured = (s = getSettings()) => !!(s.owner && s.repo && s.token);

async function gh(path, opts = {}) {
  const s = getSettings();
  const res = await fetch(`https://api.github.com/repos/${s.owner}/${s.repo}${path}`, {
    ...opts,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${s.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`GitHub ${res.status}: ${body.message || res.statusText}`);
  }
  return res.status === 204 ? null : res.json();
}

/** UTF-8 → base64, in chunks: spreading a multi-MB byte array into one call overflows the stack. */
export function b64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function commitFile(path, content, message) {
  const s = getSettings();
  let sha;
  try {
    sha = (await gh(`/contents/${path}?ref=${s.branch}`)).sha;
  } catch (e) {
    if (!String(e.message).includes('404')) throw e;
  }
  return gh(`/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message, content: b64(content), sha, branch: s.branch }) });
}

/** Delete a file if it exists (no error if it's already gone). */
export async function deleteFile(path, message) {
  const s = getSettings();
  let sha;
  try {
    sha = (await gh(`/contents/${path}?ref=${s.branch}`)).sha;
  } catch (e) {
    if (String(e.message).includes('404')) return null;
    throw e;
  }
  return gh(`/contents/${path}`, { method: 'DELETE', body: JSON.stringify({ message, sha, branch: s.branch }) });
}

export const triggerSync = (inputs = {}) =>
  gh(`/actions/workflows/deploy.yml/dispatches`, { method: 'POST', body: JSON.stringify({ ref: getSettings().branch, inputs }) });

export async function latestRun() {
  const r = await gh(`/actions/workflows/deploy.yml/runs?per_page=1`);
  return r.workflow_runs?.[0] || null;
}

export const testAccess = () => gh('');

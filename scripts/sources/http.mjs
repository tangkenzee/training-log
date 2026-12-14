export class RateLimitError extends Error {}

export async function getJson(url, headers = {}, { retries = 2 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { Accept: 'application/json', ...headers } });
    if (res.status === 429) throw new RateLimitError(`Rate limited by ${new URL(url).host}`);
    if (res.ok) return res.json();
    if (res.status >= 500 && attempt < retries) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    const body = await res.text().catch(() => '');
    const err = new Error(`GET ${new URL(url).pathname} → ${res.status} ${res.statusText} ${body.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
}

/** Keep at most `max` points, always including the last one. */
export function downsample(points, max = 500) {
  if (points.length <= max) return points;
  const step = Math.ceil(points.length / max);
  const out = points.filter((_, i) => i % step === 0);
  if (out[out.length - 1] !== points[points.length - 1]) out.push(points[points.length - 1]);
  return out;
}

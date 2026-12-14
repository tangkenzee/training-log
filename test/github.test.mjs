import { test } from 'node:test';
import assert from 'node:assert/strict';

// github.js reads `location` only inside functions, so importing it in Node is safe.
const { b64 } = await import('../src/lib/github.js');

test('base64 encodes multi-MB UTF-8 without overflowing the stack', () => {
  const big = JSON.stringify({ activities: Array.from({ length: 3000 }, (_, i) => ({ id: String(i), name: `Run ${i} 🏃 café`, polyline: 'abc'.repeat(300) })) });
  assert.ok(big.length > 2_000_000);
  const enc = b64(big);
  assert.equal(Buffer.from(enc, 'base64').toString('utf8'), big);
});

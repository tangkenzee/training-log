import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seal, open, openWithPassphrase, deriveKey, exportKey, importKey, newSalt, WrongPassphrase } from '../src/lib/vault.js';

const payload = { activities: [{ id: '1', name: 'Morning Run', polyline: 'abc'.repeat(1000) }], meta: { source: 'strava-archive' }, plans: [] };

test('vault: round trip with the passphrase, and the file holds no readable data', async () => {
  const salt = newSalt();
  const key = await deriveKey('correct horse battery', salt, 1000);
  const v = await seal(payload, key, salt, 1000);
  const text = JSON.stringify(v);
  assert.ok(!text.includes('Morning Run') && !text.includes('strava'), 'ciphertext only');
  assert.deepEqual(await open(v, key), payload);
  assert.deepEqual((await openWithPassphrase(v, 'correct horse battery')).payload, payload);
});

test('vault: wrong passphrase and tampering are rejected', async () => {
  const salt = newSalt();
  const key = await deriveKey('correct horse battery', salt, 1000);
  const v = await seal(payload, key, salt, 1000);
  await assert.rejects(openWithPassphrase(v, 'wrong horse battery'), WrongPassphrase);
  const bytes = Uint8Array.from(atob(v.data), (c) => c.charCodeAt(0));
  bytes[10] ^= 1;
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  await assert.rejects(open({ ...v, data: btoa(bin) }, key), WrongPassphrase);
});

test('vault: a remembered (exported) key opens it, and each save uses a fresh IV', async () => {
  const salt = newSalt();
  const key = await deriveKey('pass phrase here', salt, 1000);
  const again = await importKey(await exportKey(key));
  const a = await seal(payload, key, salt, 1000), b = await seal(payload, again, salt, 1000);
  assert.notEqual(a.iv, b.iv);
  assert.deepEqual(await open(b, key), payload);
  assert.equal(a.kdf.salt, salt);
});

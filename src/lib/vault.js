// Passphrase encryption for the owner's data, so the public repo and site hold only ciphertext.
//
//   public/data/vault.json = { v, kdf: { name, hash, iterations, salt }, iv, data }
//   data = AES-256-GCM( gzip( JSON { activities, meta, plans } ) )
//
// The key comes from the passphrase via PBKDF2-SHA-256. Only the Web Crypto API is used
// (built into browsers and Node 20+), so the same code runs on the site and in the GitHub Action.
// Without the passphrase the file is unreadable; AES-GCM also detects any tampering.

export const VAULT_FILE = 'vault.json';
const ITERATIONS = 600_000;
const subtle = () => globalThis.crypto.subtle;

const toB64 = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
const gzip = (b) => pipe(b, new CompressionStream('gzip'));
const gunzip = (b) => pipe(b, new DecompressionStream('gzip'));

export const newSalt = () => toB64(globalThis.crypto.getRandomValues(new Uint8Array(16)));

/** Derive the AES key for a passphrase + salt. Extractable so a device can remember it. */
export async function deriveKey(passphrase, salt, iterations = ITERATIONS) {
  const base = await subtle().importKey('raw', new TextEncoder().encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(salt), iterations }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}
export const exportKey = async (key) => toB64(new Uint8Array(await subtle().exportKey('raw', key)));
export const importKey = (raw) => subtle().importKey('raw', fromB64(raw), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);

/** Encrypt `payload` (any JSON value) with `key`. `salt` is stored so the passphrase can re-derive it. */
export async function seal(payload, key, salt, iterations = ITERATIONS) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plain = await gzip(new TextEncoder().encode(JSON.stringify(payload)));
  const data = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { v: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt }, iv: toB64(iv), data: toB64(data) };
}

/** Decrypt a vault file. Throws WrongPassphrase if the key doesn't fit. */
export async function open(vault, key) {
  if (vault?.v !== 1) throw new Error('Unknown vault format');
  let plain;
  try {
    plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(vault.iv) }, key, fromB64(vault.data));
  } catch {
    throw new WrongPassphrase();
  }
  return JSON.parse(new TextDecoder().decode(await gunzip(new Uint8Array(plain))));
}

export async function openWithPassphrase(vault, passphrase) {
  const key = await deriveKey(passphrase, vault.kdf.salt, vault.kdf.iterations);
  return { key, payload: await open(vault, key) };
}

export class WrongPassphrase extends Error {
  constructor() { super('Wrong passphrase'); this.name = 'WrongPassphrase'; }
}

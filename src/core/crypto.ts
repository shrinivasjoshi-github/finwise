/**
 * Optional password encryption for the Google Drive copy (Web Crypto: PBKDF2 → AES-GCM 256).
 * The password never leaves the device. Lose it and the Drive copy cannot be read.
 */

const MAGIC = new TextEncoder().encode('FWENC1');
const ITERATIONS = 310_000;
const CHECK_TEXT = 'finwise-key-check';

export interface KeyCheck {
  v: 1;
  salt: string;
  check: string;
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function isEncrypted(data: Uint8Array) {
  return data.length > MAGIC.length && MAGIC.every((b, i) => data[i] === b);
}

export async function encryptBytes(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data as BufferSource));
  const out = new Uint8Array(MAGIC.length + iv.length + ct.length);
  out.set(MAGIC, 0);
  out.set(iv, MAGIC.length);
  out.set(ct, MAGIC.length + iv.length);
  return out;
}

export async function decryptBytes(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  if (!isEncrypted(data)) throw new Error('This file is not encrypted');
  const iv = data.slice(MAGIC.length, MAGIC.length + 12);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data.slice(MAGIC.length + 12) as BufferSource));
  } catch {
    throw new Error('Wrong password, or the file is damaged');
  }
}

/** Create the small check file stored next to the data, used to verify a password later. */
export async function createKeyCheck(password: string): Promise<{ check: KeyCheck; key: CryptoKey }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt);
  const check = await encryptBytes(key, new TextEncoder().encode(CHECK_TEXT));
  return { check: { v: 1, salt: b64(salt), check: b64(check) }, key };
}

/** Returns the key if the password is right; throws "Wrong password" otherwise. */
export async function openKeyCheck(check: KeyCheck, password: string): Promise<CryptoKey> {
  const key = await deriveKey(password, unb64(check.salt));
  let text = '';
  try {
    text = new TextDecoder().decode(await decryptBytes(key, unb64(check.check)));
  } catch {
    /* falls through */
  }
  if (text !== CHECK_TEXT) throw new Error('Wrong password');
  return key;
}

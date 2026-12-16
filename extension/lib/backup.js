// Password-protected backups. Same primitives as the vault: PBKDF2-SHA256 -> AES-256-GCM.
// File format (JSON): { app, version: 2, encrypted: true, kdf, iterations, salt, iv, data }

const ITERATIONS = 600000;
const enc = new TextEncoder();
const dec = new TextDecoder();

const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function key(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export const isEncryptedBackup = (o) => !!o && typeof o === 'object' && o.app === 'AuthVault' && o.encrypted === true && !!o.data;

export async function encryptBackup(payload, password, iterations = ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await key(password, salt, iterations);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(JSON.stringify(payload)));
  return {
    app: 'AuthVault', version: 2, encrypted: true, kdf: 'PBKDF2-SHA256', iterations,
    salt: toB64(salt), iv: toB64(iv), data: toB64(new Uint8Array(ct)),
  };
}

export async function decryptBackup(file, password) {
  if (!isEncryptedBackup(file)) throw new Error('This is not an encrypted AuthVault backup.');
  if (file.version !== 2 || file.kdf !== 'PBKDF2-SHA256') throw new Error('Unsupported backup format.');
  const iterations = Number(file.iterations);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 5_000_000) throw new Error('Unsupported backup file.');
  try {
    const k = await key(password, fromB64(file.salt), iterations);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(file.iv) }, k, fromB64(file.data));
    return JSON.parse(dec.decode(pt));
  } catch {
    throw new Error('Incorrect password, or the backup file is damaged.');
  }
}

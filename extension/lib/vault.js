// Storage layer. Accounts live in chrome.storage.local.
// Optionally encrypted with a master password (PBKDF2-SHA256 -> AES-256-GCM).
// While unlocked, the derived key is kept ONLY in chrome.storage.session
// (memory, wiped when the browser closes or after the auto-lock timeout).

const VAULT = 'vault';
const SESSION = 'session';
const SETTINGS = 'settings';
const ITERATIONS = 600000;

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/* ------------------------------- settings ------------------------------- */

export const DEFAULT_SETTINGS = { theme: 'auto', autoLockMin: 5 };

export async function getSettings() {
  const r = await chrome.storage.local.get(SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(r[SETTINGS] || {}) };
}

export async function saveSettings(s) {
  await chrome.storage.local.set({ [SETTINGS]: s });
  // keep a live session in sync with the new timeout
  const r = await chrome.storage.session.get(SESSION);
  if (r[SESSION]) await storeSession(r[SESSION].jwk, s.autoLockMin);
}

/** Re-times a live session (used when an administrator forces an auto-lock timeout). */
export async function applySessionMinutes(minutes) {
  const r = await chrome.storage.session.get(SESSION);
  if (r[SESSION] && r[SESSION].minutes !== minutes) await storeSession(r[SESSION].jwk, minutes);
}

/* -------------------------------- session -------------------------------- */

async function storeSession(jwk, minutes) {
  await chrome.storage.session.set({
    [SESSION]: { jwk, minutes, expires: minutes > 0 ? Date.now() + minutes * 60000 : 0 },
  });
}

async function sessionKey({ touch = false } = {}) {
  const r = await chrome.storage.session.get(SESSION);
  const s = r[SESSION];
  if (!s) return null;
  if (s.expires && Date.now() > s.expires) {
    await chrome.storage.session.remove(SESSION);
    return null;
  }
  if (touch && s.minutes > 0) await storeSession(s.jwk, s.minutes);
  return crypto.subtle.importKey('jwk', s.jwk, 'AES-GCM', true, ['encrypt', 'decrypt']);
}

/* --------------------------------- crypto -------------------------------- */

async function deriveKey(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

async function encryptAccounts(accounts, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(accounts)));
  return { iv: toB64(iv), data: toB64(new Uint8Array(ct)) };
}

async function decryptAccounts(vault, key) {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(vault.iv) }, key, fromB64(vault.data));
    return JSON.parse(dec.decode(pt));
  } catch {
    throw new Error('Incorrect password.');
  }
}

async function readVault() {
  return (await chrome.storage.local.get(VAULT))[VAULT] || null;
}

/* ---------------------------------- API ---------------------------------- */

/** -> { encrypted, unlocked } */
export async function getInfo() {
  const v = await readVault();
  if (!v || !v.encrypted) return { encrypted: false, unlocked: true };
  return { encrypted: true, unlocked: !!(await sessionKey({ touch: true })) };
}

export async function load() {
  const v = await readVault();
  if (!v) return [];
  if (!v.encrypted) return v.accounts || [];
  const key = await sessionKey();
  if (!key) throw new Error('Vault is locked.');
  return decryptAccounts(v, key);
}

export async function save(accounts) {
  const v = await readVault();
  if (v && v.encrypted) {
    const key = await sessionKey({ touch: true });
    if (!key) throw new Error('Vault is locked.');
    await chrome.storage.local.set({ [VAULT]: { ...v, ...(await encryptAccounts(accounts, key)) } });
  } else {
    await chrome.storage.local.set({ [VAULT]: { v: 1, encrypted: false, accounts } });
  }
}

export async function unlock(password, minutes) {
  const v = await readVault();
  if (!v || !v.encrypted) return load();
  const key = await deriveKey(password, fromB64(v.salt), v.iterations);
  const accounts = await decryptAccounts(v, key);
  await storeSession(await crypto.subtle.exportKey('jwk', key), minutes);
  return accounts;
}

export async function lock() {
  await chrome.storage.session.remove(SESSION);
}

async function verifyPassword(password) {
  const v = await readVault();
  if (!v || !v.encrypted) throw new Error('No master password is set.');
  const key = await deriveKey(password, fromB64(v.salt), v.iterations);
  return decryptAccounts(v, key); // throws "Incorrect password."
}

export async function setPassword(password, minutes) {
  const accounts = await load();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt, ITERATIONS);
  await chrome.storage.local.set({
    [VAULT]: {
      v: 1, encrypted: true, kdf: 'PBKDF2-SHA256', iterations: ITERATIONS,
      salt: toB64(salt), ...(await encryptAccounts(accounts, key)),
    },
  });
  await storeSession(await crypto.subtle.exportKey('jwk', key), minutes);
}

export async function changePassword(oldPassword, newPassword, minutes) {
  await verifyPassword(oldPassword);
  await setPassword(newPassword, minutes);
}

export async function removePassword(password) {
  const accounts = await verifyPassword(password);
  await chrome.storage.local.set({ [VAULT]: { v: 1, encrypted: false, accounts } });
  await lock();
}

export async function wipeEverything() {
  await chrome.storage.local.remove(VAULT);
  await lock();
}

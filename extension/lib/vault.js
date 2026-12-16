const chrome = globalThis.browser ?? globalThis.chrome;
import { getPolicy } from './policy.js';
import { autofillPatterns } from './autofill.js';
export const LOCK_ALARM = 'authvault-lock';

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

async function getSettingsInternal() {
  const r = await chrome.storage.local.get(SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(r[SETTINGS] || {}) };
}

async function saveSettingsInternal(s) {
  await chrome.storage.local.set({ [SETTINGS]: s });
  await syncTimeoutInternal();
}

async function activeSession() {
  const { session } = await chrome.storage.session.get(SESSION);
  if (!session) return null;
  if (session.expires && Date.now() >= session.expires) {
    await lockInternal();
    return null;
  }
  return session;
}

async function syncTimeoutInternal() {
  const settings = await getSettingsInternal();
  const minutes = (await getPolicy()).autoLockMinutes ?? settings.autoLockMin;
  const s = await activeSession();
  if (!s || s.minutes === minutes) return;
  const last = s.lastActivity ?? (s.expires ? s.expires - s.minutes * 60000 : 0);
  if (minutes && (!last || last + minutes * 60000 <= Date.now())) return lockInternal();
  await storeSession(s.jwk, minutes, last);
}

async function storeSession(jwk, minutes, lastActivity = Date.now()) {
  const expires = minutes > 0 ? lastActivity + minutes * 60000 : 0;
  await chrome.storage.session.set({ session: { jwk, minutes, expires, lastActivity } });
  if (expires) await chrome.alarms?.create(LOCK_ALARM, { when: expires });
  else await chrome.alarms?.clear(LOCK_ALARM);
}

async function sessionActiveInternal(touch = false) {
  const s = await activeSession();
  if (s && touch) await storeSession(s.jwk, s.minutes);
  return !!s;
}

async function sessionKey() {
  const s = await activeSession();
  return s && crypto.subtle.importKey('jwk', s.jwk, 'AES-GCM', false, ['encrypt', 'decrypt']);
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
async function getInfoInternal() {
  const v = await readVault();
  if (!v || !v.encrypted) return { encrypted: false, unlocked: true };
  return { encrypted: true, unlocked: !!(await sessionKey()) };
}

async function loadInternal() {
  const v = await readVault();
  if (!v) return [];
  if (!v.encrypted) return v.accounts || [];
  const key = await sessionKey();
  if (!key) throw new Error('Vault is locked.');
  return decryptAccounts(v, key);
}

async function saveInternal(accounts) {
  const v = await readVault();
  const policy = await getPolicy();
  if (policy.requireMasterPassword && !v?.encrypted) throw new Error('Set a master password in Settings first.');
  const avPatterns = autofillPatterns(accounts);
  if (v && v.encrypted) {
    const key = await sessionKey();
    if (!key) throw new Error('Vault is locked.');
    await chrome.storage.local.set({ avPatterns, [VAULT]: { ...v, ...(await encryptAccounts(accounts, key)) } });
  } else {
    await chrome.storage.local.set({ avPatterns, [VAULT]: { v: 1, encrypted: false, accounts } });
  }
}

async function unlockInternal(password, minutes) {
  const v = await readVault();
  if (!v || !v.encrypted) return loadInternal();
  const key = await deriveKey(password, fromB64(v.salt), v.iterations);
  const accounts = await decryptAccounts(v, key);
  await storeSession(await crypto.subtle.exportKey('jwk', key), (await getPolicy()).autoLockMinutes ?? minutes);
  return accounts;
}

async function lockInternal() {
  await chrome.storage.session.remove(SESSION);
  await chrome.alarms?.clear(LOCK_ALARM);
}

async function verifyPassword(password) {
  const v = await readVault();
  if (!v || !v.encrypted) throw new Error('No master password is set.');
  const key = await deriveKey(password, fromB64(v.salt), v.iterations);
  return decryptAccounts(v, key); // throws "Incorrect password."
}

async function setPasswordInternal(password, minutes) {
  const accounts = await loadInternal();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt, ITERATIONS);
  await chrome.storage.local.set({
    [VAULT]: {
      v: 1, encrypted: true, kdf: 'PBKDF2-SHA256', iterations: ITERATIONS,
      salt: toB64(salt), ...(await encryptAccounts(accounts, key)),
    },
  });
  await storeSession(await crypto.subtle.exportKey('jwk', key), (await getPolicy()).autoLockMinutes ?? minutes);
}

async function changePasswordInternal(oldPassword, newPassword, minutes) {
  await verifyPassword(oldPassword);
  await setPasswordInternal(newPassword, minutes);
}

async function removePasswordInternal(password) {
  if ((await getPolicy()).requireMasterPassword) throw new Error('Your administrator requires encryption.');
  const accounts = await verifyPassword(password);
  await chrome.storage.local.set({ [VAULT]: { v: 1, encrypted: false, accounts } });
  await lockInternal();
}

async function wipeEverythingInternal() {
  await chrome.storage.session.clear();
  await chrome.storage.local.clear();
  await chrome.alarms?.clearAll();
  const origins = (await chrome.permissions?.getAll())?.origins || [];
  if (origins.length) await chrome.permissions.remove({ origins });
  const scripts = await chrome.scripting?.getRegisteredContentScripts();
  if (scripts?.length) await chrome.scripting.unregisterContentScripts();
}

// A session refresh must never finish after a lock, reset or password change.
// Share this queue across the popup, other extension views and the worker.
function serialized(operation) {
  return (...args) => navigator.locks.request('authvault-storage', () => operation(...args));
}

export const getSettings = serialized(getSettingsInternal);
export const saveSettings = serialized(saveSettingsInternal);
export const syncTimeout = serialized(syncTimeoutInternal);
export const sessionActive = serialized(sessionActiveInternal);
export const getInfo = serialized(getInfoInternal);
export const load = serialized(loadInternal);
export const save = serialized(saveInternal);
export const unlock = serialized(unlockInternal);
export const lock = serialized(lockInternal);
export const setPassword = serialized(setPasswordInternal);
export const changePassword = serialized(changePasswordInternal);
export const removePassword = serialized(removePasswordInternal);
export const wipeEverything = serialized(wipeEverythingInternal);

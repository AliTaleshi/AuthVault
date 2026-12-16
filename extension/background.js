const chrome = globalThis.browser ?? globalThis.chrome;
// Service worker: (1) keeps the automatic-fill content script registered for exactly the sites
// the user linked and allowed, (2) answers code requests from that content script.
import * as vault from './lib/vault.js';
import { getPolicy } from './lib/policy.js';
import { resolveCode } from './lib/autofill.js';
import { hostFromUrl } from './lib/domains.js';

export const SCRIPT_ID = 'authvault-autofill';
const FILES = ['content/fill-core.js', 'content/auto.js'];

async function doSync() {
  try { await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] }); } catch { /* not registered */ }
  const policy = await getPolicy();
  if (policy.autofillMode !== 'enabled') return;
  const { avPatterns = [] } = await chrome.storage.local.get('avPatterns');
  const granted = (await chrome.permissions.getAll()).origins || [];
  const matches = avPatterns.filter((p) => !p.includes('*.') && granted.includes(p)); // only sites the user explicitly allowed
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([{
    id: SCRIPT_ID, matches, js: FILES, runAt: 'document_idle', allFrames: false, persistAcrossSessions: true,
  }]);
}

let chain = Promise.resolve();
export function syncContentScripts() {
  chain = chain.then(doSync, doSync).catch(err => console.warn('Cannot update site registrations', err.message));
  return chain;
}

/** Answers a code request. Trusts only what the browser reports (sender), never page-supplied data. */
export async function handleMessage(msg, sender) {
  if (!msg || msg.type !== 'av:code') return null;
  if (!sender || sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return null;
  if (typeof sender.url !== 'string' || !sender.url.startsWith('https://')) return { ok: false, reason: 'insecure' };
  const policy = await getPolicy();
  const host = hostFromUrl(sender.url);
  if (!host || !await chrome.permissions.contains({ origins: ['https://' + host + '/*'] })) return { ok: false, reason: 'denied' };
  let accounts = null;
  try { accounts = await vault.load(); } catch { /* locked */ }
  const r = await resolveCode({ host, accounts, mode: policy.autofillMode });
  return r.ok ? { ok: true, code: r.code, left: r.left } : { ok: false, reason: r.reason };
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((msg, sender, send) => {
    if (!msg || msg.type !== 'av:code') return false;
    handleMessage(msg, sender).then(send, () => send({ ok: false, reason: 'error' }));
    return true;
  });
  chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === vault.LOCK_ALARM) vault.sessionActive();
    if (name === 'authvault-scan') chrome.storage.session.remove('avPendingScan');
  });
  chrome.runtime.onInstalled.addListener(async () => {
    // Remove old broad grants and registrations. Exact sites require fresh consent.
    const { avPatterns = [] } = await chrome.storage.local.get('avPatterns');
    const obsolete = avPatterns.filter(p => p.includes('*.'));
    if (obsolete.length) {
      await chrome.storage.local.set({ avPatterns: avPatterns.filter(p => !obsolete.includes(p)) });
      await chrome.permissions.remove({ origins: obsolete });
    }
    await syncContentScripts();
  });
  chrome.runtime.onStartup.addListener(syncContentScripts);
  chrome.permissions.onAdded.addListener(syncContentScripts);
  chrome.permissions.onRemoved.addListener(syncContentScripts);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'managed') vault.syncTimeout();
    if (area === 'managed' || (area === 'local' && changes.avPatterns)) syncContentScripts();
  });
}

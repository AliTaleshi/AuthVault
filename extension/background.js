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
  const matches = avPatterns.filter((p) => granted.includes(p)); // only sites the user explicitly allowed
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([{
    id: SCRIPT_ID, matches, js: FILES, runAt: 'document_idle', allFrames: true, persistAcrossSessions: true,
  }]);
}

let chain = Promise.resolve();
export function syncContentScripts() {
  chain = chain.then(doSync, doSync).catch(() => {});
  return chain;
}

/** Answers a code request. Trusts only what the browser reports (sender), never page-supplied data. */
export async function handleMessage(msg, sender) {
  if (!msg || msg.type !== 'av:code') return null;
  if (!sender || sender.id !== chrome.runtime.id || !sender.tab) return null;
  if (typeof sender.url !== 'string' || !sender.url.startsWith('https://')) return { ok: false, reason: 'insecure' };
  const policy = await getPolicy();
  let accounts = null;
  try { accounts = await vault.load(); } catch { /* locked */ }
  const r = await resolveCode({ host: hostFromUrl(sender.url), accounts, mode: policy.autofillMode });
  return r.ok ? { ok: true, code: r.code, left: r.left } : { ok: false, reason: r.reason };
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((msg, sender, send) => {
    if (!msg || msg.type !== 'av:code') return false;
    handleMessage(msg, sender).then(send, () => send({ ok: false, reason: 'error' }));
    return true;
  });
  chrome.runtime.onInstalled.addListener(syncContentScripts);
  chrome.runtime.onStartup.addListener(syncContentScripts);
  chrome.permissions.onAdded.addListener(syncContentScripts);
  chrome.permissions.onRemoved.addListener(syncContentScripts);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'managed' || (area === 'local' && changes.avPatterns)) syncContentScripts();
  });
}

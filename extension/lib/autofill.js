// Decision logic for automatic filling. Used by the background service worker (and unit-tested).
// The page only ever receives the 6-8 digit code, never the secret.
import { generateTOTP, secondsRemaining } from './totp.js';
import { matchesAny, originPatterns } from './domains.js';

/** Match patterns for every site of every account that has automatic fill switched on. */
export function autofillPatterns(accounts) {
  const sites = new Set();
  for (const a of accounts || []) if (a && a.autofill && Array.isArray(a.sites)) a.sites.forEach((s) => sites.add(s));
  return originPatterns([...sites]);
}

/**
 * @param {{host:string, accounts:object[]|null, mode:string, now?:number}} o
 * @returns {Promise<{ok:true, code:string, left:number, label:string} | {ok:false, reason:string}>}
 */
export async function resolveCode({ host, accounts, mode, now = Date.now() }) {
  if (mode !== 'enabled') return { ok: false, reason: 'disabled' };
  if (!accounts) return { ok: false, reason: 'locked' };
  if (!host) return { ok: false, reason: 'none' };
  const hits = accounts.filter((a) => a && a.autofill && matchesAny(host, a.sites));
  if (!hits.length) return { ok: false, reason: 'none' };
  // Two accounts on one site (e.g. personal + work): never guess, let the user pick in the popup.
  if (hits.length > 1) return { ok: false, reason: 'ambiguous' };
  const a = hits[0];
  let code;
  try { code = await generateTOTP(a, now); } catch { return { ok: false, reason: 'invalid' }; }
  return { ok: true, code, left: secondsRemaining(a.period || 30, now), label: a.issuer || a.name || '' };
}

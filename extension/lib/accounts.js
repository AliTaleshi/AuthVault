import { base32Decode, normalizeSecret, parseAnyUri } from './totp.js';

// Never restore permissions or site links from imported files.
export function validateAccount(a) {
  if (!a || typeof a.secret !== 'string') throw new Error('Missing secret key.');
  const secret = normalizeSecret(a.secret);
  if (!base32Decode(secret).length || [1, 3, 6].includes(secret.length % 8)) throw new Error('Incomplete Base32 key.');
  const { algorithm = 'SHA1', digits = 6, period = 30 } = a;
  const issuer = a.issuer ?? '', name = a.name ?? '';
  if (typeof issuer !== 'string' || typeof name !== 'string' || !(issuer.trim() || name.trim())) throw new Error('Enter a service or account name.');
  if (!['SHA1', 'SHA256', 'SHA512'].includes(algorithm)) throw new Error('Unsupported algorithm.');
  if (![6, 7, 8].includes(digits)) throw new Error('Invalid digit count.');
  if (!Number.isInteger(period) || period < 5 || period > 300) throw new Error('Period must be 5–300 seconds.');
  return { issuer: issuer.trim(), name: name.trim(), secret, algorithm, digits, period, pinned: a.pinned === true };
}

export function parseAccounts(payload) {
  const arr = typeof payload === 'string'
    ? payload.trim().split(/\r?\n/).filter(line => line.trim()).flatMap(parseAnyUri)
    : Array.isArray(payload) ? payload : payload?.accounts;
  if (!Array.isArray(arr) || !arr.length) throw new Error('No accounts found.');
  return arr.map(validateAccount);
}

export function accountKey(a) {
  return JSON.stringify([a.issuer, a.name, a.secret, a.algorithm ?? 'SHA1', a.digits ?? 6, a.period ?? 30]);
}

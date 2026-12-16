// TOTP (RFC 6238) / HOTP (RFC 4226) helpers + otpauth:// URI handling.
// Pure functions only (no chrome.* APIs) so they can be unit-tested in Node.

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const HASHES = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };

export function normalizeSecret(s) {
  return String(s || '').toUpperCase().replace(/[\s=-]/g, '');
}

export function base32Decode(input) {
  const s = normalizeSecret(input);
  let bits = 0, val = 0;
  const out = [];
  for (const ch of s) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('Secret key contains invalid characters (Base32 expected).');
    val = (val << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((val >>> (bits - 8)) & 255);
      bits -= 8;
      val &= (1 << bits) - 1;
    }
  }
  return new Uint8Array(out);
}

export function base32Encode(bytes) {
  let bits = 0, val = 0, out = '';
  for (const b of bytes) {
    val = (val << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
    val &= (1 << bits) - 1;
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}

async function hmacKey(secret, algorithm) {
  const raw = base32Decode(secret);
  if (!raw.length) throw new Error('Secret key is empty.');
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: HASHES[algorithm] || 'SHA-1' }, false, ['sign']);
}

export async function generateTOTP(acc, nowMs = Date.now()) {
  const period = acc.period || 30;
  const digits = acc.digits || 6;
  const counter = Math.floor(nowMs / 1000 / period);
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setUint32(0, Math.floor(counter / 2 ** 32));
  dv.setUint32(4, counter >>> 0);
  const key = await hmacKey(normalizeSecret(acc.secret), acc.algorithm || 'SHA1');
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
  const off = sig[sig.length - 1] & 15;
  const bin =
    ((sig[off] & 0x7f) << 24) | (sig[off + 1] << 16) | (sig[off + 2] << 8) | sig[off + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

/** "123456" -> "123 456", "12345678" -> "1234 5678" */
export function formatCode(code) {
  if (!code) return '';
  const half = Math.ceil(code.length / 2);
  return code.slice(0, half) + ' ' + code.slice(half);
}

export function secondsRemaining(period = 30, nowMs = Date.now()) {
  return period - ((nowMs / 1000) % period);
}

/* ------------------------------ otpauth:// ------------------------------ */

function decode(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

/** Parse an otpauth://totp/... URI into an account object (without id). */
export function parseOtpauth(uri) {
  uri = String(uri).trim();
  const m = /^otpauth:\/\/([a-z]+)\/([^?]*)\??(.*)$/i.exec(uri);
  if (!m) throw new Error('Not a valid otpauth:// link.');
  const type = m[1].toLowerCase();
  if (type !== 'totp') throw new Error('Only time-based (TOTP) accounts are supported.');
  const label = decode(m[2]);
  const params = new URLSearchParams(m[3]);
  let issuer = params.get('issuer') || '';
  let name = label;
  const ci = label.indexOf(':');
  if (ci >= 0) {
    if (!issuer) issuer = label.slice(0, ci).trim();
    name = label.slice(ci + 1);
  }
  const secret = normalizeSecret(params.get('secret'));
  if (!secret) throw new Error('The link has no secret key.');
  const algorithm = (params.get('algorithm') || 'SHA1').toUpperCase().replace('-', '');
  if (!HASHES[algorithm]) throw new Error('Unsupported algorithm.');
  if (params.has('digits') && ![6, 7, 8].includes(+params.get('digits'))) throw new Error('Unsupported digit count.');
  if (!base32Decode(secret).length) throw new Error('Invalid secret key.');
  const digits = [6, 7, 8].includes(+params.get('digits')) ? +params.get('digits') : 6;
  const period = Number(params.get('period') ?? 30);
  if (!Number.isInteger(period) || period < 5 || period > 300) throw new Error('Invalid period.');
  return { issuer: issuer.trim(), name: name.trim(), secret, algorithm, digits, period };
}

export function buildOtpauth(a) {
  const label = encodeURIComponent((a.issuer ? a.issuer + ':' : '') + a.name).replace(/%3A/gi, ':');
  const p = new URLSearchParams({ secret: a.secret });
  if (a.issuer) p.set('issuer', a.issuer);
  if (a.algorithm && a.algorithm !== 'SHA1') p.set('algorithm', a.algorithm);
  if (a.digits && a.digits !== 6) p.set('digits', String(a.digits));
  if (a.period && a.period !== 30) p.set('period', String(a.period));
  return `otpauth://totp/${label}?${p}`;
}

/* ------------- Google Authenticator "export accounts" QR codes ------------- */

function readVarint(buf, pos) {
  let r = 0, shift = 0;
  for (;;) {
    const b = buf[pos++];
    if (b === undefined || shift > 49) throw new Error('Corrupt migration data.');
    r += (b & 0x7f) * 2 ** shift;
    shift += 7;
    if (!(b & 0x80)) break;
  }
  return [r, pos];
}

function parseFields(buf) {
  const fields = [];
  let pos = 0;
  while (pos < buf.length) {
    let tag;
    [tag, pos] = readVarint(buf, pos);
    if (!Number.isSafeInteger(tag) || tag < 8) throw new Error('Corrupt migration data.');
    const field = Math.floor(tag / 8), wire = tag & 7;
    if (wire === 0) {
      let v; [v, pos] = readVarint(buf, pos);
      fields.push({ field, v });
    } else if (wire === 2) {
      let len; [len, pos] = readVarint(buf, pos);
      if (!Number.isSafeInteger(len) || len > buf.length - pos) throw new Error('Corrupt migration data.');
      fields.push({ field, bytes: buf.subarray(pos, pos + len) });
      pos += len;
    } else if (wire === 1) pos += 8;
    else if (wire === 5) pos += 4;
    else throw new Error('Corrupt migration data.');
    if (pos > buf.length) throw new Error('Truncated migration data.');
  }
  return fields;
}

/** Parse otpauth-migration://offline?data=... into an array of accounts. */
export function parseMigration(uri) {
  const m = /[?&]data=([^&]+)/.exec(uri);
  if (!m) throw new Error('Invalid Google Authenticator export link.');
  const b64 = decode(m[1]).replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const td = new TextDecoder();
  const out = [];
  for (const f of parseFields(bytes)) {
    if (f.field !== 1 || !f.bytes) continue;
    const p = Object.fromEntries(parseFields(f.bytes).map((x) => [x.field, x]));
    if (p[6] && p[6].v === 1) continue; // HOTP not supported
    if (!p[1]?.bytes?.length || (p[2] && !p[2].bytes) || (p[3] && !p[3].bytes)) throw new Error('Invalid migration account.');
    if ((p[4] && ![0,1,2,3].includes(p[4].v)) || (p[5] && ![0,1,2].includes(p[5].v)) ||
        (p[6] && ![0,2].includes(p[6].v))) throw new Error('Unsupported migration settings.');
    let name = p[2] ? td.decode(p[2].bytes) : '';
    let issuer = p[3] ? td.decode(p[3].bytes) : '';
    const ci = name.indexOf(':');
    if (ci >= 0) {
      if (!issuer) issuer = name.slice(0, ci).trim();
      name = name.slice(ci + 1).trim();
    }
    const algorithm = { 2: 'SHA256', 3: 'SHA512' }[p[4] && p[4].v] || 'SHA1';
    const digits = p[5] && p[5].v === 2 ? 8 : 6;
    out.push({ issuer, name, secret: base32Encode(p[1].bytes), algorithm, digits, period: 30 });
  }
  if (!out.length) throw new Error('No time-based accounts found in that export.');
  return out;
}

/** Accepts either kind of link; always returns an array of accounts. */
export function parseAnyUri(text) {
  const t = String(text).trim();
  if (/^otpauth-migration:/i.test(t)) return parseMigration(t);
  if (/^otpauth:/i.test(t)) return [parseOtpauth(t)];
  throw new Error('That does not look like a 2FA setup code.');
}

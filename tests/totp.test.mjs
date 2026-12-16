import assert from 'node:assert/strict';
import {
  generateTOTP, base32Decode, base32Encode, parseOtpauth, buildOtpauth, parseMigration, formatCode,
} from '../extension/lib/totp.js';

const enc = (s) => base32Encode(new TextEncoder().encode(s));

// RFC 6238 Appendix B test vectors (8 digits)
const S1 = enc('12345678901234567890');
const S256 = enc('12345678901234567890123456789012');
const S512 = enc('1234567890123456789012345678901234567890123456789012345678901234');
const vectors = [
  [59, '94287082', '46119246', '90693936'],
  [1111111109, '07081804', '68084774', '25091201'],
  [1111111111, '14050471', '67062674', '99943326'],
  [1234567890, '89005924', '91819424', '93441116'],
  [2000000000, '69279037', '90698825', '38618901'],
  [20000000000, '65353130', '77737706', '47863826'],
];
for (const [t, a, b, c] of vectors) {
  assert.equal(await generateTOTP({ secret: S1, digits: 8, algorithm: 'SHA1' }, t * 1000), a);
  assert.equal(await generateTOTP({ secret: S256, digits: 8, algorithm: 'SHA256' }, t * 1000), b);
  assert.equal(await generateTOTP({ secret: S512, digits: 8, algorithm: 'SHA512' }, t * 1000), c);
}
// 6-digit default
assert.equal(await generateTOTP({ secret: S1 }, 59000), '287082');

// base32 round trip + tolerant decoding
assert.equal(new TextDecoder().decode(base32Decode('gezd gnbv-GY3T QOJQ====')), '1234567890');
for (let n = 0; n < 40; n++) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  assert.deepEqual([...base32Decode(base32Encode(b))], [...b]);
}
assert.throws(() => base32Decode('abc1!'));

// otpauth
const a = parseOtpauth('otpauth://totp/Example%20Co:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Example%20Co&digits=8&period=60&algorithm=SHA256');
assert.deepEqual(a, { issuer: 'Example Co', name: 'alice@example.com', secret: 'JBSWY3DPEHPK3PXP', algorithm: 'SHA256', digits: 8, period: 60 });
assert.deepEqual(parseOtpauth(buildOtpauth(a)), a);
assert.equal(parseOtpauth('otpauth://totp/bob?secret=JBSWY3DPEHPK3PXP').name, 'bob');
assert.throws(() => parseOtpauth('otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP'));
assert.throws(() => parseOtpauth('https://example.com'));

// Google Authenticator migration payload (hand-built protobuf)
function varint(n) { const o = []; while (n > 127) { o.push((n & 127) | 128); n >>>= 7; } o.push(n); return o; }
function field(num, bytes) { return [...varint(num << 3 | 2), ...varint(bytes.length), ...bytes]; }
const te = new TextEncoder();
const param = [
  ...field(1, base32Decode('JBSWY3DPEHPK3PXP')), ...field(2, te.encode('Acme:carol')), ...field(3, te.encode('Acme')),
  ...varint(4 << 3), 1, ...varint(5 << 3), 1, ...varint(6 << 3), 2,
];
const payload = new Uint8Array([...field(1, param), ...varint(2 << 3), 1]);
const uri = 'otpauth-migration://offline?data=' + encodeURIComponent(btoa(String.fromCharCode(...payload)));
assert.deepEqual(parseMigration(uri), [{ issuer: 'Acme', name: 'carol', secret: 'JBSWY3DPEHPK3PXP', algorithm: 'SHA1', digits: 6, period: 30 }]);

assert.equal(formatCode('123456'), '123 456');
assert.equal(formatCode('12345678'), '1234 5678');
console.log('All TOTP tests passed ✔');

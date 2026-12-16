import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { downloadAndVerify } from '../extension/lib/update.js';
import { autofillPatterns } from '../extension/lib/autofill.js';
import { parseSites } from '../extension/lib/domains.js';

const js = readFileSync(new URL('../extension/popup.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../extension/popup.html', import.meta.url), 'utf8');

test('popup exposes auto-fill and update controls', () => {
  for (const id of ['f-autofill', 'f-sites', 'sites-wrap']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(js, /checkForUpdate/);
  assert.match(js, /Check for updates/);
  assert.match(js, /permissions\.request/);
  assert.match(js, /avPatterns/);
});

test('sites become https match patterns only for auto-fill accounts', () => {
  const { sites } = parseSites('github.com, https://x.com/login');
  const pats = autofillPatterns([{ autofill: true, sites }, { autofill: false, sites: ['evil.com'] }]);
  assert.deepEqual(pats.sort(), ['https://*.github.com/*', 'https://*.x.com/*']);
});

test('downloadAndVerify accepts matching hash and rejects tampered files', async () => {
  const data = new TextEncoder().encode('zipbytes');
  const { createHash } = await import('node:crypto');
  const digest = createHash('sha256').update(data).digest('hex');
  const url = 'https://github.com/AliTaleshi/AuthVault/releases/download/v1.3.0/authvault-v1.3.0.zip';
  const ok = async () => ({ ok: true, status: 200, arrayBuffer: async () => data.buffer.slice(0) });
  const r = await downloadAndVerify({ assetUrl: url, digest }, { fetchImpl: ok });
  assert.equal(r.verified, true);
  assert.equal(r.filename, 'authvault-v1.3.0.zip');
  await assert.rejects(downloadAndVerify({ assetUrl: url, digest: '0'.repeat(64) }, { fetchImpl: ok }), /verification/);
  await assert.rejects(downloadAndVerify({ assetUrl: 'https://evil.com/a.zip', digest }, { fetchImpl: ok }), /no downloadable/);
  assert.equal((await downloadAndVerify({ assetUrl: url, digest: '' }, { fetchImpl: ok })).verified, false);
});

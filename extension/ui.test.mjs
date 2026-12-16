import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

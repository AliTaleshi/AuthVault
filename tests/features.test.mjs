import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { parseAccounts } from '../extension/lib/accounts.js';
import { encryptBackup, decryptBackup } from '../extension/lib/backup.js';
import { normalizeSite, originPatterns, hostFromUrl } from '../extension/lib/domains.js';
import { resolveCode } from '../extension/lib/autofill.js';
import { parseMigration, buildOtpauth, parseOtpauth } from '../extension/lib/totp.js';
import { checkForUpdate } from '../extension/lib/update.js';

const item = { name:'Alice', issuer:'Example', secret:'JBSWY3DPEHPK3PXP', period:60, digits:8, algorithm:'SHA256' };
test('transfer preserves parameters and rejects invalid imports as a unit', () => {
  assert.deepEqual(parseOtpauth(buildOtpauth(item)), item);
  const a = parseAccounts([{...item, sites:['example.com'], autofill:true}])[0];
  assert.ok(!a.sites && !a.autofill);
  for (const bad of [{secret:''},{secret:'A'},{secret:null},{period:-4},{digits:5},{algorithm:'MD5'}]) {
    assert.throws(() => parseAccounts([item, {...item, ...bad}]));
  }
  assert.throws(() => parseMigration('otpauth-migration://offline?data=CgkBAgM='));
});
test('encrypted backups authenticate the password and contents', async () => {
  const b = await encryptBackup([item], 'test password', 1000);
  assert.deepEqual(await decryptBackup(b, 'test password'), [item]);
  await assert.rejects(decryptBackup(b, 'wrong'));
  await assert.rejects(decryptBackup({...b, data:b.data.slice(4)}, 'test password'));
  await assert.rejects(decryptBackup({...b, iterations:1e10}, 'test password'));
});
test('auto-fill requires an exact HTTPS host, one match and an unlocked vault', async () => {
  assert.equal(normalizeSite('https://www.Example.com/test'), 'www.example.com');
  assert.equal(normalizeSite('*.example.com'), null);
  assert.equal(hostFromUrl('http://example.com'), '');
  assert.equal(hostFromUrl('https://example.com:8443'), '');
  assert.deepEqual(originPatterns(['example.com']), ['https://example.com/*']);
  const account = {...item, autofill:true, sites:['example.com']};
  const match = {accounts:[account], mode:'enabled', host:'example.com'};
  assert.equal((await resolveCode(match)).ok, true);
  for (const overrides of [{accounts:null},{accounts:[account, account]},{mode:'clickOnly'}, {host:'sub.example.com'}]) {
    assert.equal((await resolveCode({...match,...overrides})).ok, false);
  }
});
test('field matching ignores unrelated, hidden, prefilled and partial inputs', () => {
  const {window} = new JSDOM('<body></body>', {runScripts:'outside-only'});
  window.eval(readFileSync('extension/content/fill-core.js','utf8'));
  const api = window.AuthVaultFill;
  api.layoutCheck = false;
  const fill = html => {
    window.document.body.innerHTML = html;
    return api.fill('123456');
  };
  assert.equal(fill('<input autocomplete="one-time-code">'),1);
  assert.equal(fill('<input name="otp" value="x">'),0);
  assert.equal(fill('<input name="otp" hidden>'),0);
  assert.equal(fill('<input maxlength="1">'.repeat(6)),0);
  assert.equal(fill('<input name="otp" maxlength="1">'.repeat(7)),0);
  assert.equal(fill('<input name="otp" maxlength="1">'.repeat(6)),6);
  window.close();
});
test('update selects Chromium ZIP and honors disabled checks', async () => {
  const asset = 'authvault-v1.4.0.zip';
  const base = 'https://github.com/AliTaleshi/AuthVault/releases/download/v1.4.0/';
  const fetchImpl = async () => ({ok:true,json:async()=>({tag_name:'v1.4.0',assets:
    ['authvault-firefox-v1.4.0.zip',asset].map(name=>({name,browser_download_url:base+name}))})});
  assert.equal((await checkForUpdate({currentVersion:'1.2.0',fetchImpl})).assetUrl, base + asset);
  await assert.rejects(checkForUpdate({channel:'disabled',fetchImpl}), /disabled/);
});

test('background only answers a permitted top-level frame', async () => {
  const account = {...item, autofill:true, sites:['example.com']};
  const policy = {autofillMode:'enabled'};
  let allowed = true;
  globalThis.chrome = {
    runtime:{id:'test'},
    permissions:{contains:async()=>allowed},
    storage:{managed:{get:async()=>policy}, local:{get:async()=>({vault:{accounts:[account]}})}}
  };
  // Each test file has its own process. This file may already have loaded UI dependencies.
  const { handleMessage } = await import('../extension/background.js');
  const ask = (frameId=0) => handleMessage({type:'av:code'}, {id:'test',tab:{},frameId,url:'https://example.com/'});
  assert.equal(await ask(1),null);
  assert.equal((await ask()).ok,true);
  allowed = false;
  assert.equal((await ask()).ok,false);
  allowed = true;
  policy.autofillMode = 'disabled';
  assert.equal((await ask()).ok,false);
});

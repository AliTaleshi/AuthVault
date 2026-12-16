import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

test('popup enforces policies and rolls back a failed save', async t => {
  const {window} = new JSDOM(readFileSync('extension/popup.html','utf8'));
  const $ = selector => window.document.querySelector(selector);
  t.mock.method(globalThis, 'setInterval', () => 0);
  const policy = {allowExport:false, autofillMode:'disabled',updateChannel:'disabled',autoLockMinutes:1};
  const account = { id:'1', name:'Demo', issuer:'Example', secret:'JBSWY3DPEHPK3PXP' };
  const local = {get:async () => ({vault:{accounts:[account]}}), set:async () => { throw new Error('Storage full'); }};
  Object.assign(globalThis, { document:window.document, window, DOMParser:window.DOMParser,
    chrome:{ storage:{local, session:{get:async()=>({})}, managed:{get:async()=>policy}, onChanged:{addListener(){}}},
      runtime:{getManifest:()=>({version:'1.4.0'})} } });
  await import('../extension/popup.js');
  await wait(50);
  assert.ok($('.card'));
  assert.equal($('[title="Export QR"]'), null);
  assert.equal($('[title="Fill code"]'), null);
  $('#btn-settings').click();
  assert.doesNotMatch($('#settings-body').textContent,/Export plaintext|Encrypted backup|Check for updates/);
  $('#settings-back').click();
  $('#btn-add').click();
  $('#f-name').value='Second';
  $('#f-secret').value=account.secret;
  $('#form-submit').click();
  await wait(40);
  assert.match($('#form-error').textContent,/Storage full/);
  $('#form-back').click();
  assert.equal(document.querySelectorAll('.card').length,1);
  window.close();
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

const SECRET = 'JBSWY3DPEHPK3PXP';
const URI = 'otpauth://totp/Example:demo?secret=' + SECRET + '&issuer=Example';

function area(data = {}) {
  return {
    data,
    get: async key => structuredClone(typeof key === 'string' ? (key in data ? { [key]: data[key] } : {}) : data),
    set: async values => { Object.assign(data, structuredClone(values)); },
    remove: async keys => { for (const key of [keys].flat()) delete data[key]; },
  };
}

// Shared modules keep the first chrome object they see, so its storage follows the current test.
let current;
globalThis.chrome = {
  storage: { get local() { return current.local; }, get session() { return current.session; }, managed: area(), onChanged: { addListener() {} } },
  alarms: { create: async () => {}, clear: async () => {} },
  permissions: { getAll: async () => ({ origins: [] }) },
  runtime: { getManifest: () => ({ version: '1.4.0' }) },
};

let opened = 0;
/** Loads a new popup against the same storage, as the browser does each time the popup opens. */
async function openPopup(stores) {
  const { window } = new JSDOM(readFileSync('extension/popup.html', 'utf8'));
  Object.assign(globalThis, { document: window.document, window, DOMParser: window.DOMParser });
  current = stores;
  await import('../extension/popup.js?open=' + ++opened);
  await wait(60);
  return { window, $: selector => window.document.querySelector(selector) };
}

function setup(t, scan) {
  t.mock.method(globalThis, 'setInterval', () => 0);
  return { local: area(), session: area({ avPendingScan: { ts: Date.now(), text: URI, ...scan } }) };
}

const inForm = $ => !$('#view-form').classList.contains('hidden');

test('a scan survives the popup closing and is removed after saving', async t => {
  const stores = setup(t);
  await openPopup(stores); // closed without saving
  assert.ok(stores.session.data.avPendingScan);
  const { $ } = await openPopup(stores);
  assert.ok(inForm($));
  assert.equal($('#f-secret').value, SECRET);
  $('#form-submit').click();
  await wait(60);
  assert.equal(stores.local.data.vault.accounts.length, 1);
  assert.equal(stores.session.data.avPendingScan, undefined);
  const again = await openPopup(stores);
  assert.ok(!inForm(again.$));
  assert.equal(again.window.document.querySelectorAll('.card').length, 1);
});

test('a failed save keeps the scan', async t => {
  const stores = setup(t);
  const { $ } = await openPopup(stores);
  stores.local.set = async () => { throw new Error('Storage full'); };
  $('#form-submit').click();
  await wait(60);
  assert.match($('#form-error').textContent, /Storage full/);
  assert.ok(stores.session.data.avPendingScan);
});

test('Back and Escape discard the scan', async t => {
  for (const cancel of [
    ({ $ }) => $('#form-back').click(),
    ({ window }) => window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })),
  ]) {
    const stores = setup(t);
    const popup = await openPopup(stores);
    cancel(popup);
    await wait(20);
    assert.ok(!inForm(popup.$));
    assert.equal(stores.session.data.avPendingScan, undefined);
    t.mock.restoreAll();
  }
});

test('cancelling an old scan keeps a newer one', async t => {
  const stores = setup(t);
  const { $ } = await openPopup(stores);
  stores.session.data.avPendingScan = { ts: Date.now() + 1, text: URI };
  $('#form-back').click();
  await wait(20);
  assert.ok(stores.session.data.avPendingScan);
});

test('expired and unreadable scans are discarded', async t => {
  for (const scan of [{ ts: Date.now() - 11 * 60 * 1000 }, { text: 'otpauth://totp/broken' }]) {
    const stores = setup(t, scan);
    const { $ } = await openPopup(stores);
    assert.equal($('#f-secret').value, '');
    assert.equal(stores.session.data.avPendingScan, undefined);
    t.mock.restoreAll();
  }
});

test('the scan tab stores the code, stays open and says it is not saved', async () => {
  for (const popupOpens of [true, false]) {
    const { window } = new JSDOM(readFileSync('extension/scan.html', 'utf8'), { runScripts: 'outside-only', url: 'https://scan.test/#upload' });
    const session = area();
    let closed = false;
    window.close = () => { closed = true; };
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.cancelAnimationFrame = () => {};
    let changed;
    window.chrome = { storage: { session, onChanged: { addListener: fn => { changed = fn; } } }, alarms: { create: async () => {} },
      action: { openPopup: async () => { if (!popupOpens) throw new Error('Unsupported'); } } };
    window.eval(readFileSync('extension/scan.js', 'utf8') + '\nwindow.handoff = handoff;');
    await window.handoff(URI);
    await wait(500);
    assert.equal(session.data.avPendingScan.text, URI);
    assert.equal(closed, false);
    assert.match(window.document.querySelector('#status').textContent, /not saved yet.*Add account/);
    changed({ avPendingScan: { oldValue: {} } }, 'session');
    assert.match(window.document.querySelector('#status').textContent, /You can close this tab/);
  }
});

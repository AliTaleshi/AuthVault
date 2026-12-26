const chrome = globalThis.browser ?? globalThis.chrome;
import {
  generateTOTP, formatCode, secondsRemaining, normalizeSecret, base32Decode,
  parseAnyUri, parseOtpauth,
} from './lib/totp.js';
import { validateAccount, accountKey } from './lib/accounts.js';
import { exportQr, exportAccounts, readBackup } from './ui/transfer.js';
import { fillAccount } from './ui/fill.js';
import * as vault from './lib/vault.js';
import { parseSites, originPatterns } from './lib/domains.js';
import { autofillPatterns } from './lib/autofill.js';
import { updateFlow } from './ui/updates.js';
import { getPolicy } from './lib/policy.js';

/* ============================== helpers ============================== */

import { $, $$, h, ICON, setIcon, dialog, dismissDialog, hueFor, toast } from './ui/components.js';

/* ============================== state ============================== */

const state = {
  accounts: [],
  policy: null,
  settings: { ...vault.DEFAULT_SETTINGS },
  info: { encrypted: false, unlocked: true },
  query: '',
  view: 'list',
  editingId: null,
  pendingScan: null, // ts of the scan-tab result shown in the form
  codes: new Map(), // id -> { counter, code }
};

const byId = (id) => state.accounts.find((a) => a.id === id);

function showView(name) {
  if (name !== 'form') {
    ++previewReq;
    $('#account-form').reset();
    $('#preview-code').textContent = '';
    $('#preview').classList.add('hidden');
  }
  state.view = name;
  for (const v of ['lock', 'list', 'form', 'settings']) $('#view-' + v).classList.toggle('hidden', v !== name);
  document.body.classList.remove('dragging');
}

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme;
}

async function run(action) {
  try { await action(); } catch (error) { toast(error.message || 'Operation failed.', true); }
}

let saving = false;
async function persist(next) {
  if (saving) throw new Error('Another save is in progress.');
  saving = true;
  try {
    const previous = autofillPatterns(state.accounts);
    await vault.save(next);
    if (state.view === 'lock') return false;
    state.accounts = next;
    state.codes.clear();
    const active = autofillPatterns(next);
    const removed = previous.filter(pattern => !active.includes(pattern));
    if (removed.length) await chrome.permissions.remove({ origins: removed }).catch(() => toast('Check site permissions in your browser.', true));
    return true;
  } finally { saving = false; }
}

/* ============================== LIST ============================== */

function sortedAccounts() {
  return state.accounts
    .map((a, i) => [a, i])
    .sort((x, y) => (!!y[0].pinned - !!x[0].pinned) || x[1] - y[1])
    .map((x) => x[0]);
}

const R = 14, CIRC = 2 * Math.PI * R;

function renderList() {
  const list = $('#list');
  list.replaceChildren();
  const q = state.query.trim().toLowerCase();
  const items = sortedAccounts().filter((a) => !q || `${a.issuer} ${a.name}`.toLowerCase().includes(q));
  $('#searchbar').classList.toggle('hidden', state.accounts.length < 4 && !q);

  if (!state.accounts.length) {
    list.append(h('div', { class: 'empty' },
      h('div', { class: 'big', html: ICON.shield }),
      h('h3', {}, 'No accounts yet'),
      h('p', {}, 'Add your first account by scanning a QR code or entering a secret key. Everything stays on this device.')));
  } else if (!items.length) {
    list.append(h('div', { class: 'empty' }, h('h3', {}, 'No matches'), h('p', {}, `Nothing found for “${state.query}”.`)));
  }

  for (const a of items) {
    const label = a.issuer || a.name || '?';
    const hue = hueFor(label.toLowerCase());
    const card = h('div', { class: 'card', 'data-id': a.id },
      h('button', { class: 'copy', title: 'Click to copy code', 'aria-label': 'Copy code for ' + label },
      h('div', { class: 'avatar', style: `background:linear-gradient(135deg,hsl(${hue} 70% 55%),hsl(${(hue + 40) % 360} 70% 45%))` }, label[0]),
      h('div', { class: 'meta' },
        h('div', { class: 'issuer' }, a.pinned && h('span', { class: 'pin', html: ICON.starFill }), a.issuer || a.name),
        h('div', { class: 'acct' }, a.issuer ? a.name : ''),
        h('div', { class: 'code' }, '––– –––')),
      h('div', { class: 'ring', html:
        `<svg viewBox="0 0 36 36"><circle class="track" cx="18" cy="18" r="${R}"/><circle class="bar" cx="18" cy="18" r="${R}" stroke-dasharray="${CIRC}" stroke-dashoffset="0"/></svg><span></span>` })),
      h('div', { class: 'card-actions' },
        state.policy.autofillMode !== 'disabled' && h('button', { class: 'icon-btn text-action', title: 'Fill code', onclick: e => { e.stopPropagation(); run(() => fillAccount(a, dialog)); } }, 'Fill'),
        state.policy.allowExport && h('button', { class: 'icon-btn text-action', title: 'Export QR', onclick: e => { e.stopPropagation(); run(() => exportQr(a, dialog)); } }, 'QR'),
        h('button', { class: 'icon-btn' + (a.pinned ? ' on' : ''), title: a.pinned ? 'Unpin' : 'Pin to top', html: a.pinned ? ICON.starFill : ICON.star, onclick: (e) => { e.stopPropagation(); togglePin(a.id); } }),
        h('button', { class: 'icon-btn', title: 'Edit', html: ICON.edit, onclick: (e) => { e.stopPropagation(); openForm(a.id); } }),
        h('button', { class: 'icon-btn danger', title: 'Delete', html: ICON.trash, onclick: (e) => { e.stopPropagation(); deleteAccount(a.id); } }))
    );
    $('.copy', card).onclick = () => copyCode(a.id, card);
    list.append(card);
  }
  tick();
}

async function copyCode(id, card) {
  try {
    if (!await checkSession()) return;
    const code = await generateTOTP(byId(id));
    await navigator.clipboard.writeText(code);
    toast('Code copied');
    if (card) { card.classList.add('copied'); setTimeout(() => card.classList.remove('copied'), 600); }
  } catch { toast('Could not access the clipboard', true); }
}

async function togglePin(id) {
  await run(async () => {
    if (await persist(state.accounts.map(a => a.id === id ? { ...a, pinned: !a.pinned } : a))) renderList();
  });
}

async function deleteAccount(id) {
  const a = byId(id);
  const ok = await dialog({
    title: 'Delete account?',
    message: `“${a.issuer || a.name}” will be removed from AuthVault. Make sure you can still sign in to the service without this code — otherwise you may lose access.`,
    okLabel: 'Delete', danger: true,
  });
  if (!ok) return;
  await run(async () => {
    if (!await persist(state.accounts.filter(a => a.id !== id))) return;
    renderList();
    toast('Account deleted');
  });
}


async function checkSession(touch = false) {
  if (state.view === 'lock') return false;
  if (!state.info.encrypted) return true;
  const current = state.info;
  let active;
  try { active = await vault.sessionActive(touch); }
  catch { showLock(); return false; }
  if (current !== state.info || state.view === 'lock') return false;
  if (active) return true;
  showLock();
  return false;
}

let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    if (!await checkSession()) return;
    const now = Date.now();
    if (state.view === 'list') {
      for (const el of $$('.card')) {
        const a = byId(el.dataset.id);
        if (!a) continue;
        const period = a.period || 30;
        const counter = Math.floor(now / 1000 / period);
        let c = state.codes.get(a.id);
        if (!c || c.counter !== counter) {
          let code = null;
          try { code = await generateTOTP(a, now); } catch { /* invalid secret */ }
          c = { counter, code };
          if (!el.isConnected || state.view !== 'list') return;
          state.codes.set(a.id, c);
        }
        const left = secondsRemaining(period, now);
        $('.code', el).textContent = c.code ? formatCode(c.code) : 'Invalid key';
        $('.bar', el).style.strokeDashoffset = String(CIRC * (1 - left / period));
        $('.ring span', el).textContent = String(Math.ceil(left));
        el.classList.toggle('low', left <= 5);
      }
    } else if (state.view === 'form') {
      updatePreview();
    }
  } finally { ticking = false; }
}

/* ============================== ADD / EDIT ============================== */

function openForm(id = null) {
  state.editingId = id;
  const a = id ? byId(id) : null;
  $('#form-title').textContent = a ? 'Edit account' : 'Add account';
  $('#form-submit').textContent = a ? 'Save changes' : 'Add account';
  $('#import-row').classList.toggle('hidden', !!a);
  $('#import-divider').classList.toggle('hidden', !!a);
  $('#f-issuer').value = a ? a.issuer : '';
  $('#f-name').value = a ? a.name : '';
  $('#f-secret').value = a ? a.secret : '';
  $('#f-secret').type = 'password';
  setIcon($('#btn-toggle-secret'), ICON.eye);
  $('#f-algorithm').value = a ? a.algorithm || 'SHA1' : 'SHA1';
  $('#f-digits').value = String(a ? a.digits || 6 : 6);
  $('#f-period').value = String(a ? a.period || 30 : 30);
  $('.advanced').open = !!a && (a.algorithm !== 'SHA1' || a.digits !== 6 || a.period !== 30);
  const auto = state.policy.autofillMode === 'enabled';
  $('#f-autofill').closest('label').classList.toggle('hidden', !auto);
  $('#f-autofill').checked = !!(auto && a?.autofill);
  $('#f-sites').value = a && Array.isArray(a.sites) ? a.sites.join(', ') : '';
  $('#sites-wrap').classList.toggle('hidden', !$('#f-autofill').checked);
  $('#form-error').textContent = '';
  showView('form');
  $('#form-scroll').scrollTop = 0;
  $('#f-issuer').focus();
  updatePreview();
}

function readForm() {
  const secretRaw = $('#f-secret').value.trim();
  return {
    issuer: $('#f-issuer').value.trim(),
    name: $('#f-name').value.trim(),
    secret: normalizeSecret(secretRaw),
    algorithm: $('#f-algorithm').value,
    digits: +$('#f-digits').value,
    period: Number($('#f-period').value),
  };
}

function fillForm(a) {
  $('#f-issuer').value = a.issuer || '';
  $('#f-name').value = a.name || '';
  $('#f-secret').value = a.secret;
  $('#f-algorithm').value = a.algorithm || 'SHA1';
  $('#f-digits').value = String(a.digits || 6);
  $('#f-period').value = String(a.period || 30);
  $('.advanced').open = a.algorithm !== 'SHA1' || a.digits !== 6 || a.period !== 30;
  $('#form-error').textContent = '';
  updatePreview();
}

let previewReq = 0;
async function updatePreview() {
  const box = $('#preview');
  const f = readForm();
  const req = ++previewReq;
  let code = null;
  if (f.secret && !/^OTPAUTH:/i.test(f.secret)) {
    try { base32Decode(f.secret); code = await generateTOTP(f); } catch { /* ignore */ }
  }
  if (req !== previewReq) return;
  box.classList.toggle('hidden', !code);
  if (code) $('#preview-code').textContent = formatCode(code);
}

function isDuplicate(a, ignoreId) {
  return state.accounts.some(x => x.id !== ignoreId && accountKey(x) === accountKey(a));
}

async function submitForm(e) {
  e.preventDefault();
  const err = (m) => { $('#form-error').textContent = m; };
  let f = readForm();
  try {
    if (/^otpauth:/i.test($('#f-secret').value.trim())) {
      const p = parseOtpauth($('#f-secret').value);
      f = { ...p, issuer: f.issuer || p.issuer, name: f.name || p.name };
    }
    validateAccount(f);
  } catch (ex) { return err(ex.message || 'Invalid secret key.'); }

  if (isDuplicate(f, state.editingId)) return err('This account already exists.');
  const previous = byId(state.editingId);
  f.autofill = state.policy.autofillMode !== 'enabled' && !!previous?.autofill;
  f.sites = f.autofill ? previous.sites : [];
  if ($('#f-autofill').checked) {
    const { sites, invalid } = parseSites($('#f-sites').value);
    if (invalid.length) return err('Invalid site: ' + invalid.join(', '));
    if (!sites.length) return err('Enter at least one site (e.g. github.com) for auto-fill.');
    if (state.policy.autofillMode !== 'enabled') return err('Auto-fill is turned off by policy.');
    let ok = false;
    try { ok = await chrome.permissions.request({ origins: originPatterns(sites) }); } catch { ok = false; }
    if (!ok) return err('Permission for those sites was not granted, so auto-fill was not enabled.');
    f.autofill = true; f.sites = sites;
  }
  try {
    const id = state.editingId;
    const next = id ? state.accounts.map(a => a.id === id ? { ...a, ...f } : a)
      : [...state.accounts, { id: crypto.randomUUID(), ...f, pinned: false, createdAt: Date.now() }];
    if (!await checkSession() || state.view !== 'form' || !await persist(next)) return;
    await discardPendingScan();
    showList();
    toast(id ? 'Changes saved' : 'Account added');
  } catch (ex) { err(ex.message || 'Could not save this account.'); }
}

/* ---- QR import ---- */

function decodeQrFromImage(img) {
  const w = img.naturalWidth || img.width, h2 = img.naturalHeight || img.height;
  // try full size, then a downscaled version (helps with very large screenshots)
  for (const scale of [1, 0.5, 0.25]) {
    const cw = Math.round(w * scale), ch = Math.round(h2 * scale);
    if (cw < 60 || ch < 60) break;
    if (cw > 4096 || ch > 4096) continue;
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cw, ch);
    const data = ctx.getImageData(0, 0, cw, ch);
    const res = window.jsQR(data.data, cw, ch, { inversionAttempts: 'attemptBoth' });
    if (res && res.data) return res.data;
  }
  return null;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image.'));
    img.src = src;
  });
}

async function handleQrSource(getSrc) {
  $('#form-error').textContent = '';
  try {
    const src = await getSrc();
    const text = decodeQrFromImage(await loadImage(src));
    if (!text) throw new Error('No QR code found. Try a larger, clearer image.');
    await handleScannedText(text);
  } catch (ex) {
    $('#form-error').textContent = ex.message || String(ex);
    toast('QR import failed', true);
  }
}

/** Returns true once the scan is dealt with (imported or declined), false while it still has to be saved. */
async function handleScannedText(text) {
  if (!await checkSession() || state.view !== 'form') return false;
  const accounts = parseAnyUri(text);
  if (accounts.length === 1) {
    fillForm(accounts[0]);
    toast('QR code read. Click Add account to save it.');
    return false;
  }
  if (!await dialog({ title: 'Import accounts?', message: 'Add ' + accounts.length + ' accounts from this QR code? Duplicates will be skipped.', okLabel: 'Import' })) return state.view !== 'lock'; // locking also closes the dialog
  const added = await addMany(accounts);
  showList();
  toast(`Imported ${added} account${added === 1 ? '' : 's'}`);
  return true;
}

async function addMany(accounts) {
  const next = [...state.accounts];
  const known = new Set(next.map(accountKey));
  for (const a of accounts.map(validateAccount)) {
    const key = accountKey(a);
    if (known.has(key)) continue;
    known.add(key);
    next.push({ id: crypto.randomUUID(), createdAt: Date.now(), ...a });
  }
  const added = next.length - state.accounts.length;
  if (added && !await persist(next)) throw new Error('Vault locked.');
  return added;
}

const scanTab = () => handleQrSource(async () => {
  try {
    return await chrome.tabs.captureVisibleTab(undefined, { format: 'png' });
  } catch {
    throw new Error('Cannot capture this tab (browser pages are protected). Open the QR code on a normal web page, or upload an image.');
  }
});

// Result handed over by the scanner tab (scan.html). It stays in session storage until the account is
// saved or cancelled, because the browser can close the popup at any moment.
async function discardPendingScan() {
  const ts = state.pendingScan;
  if (ts === null) return;
  state.pendingScan = null;
  try {
    const { avPendingScan } = await chrome.storage.session.get('avPendingScan');
    if (avPendingScan?.ts === ts) await chrome.storage.session.remove('avPendingScan'); // keep a newer scan
  } catch { /* the expiry alarm removes it */ }
}

function cancelForm() {
  discardPendingScan();
  showList();
}

async function consumePendingScan() {
  try {
    const { avPendingScan } = await chrome.storage.session.get('avPendingScan');
    if (!avPendingScan) return;
    state.pendingScan = avPendingScan.ts;
    if (Date.now() - avPendingScan.ts > 10 * 60 * 1000) return await discardPendingScan();
    if (!await checkSession()) return;
    openForm();
    try { parseAnyUri(avPendingScan.text); } catch (ex) { await discardPendingScan(); throw ex; } // can never be saved
    if (await handleScannedText(avPendingScan.text)) await discardPendingScan();
  } catch (ex) {
    toast(ex.message || 'Could not read the scanned code', true);
  }
}

async function scanFile(file) {
  const url = URL.createObjectURL(file);
  try { await handleQrSource(() => url); } finally { URL.revokeObjectURL(url); }
}

/* ============================== SETTINGS ============================== */

function renderSettings() {
  const body = $('#settings-body');
  body.replaceChildren();
  const enc = state.info.encrypted;
  const policy = state.policy;

  async function changeSetting(changes) {
    const next = { ...state.settings, ...changes };
    try {
      await vault.saveSettings(next);
      state.settings = next;
      applyTheme();
    } finally { if (state.view === 'settings') renderSettings(); }
  }

  const themeBtns = ['auto', 'light', 'dark'].map((t) =>
    h('button', {
      class: state.settings.theme === t ? 'active' : '',
      onclick: () => run(() => changeSetting({ theme: t })),
    }, t[0].toUpperCase() + t.slice(1)));

  const lockSelect = h('select', {
    class: 'select-sm',
    onchange: e => run(() => changeSetting({ autoLockMin: +e.target.value })),
  }, [[1, '1 minute'], [5, '5 minutes'], [15, '15 minutes'], [60, '1 hour'], [0, 'When browser closes']].map(([v, l]) =>
    h('option', { value: v, selected: state.settings.autoLockMin === v }, l)));

  body.append(
    h('div', { class: 'section' },
      h('h3', {}, 'Appearance'),
      h('div', { class: 'row' }, h('label', {}, 'Theme'), h('div', { class: 'seg' }, themeBtns))),

    h('div', { class: 'section' },
      h('h3', {}, 'Security'),
      h('div', { class: 'row' },
        h('div', {}, h('label', {}, 'Master password'), h('small', {}, enc ? 'Your accounts are encrypted (AES-256).' : 'Accounts are stored unencrypted on this device.')),
        h('span', { class: 'badge ' + (enc ? 'on' : 'off') }, enc ? 'On' : 'Off')),
      enc && h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Auto-lock'), h('small', {}, 'After inactivity')), policy.autoLockMinutes ? 'Managed · ' + policy.autoLockMinutes + ' min' : lockSelect),
      h('div', { class: 'btn-row' },
        enc
          ? [
            h('button', { class: 'btn small', onclick: changePasswordFlow }, 'Change password'),
            !policy.requireMasterPassword && h('button', { class: 'btn small danger', onclick: removePasswordFlow }, 'Remove'),
          ]
          : h('button', { class: 'btn small primary', onclick: setPasswordFlow }, 'Set master password'),
        enc && h('button', { class: 'btn small', onclick: lockNow }, 'Lock now'))),

    h('div', { class: 'section' },
      h('h3', {}, 'Backup & migration'),
      h('p', { class: 'desc' }, 'Import backups, otpauth:// links or Google Authenticator exports. Site permissions are never imported.'),
      h('div', { class: 'btn-row' },
        policy.allowExport && h('button', { class: 'btn small primary', onclick: () => run(() => exportAccounts(state.accounts, dialog)), html: ICON.download + '<span>Encrypted backup</span>' }),
        policy.allowExport && h('button', { class: 'btn small', onclick: () => run(() => exportAccounts(state.accounts, dialog, true)) }, 'Export plaintext'),
        h('button', { class: 'btn small', onclick: () => $('#import-input').click(), html: ICON.upload + '<span>Import</span>' }))),

    policy.updateChannel === 'disabled' ? document.createDocumentFragment() : h('div', { class: 'section' },
      h('h3', {}, 'Updates'),
      h('p', { class: 'desc' }, 'Version ' + chrome.runtime.getManifest().version + '. Checks GitHub only when you click the button.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn small', onclick: updateFlow }, 'Check for updates')),
      h('div', { id: 'update-result', class: 'desc' })),

    h('div', { class: 'section' },
      h('h3', {}, 'Privacy'),
      h('p', { class: 'desc' }, 'Codes are generated locally. Exports contain secret keys. Use an encrypted backup and keep QR images private.')),

    h('div', { class: 'section' },
      h('h3', {}, 'Danger zone'),
      h('button', { class: 'btn small danger block', onclick: eraseFlow }, 'Erase all data'))
  );
}

function minutes() { return state.policy.autoLockMinutes ?? state.settings.autoLockMin; }

async function setPasswordFlow() {
  const ok = await dialog({
    title: 'Set master password',
    message: 'You will need this password to open AuthVault. It cannot be recovered — if you forget it, your accounts are lost.',
    fields: [
      { name: 'p1', label: 'New password', placeholder: 'At least 8 characters' },
      { name: 'p2', label: 'Confirm password' },
    ],
    okLabel: 'Enable encryption',
    submit: async ({ p1, p2 }) => {
      if (p1.length < 8) return 'Use at least 8 characters.';
      if (p1 !== p2) return 'Passwords do not match.';
      await vault.setPassword(p1, minutes());
      return null;
    },
  });
  if (ok) { state.info = await vault.getInfo(); renderSettings(); toast('Encryption enabled'); }
}

async function changePasswordFlow() {
  const ok = await dialog({
    title: 'Change master password',
    fields: [
      { name: 'old', label: 'Current password' },
      { name: 'p1', label: 'New password', placeholder: 'At least 8 characters' },
      { name: 'p2', label: 'Confirm new password' },
    ],
    okLabel: 'Change password',
    submit: async ({ old, p1, p2 }) => {
      if (p1.length < 8) return 'Use at least 8 characters.';
      if (p1 !== p2) return 'Passwords do not match.';
      try { await vault.changePassword(old, p1, minutes()); } catch (e) { return e.message; }
      return null;
    },
  });
  if (ok) toast('Password changed');
}

async function removePasswordFlow() {
  const ok = await dialog({
    title: 'Remove master password?',
    message: 'Your accounts will be stored unencrypted on this device.',
    fields: [{ name: 'pw', label: 'Current password' }],
    okLabel: 'Remove', danger: true,
    submit: async ({ pw }) => { try { await vault.removePassword(pw); } catch (e) { return e.message; } return null; },
  });
  if (ok) { state.info = await vault.getInfo(); renderSettings(); toast('Encryption removed'); }
}

async function lockNow() {
  showLock();
  await vault.lock();
}

async function importFile(file) {
  await run(async () => {
    const accounts = await readBackup(file, dialog);
    if (!accounts || !await checkSession()) return;
    const added = await addMany(accounts);
    toast(added ? 'Imported ' + added + ' account(s)' : 'Nothing new to import');
  });
}

async function eraseFlow() {
  const ok = await dialog({
    title: 'Erase all data?',
    message: 'This permanently deletes every account and your master password. This cannot be undone.',
    okLabel: 'Erase everything', danger: true,
  });
  if (!ok) return;
  state.info = { encrypted: false, unlocked: false };
  showLock();
  try { await vault.wipeEverything(); }
  catch (ex) { console.error(ex.message); toast('Reset incomplete. Check browser permissions.', true); return; }
  state.settings = await vault.getSettings();
  applyTheme();
  state.info = await vault.getInfo();
  showList();
  toast('All data erased');
}

/* ============================== LOCK ============================== */

function showLock() {
  dismissDialog();
  state.accounts = [];
  state.codes.clear();
  state.info.unlocked = false;
  $('#list').replaceChildren();
  $('#settings-body').replaceChildren();
  $('#search').value = state.query = '';
  $('#toast').textContent = '';
  showView('lock');
  $('#lock-password').value = '';
  $('#lock-error').textContent = '';
  $('#lock-password').focus();
}

function showList() {
  $('#btn-lock').classList.toggle('hidden', !state.info.encrypted);
  state.query = '';
  $('#search').value = '';
  showView('list');
  renderList();
  if (state.accounts.length >= 4) $('#search').focus();
}

/* ============================== init ============================== */

function bind() {
  $('#f-autofill').addEventListener('change', (e) => $('#sites-wrap').classList.toggle('hidden', !e.target.checked));
  setIcon($('#btn-settings'), ICON.settings);
  setIcon($('#btn-lock'), ICON.lock);
  setIcon($('#search-icon'), ICON.search);
  setIcon($('#btn-add'), ICON.plus + '<span>Add account</span>');
  setIcon($('#form-back'), ICON.back);
  setIcon($('#settings-back'), ICON.back);
  setIcon($('#ic-scan'), ICON.scan);
  setIcon($('#ic-upload'), ICON.upload);
  setIcon($('#ic-camera'), ICON.camera);
  setIcon($('#btn-toggle-secret'), ICON.eye);

  $('#btn-add').onclick = () => {
    if (state.policy.requireMasterPassword && !state.info.encrypted) {
      renderSettings(); showView('settings'); toast('Set a master password first.', true);
    } else openForm();
  };
  $('#btn-settings').onclick = () => { renderSettings(); showView('settings'); };
  $('#btn-lock').onclick = lockNow;
  $('#form-back').onclick = cancelForm;
  $('#settings-back').onclick = showList;

  $('#search').addEventListener('input', (e) => { state.query = e.target.value; renderList(); });
  $('#search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = $('.card'); if (first) copyCode(first.dataset.id, first); }
  });

  $('#account-form').addEventListener('submit', submitForm);
  for (const id of ['#f-secret', '#f-algorithm', '#f-digits', '#f-period']) {
    $(id).addEventListener('input', () => {
      if (id === '#f-secret' && /^otpauth/i.test($(id).value.trim())) {
        try { fillForm(parseOtpauth($(id).value)); toast('Link parsed'); return; }
        catch (ex) { $('#form-error').textContent = ex.message; }
      }
      updatePreview();
    });
  }
  $('#btn-toggle-secret').onclick = () => {
    const s = $('#f-secret');
    const show = s.type === 'password';
    s.type = show ? 'text' : 'password';
    setIcon($('#btn-toggle-secret'), show ? ICON.eyeOff : ICON.eye);
  };

  $('#btn-scan-tab').onclick = scanTab;
  $('#btn-scan-camera').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('scan.html') }); window.close(); };
  $('#btn-scan-file').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('scan.html#upload') }); window.close(); }; // file dialogs close the popup, so use a tab

  $('#import-input').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) { await importFile(f); if (state.view === 'settings') renderSettings(); }
  };

  // paste / drag-and-drop images on the add screen
  document.addEventListener('paste', (e) => {
    if (state.view !== 'form' || state.editingId) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) { e.preventDefault(); scanFile(item.getAsFile()); }
  });
  document.addEventListener('dragover', (e) => { if (state.view === 'form' && !state.editingId) { e.preventDefault(); document.body.classList.add('dragging'); } });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
  document.addEventListener('drop', (e) => {
    document.body.classList.remove('dragging');
    if (state.view !== 'form' || state.editingId) return;
    e.preventDefault();
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) scanFile(f);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('.overlay') && (state.view === 'form' || state.view === 'settings')) cancelForm();
  });

  // lock screen
  $('#lock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#lock-password');
    try {
      state.accounts = await vault.unlock(input.value, minutes());
      input.value = '';
      state.info = await vault.getInfo();
      showList();
      consumePendingScan();
    } catch (ex) {
      $('#lock-error').textContent = ex.message;
      input.select();
      input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake');
    }
  });
  $('#btn-reset').onclick = eraseFlow;
}

async function init() {
  state.policy = await getPolicy();
  bind();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'managed') location.reload();
    if (area === 'local' && changes.vault?.oldValue && !changes.vault.newValue && state.view !== 'lock') location.reload();
    if (area === 'session' && changes.session && !changes.session.newValue && state.info.encrypted && state.view !== 'lock') {
      const current = state.info;
      run(async () => {
        const info = await vault.getInfo();
        if (current === state.info && info.encrypted && !info.unlocked) showLock();
      });
    }
  });
  for (const event of ['pointerdown', 'keydown']) document.addEventListener(event, e => {
    if (e.isTrusted && state.info.encrypted && state.view !== 'lock') run(() => checkSession(true));
  }, true);
  state.settings = await vault.getSettings();
  applyTheme();
  await vault.syncTimeout();
  state.info = await vault.getInfo();
  if (state.info.encrypted && !state.info.unlocked) showLock();
  else {
    try { state.accounts = await vault.load(); } catch { state.info.unlocked = false; return showLock(); }
    showList();
    if (!state.info.encrypted || await checkSession(true)) consumePendingScan();
  }
  setInterval(() => run(tick), 500);
}

init();

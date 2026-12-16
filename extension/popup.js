import {
  generateTOTP, formatCode, secondsRemaining, normalizeSecret, base32Decode,
  parseAnyUri, parseOtpauth, buildOtpauth,
} from './lib/totp.js';
import * as vault from './lib/vault.js';
import { parseSites, originPatterns } from './lib/domains.js';
import { autofillPatterns } from './lib/autofill.js';
import { checkForUpdate, downloadAndVerify } from './lib/update.js';
import { getPolicy } from './lib/policy.js';
import { RELEASES_URL } from './lib/config.js';

/* ============================== helpers ============================== */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v; // only ever used with static icon strings
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(kid));
  }
  return el;
}

const svg = (d, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICON = {
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  lock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  back: svg('<path d="m15 18-6-6 6-6"/>'),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>'),
  star: svg('<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>'),
  starFill: svg('<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>', 'fill="currentColor"'),
  eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: svg('<path d="M9.9 4.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="m2 2 20 20"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  scan: svg('<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>'),
  camera: svg('<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2Z"/><circle cx="12" cy="13" r="4"/>'),
  upload: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>'),
  shield: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>'),
  download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'),
};

function toast(msg, isErr = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('err', isErr);
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 1800);
}

function hueFor(str) {
  let x = 0;
  for (const c of str) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return x % 360;
}

/** Generic modal. Resolves with field values (or {}), or null if cancelled.
 *  `submit(values)` may return an error string to keep the dialog open. */
function dialog({ title, message, fields = [], okLabel = 'OK', danger = false, submit }) {
  return new Promise((resolve) => {
    const err = h('div', { class: 'error' });
    const inputs = fields.map((f) =>
      h('input', { type: f.type || 'password', placeholder: f.placeholder || '', autocomplete: 'off', 'data-name': f.name })
    );
    const ok = h('button', { class: 'btn small ' + (danger ? 'danger' : 'primary'), type: 'submit' }, okLabel);
    const cancel = h('button', { class: 'btn small', type: 'button' }, 'Cancel');
    const form = h('form', { class: 'modal', novalidate: true },
      h('h3', {}, title),
      message && h('p', {}, message),
      fields.map((f, i) => h('label', { class: 'field' }, h('span', {}, f.label), inputs[i])),
      err,
      h('div', { class: 'btn-row' }, cancel, ok)
    );
    const overlay = h('div', { class: 'overlay' }, form);
    const close = (v) => { overlay.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
    document.addEventListener('keydown', onKey, true);
    cancel.onclick = () => close(null);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(null); });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(inputs.map((i) => [i.dataset.name, i.value]));
      err.textContent = '';
      ok.disabled = true;
      try {
        const msg = submit ? await submit(values) : null;
        if (msg) { err.textContent = msg; return; }
        close(values);
      } finally { ok.disabled = false; }
    };
    $('#modal-root').append(overlay);
    (inputs[0] || ok).focus();
  });
}

/* ============================== state ============================== */

const state = {
  accounts: [],
  settings: { ...vault.DEFAULT_SETTINGS },
  info: { encrypted: false, unlocked: true },
  query: '',
  view: 'list',
  editingId: null,
  codes: new Map(), // id -> { counter, code }
};

const byId = (id) => state.accounts.find((a) => a.id === id);

function showView(name) {
  state.view = name;
  for (const v of ['lock', 'list', 'form', 'settings']) $('#view-' + v).classList.toggle('hidden', v !== name);
  document.body.classList.remove('dragging');
}

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme;
}

async function persist() {
  try { await chrome.storage.local.set({ avPatterns: autofillPatterns(state.accounts) }); } catch { /* ignore */ }
  await vault.save(state.accounts);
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
    const card = h('div', { class: 'card', 'data-id': a.id, tabindex: 0, role: 'button', title: 'Click to copy code' },
      h('div', { class: 'avatar', style: `background:linear-gradient(135deg,hsl(${hue} 70% 55%),hsl(${(hue + 40) % 360} 70% 45%))` }, label[0]),
      h('div', { class: 'meta' },
        h('div', { class: 'issuer' }, a.pinned && h('span', { class: 'pin', html: ICON.starFill }), a.issuer || a.name),
        h('div', { class: 'acct' }, a.issuer ? a.name : ''),
        h('div', { class: 'code' }, '––– –––')),
      h('div', { class: 'ring', html:
        `<svg viewBox="0 0 36 36"><circle class="track" cx="18" cy="18" r="${R}"/><circle class="bar" cx="18" cy="18" r="${R}" stroke-dasharray="${CIRC}" stroke-dashoffset="0"/></svg><span></span>` }),
      h('div', { class: 'card-actions' },
        h('button', { class: 'icon-btn' + (a.pinned ? ' on' : ''), title: a.pinned ? 'Unpin' : 'Pin to top', html: a.pinned ? ICON.starFill : ICON.star, onclick: (e) => { e.stopPropagation(); togglePin(a.id); } }),
        h('button', { class: 'icon-btn', title: 'Edit', html: ICON.edit, onclick: (e) => { e.stopPropagation(); openForm(a.id); } }),
        h('button', { class: 'icon-btn danger', title: 'Delete', html: ICON.trash, onclick: (e) => { e.stopPropagation(); deleteAccount(a.id); } }))
    );
    card.addEventListener('click', () => copyCode(a.id, card));
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); copyCode(a.id, card); } });
    list.append(card);
  }
  tick();
}

async function copyCode(id, card) {
  const c = state.codes.get(id);
  if (!c || !c.code) return;
  try {
    await navigator.clipboard.writeText(c.code);
    toast(`Copied ${formatCode(c.code)}`);
    if (card) { card.classList.add('copied'); setTimeout(() => card.classList.remove('copied'), 600); }
  } catch { toast('Could not access the clipboard', true); }
}

async function togglePin(id) {
  const a = byId(id);
  a.pinned = !a.pinned;
  await persist();
  renderList();
}

async function deleteAccount(id) {
  const a = byId(id);
  const ok = await dialog({
    title: 'Delete account?',
    message: `“${a.issuer || a.name}” will be removed from AuthVault. Make sure you can still sign in to the service without this code — otherwise you may lose access.`,
    okLabel: 'Delete', danger: true,
  });
  if (!ok) return;
  state.accounts = state.accounts.filter((x) => x.id !== id);
  state.codes.delete(id);
  await persist();
  renderList();
  toast('Account deleted');
}

let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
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
  $('#btn-toggle-secret').innerHTML = ICON.eye;
  $('#f-algorithm').value = a ? a.algorithm || 'SHA1' : 'SHA1';
  $('#f-digits').value = String(a ? a.digits || 6 : 6);
  $('#f-period').value = String(a ? a.period || 30 : 30);
  $('.advanced').open = !!a && (a.algorithm !== 'SHA1' || a.digits !== 6 || a.period !== 30);
  $('#f-autofill').checked = !!(a && a.autofill);
  $('#f-sites').value = a && Array.isArray(a.sites) ? a.sites.join(', ') : '';
  $('#sites-wrap').classList.toggle('hidden', !$('#f-autofill').checked);
  $('#form-error').textContent = '';
  showView('form');
  $('#form-scroll').scrollTop = 0;
  (a ? $('#f-issuer') : $('#f-issuer')).focus();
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
    period: Math.min(Math.max(parseInt($('#f-period').value, 10) || 30, 5), 300),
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
  return state.accounts.some((x) => x.id !== ignoreId && x.secret === a.secret && x.issuer === a.issuer && x.name === a.name);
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
    if (!f.issuer && !f.name) return err('Enter a service or account name.');
    if (!f.secret) return err('Enter the secret key.');
    base32Decode(f.secret);
    if (!base32Decode(f.secret).length) return err('Secret key is empty.');
    await generateTOTP(f);
  } catch (ex) { return err(ex.message || 'Invalid secret key.'); }

  if (isDuplicate(f, state.editingId)) return err('This account already exists.');
  f.autofill = false; f.sites = [];
  if ($('#f-autofill').checked) {
    const { sites, invalid } = parseSites($('#f-sites').value);
    if (invalid.length) return err('Invalid site: ' + invalid.join(', '));
    if (!sites.length) return err('Enter at least one site (e.g. github.com) for auto-fill.');
    const pol = await getPolicy();
    if (pol.autofillMode !== 'enabled') return err('Auto-fill is turned off by policy.');
    let ok = false;
    try { ok = await chrome.permissions.request({ origins: originPatterns(sites) }); } catch { ok = false; }
    if (!ok) return err('Permission for those sites was not granted, so auto-fill was not enabled.');
    f.autofill = true; f.sites = sites;
  }
  if (state.editingId) {
    const a = byId(state.editingId);
    Object.assign(a, f);
    state.codes.delete(a.id);
  } else {
    state.accounts.push({ id: crypto.randomUUID(), ...f, pinned: false, createdAt: Date.now() });
  }
  await persist();
  showView('list');
  renderList();
  toast(state.editingId ? 'Changes saved' : 'Account added');
}

/* ---- QR import ---- */

function decodeQrFromImage(img) {
  const w = img.naturalWidth || img.width, h2 = img.naturalHeight || img.height;
  // try full size, then a downscaled version (helps with very large screenshots)
  for (const scale of [1, 0.5, 0.25]) {
    const cw = Math.round(w * scale), ch = Math.round(h2 * scale);
    if (cw < 60 || ch < 60) break;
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

async function handleScannedText(text) {
  const accounts = parseAnyUri(text);
  if (accounts.length === 1) {
    fillForm(accounts[0]);
    toast('QR code read — review and save');
    return;
  }
  const added = await addMany(accounts);
  showView('list');
  renderList();
  toast(`Imported ${added} account${added === 1 ? '' : 's'}`);
}

async function addMany(accounts) {
  let added = 0;
  for (const a of accounts) {
    if (isDuplicate(a, null)) continue;
    state.accounts.push({ id: crypto.randomUUID(), pinned: false, createdAt: Date.now(), ...a });
    added++;
  }
  if (added) await persist();
  return added;
}

const scanTab = () => handleQrSource(async () => {
  try {
    return await chrome.tabs.captureVisibleTab(undefined, { format: 'png' });
  } catch {
    throw new Error('Cannot capture this tab (browser pages are protected). Open the QR code on a normal web page, or upload an image.');
  }
});

// Result handed over by the camera scanner tab (scan.html)
async function consumePendingScan() {
  try {
    const { avPendingScan } = await chrome.storage.session.get('avPendingScan');
    if (!avPendingScan) return;
    await chrome.storage.session.remove('avPendingScan');
    if (Date.now() - avPendingScan.ts > 10 * 60 * 1000) return;
    openForm();
    await handleScannedText(avPendingScan.text);
  } catch (ex) {
    toast('Could not read the scanned code', true);
  }
}

const scanFile = (file) => handleQrSource(() => URL.createObjectURL(file));

/* ============================== SETTINGS ============================== */

function download(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function renderSettings() {
  const body = $('#settings-body');
  body.replaceChildren();
  const enc = state.info.encrypted;

  const themeBtns = ['auto', 'light', 'dark'].map((t) =>
    h('button', {
      class: state.settings.theme === t ? 'active' : '',
      onclick: async () => {
        state.settings.theme = t; applyTheme(); await vault.saveSettings(state.settings); renderSettings();
      },
    }, t[0].toUpperCase() + t.slice(1)));

  const lockSelect = h('select', {
    class: 'select-sm',
    onchange: async (e) => { state.settings.autoLockMin = +e.target.value; await vault.saveSettings(state.settings); toast('Auto-lock updated'); },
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
      enc && h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Auto-lock'), h('small', {}, 'After inactivity')), lockSelect),
      h('div', { class: 'btn-row' },
        enc
          ? [
            h('button', { class: 'btn small', onclick: changePasswordFlow }, 'Change password'),
            h('button', { class: 'btn small danger', onclick: removePasswordFlow }, 'Remove'),
          ]
          : h('button', { class: 'btn small primary', onclick: setPasswordFlow }, 'Set master password'),
        enc && h('button', { class: 'btn small', onclick: lockNow }, 'Lock now'))),

    h('div', { class: 'section' },
      h('h3', {}, 'Backup & migration'),
      h('p', { class: 'desc' }, 'Export a JSON backup, or import accounts from a backup, a list of otpauth:// links or a Google Authenticator export.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn small', onclick: exportFlow, html: ICON.download + '<span>Export</span>' }),
        h('button', { class: 'btn small', onclick: () => $('#import-input').click(), html: ICON.upload + '<span>Import</span>' }))),

    h('div', { class: 'section' },
      h('h3', {}, 'Updates'),
      h('p', { class: 'desc' }, 'Version ' + chrome.runtime.getManifest().version + '. Checks GitHub only when you click the button.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn small', onclick: updateFlow }, 'Check for updates')),
      h('div', { id: 'update-result', class: 'desc' })),

    h('div', { class: 'section' },
      h('h3', {}, 'Privacy'),
      h('p', { class: 'desc' }, 'AuthVault works fully offline. Your secrets never leave this browser and are never sent to any server.')),

    h('div', { class: 'section' },
      h('h3', {}, 'Danger zone'),
      h('button', { class: 'btn small danger block', onclick: eraseFlow }, 'Erase all data'))
  );
}

async function updateFlow() {
  const out = $('#update-result');
  out.textContent = 'Checking…';
  try {
    const pol = await getPolicy();
    const r = await checkForUpdate({ currentVersion: chrome.runtime.getManifest().version, channel: pol.updateChannel });
    out.textContent = '';
    if (!r.available) { out.textContent = `You're up to date (v${r.current}).`; return; }
    out.append(h('p', {}, `Version ${r.latest} is available (you have ${r.current}).`));
    if (!r.assetUrl) {
      out.append(h('a', { href: r.pageUrl || RELEASES_URL, target: '_blank', rel: 'noopener' }, 'Open release page'));
      return;
    }
    const btn = h('button', { class: 'btn small primary', onclick: () => downloadFlow(r, btn, out) }, `Download v${r.latest}`);
    out.append(h('div', { class: 'btn-row' }, btn));
  } catch (ex) { out.textContent = ex.message || 'Update check failed.'; }
}

async function downloadFlow(r, btn, out) {
  btn.disabled = true;
  const msg = h('p', {}, 'Downloading…');
  out.append(msg);
  try {
    // Needed only if GitHub's download host is not CORS-enabled for the popup.
    try { await chrome.permissions.request({ origins: ['https://github.com/*', 'https://*.githubusercontent.com/*'] }); } catch { /* try anyway */ }
    const { blob, filename, verified } = await downloadAndVerify(r);
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: filename });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    msg.textContent = verified
      ? `Saved ${filename} to your Downloads folder. Checksum verified ✔`
      : `Saved ${filename}. Warning: GitHub published no checksum for this release, so it could not be verified.`;
    out.append(h('p', {}, 'Now unzip it over your AuthVault folder (replace all files), then click Reload.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn small', onclick: () => chrome.runtime.reload() }, 'Reload extension')));
  } catch (ex) { msg.textContent = ex.message || 'Download failed.'; btn.disabled = false; }
}

function minutes() { return state.settings.autoLockMin; }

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
  await vault.lock();
  state.accounts = [];
  state.codes.clear();
  showLock();
}

async function exportFlow() {
  if (!state.accounts.length) return toast('Nothing to export yet', true);
  const ok = await dialog({
    title: 'Export accounts',
    message: 'The backup file contains your secret keys in plain text. Anyone with the file can generate your codes — store it somewhere safe.',
    okLabel: 'Export',
  });
  if (!ok) return;
  const payload = { app: 'AuthVault', version: 1, exportedAt: new Date().toISOString(), accounts: state.accounts };
  download(`authvault-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2));
  toast('Backup downloaded');
}

function parseImportText(text) {
  const t = text.trim();
  if (t.startsWith('{') || t.startsWith('[')) {
    const j = JSON.parse(t);
    const arr = Array.isArray(j) ? j : j.accounts;
    if (!Array.isArray(arr)) throw new Error('Unrecognised backup format.');
    return arr.map((a) => {
      const secret = normalizeSecret(a.secret);
      base32Decode(secret);
      return {
        issuer: String(a.issuer || ''), name: String(a.name || ''), secret,
        algorithm: ['SHA1', 'SHA256', 'SHA512'].includes(a.algorithm) ? a.algorithm : 'SHA1',
        digits: [6, 7, 8].includes(a.digits) ? a.digits : 6,
        period: +a.period || 30, pinned: !!a.pinned,
      };
    });
  }
  const out = [];
  for (const line of t.split(/\s*\n\s*/)) if (/^otpauth(-migration)?:/i.test(line.trim())) out.push(...parseAnyUri(line));
  if (!out.length) throw new Error('No accounts found in that file.');
  return out;
}

async function importFile(file) {
  try {
    const added = await addMany(parseImportText(await file.text()));
    toast(added ? `Imported ${added} account${added === 1 ? '' : 's'}` : 'Nothing new to import');
  } catch (e) { toast(e.message || 'Import failed', true); }
}

async function eraseFlow() {
  const ok = await dialog({
    title: 'Erase all data?',
    message: 'This permanently deletes every account and your master password. This cannot be undone.',
    okLabel: 'Erase everything', danger: true,
  });
  if (!ok) return;
  await vault.wipeEverything();
  state.accounts = [];
  state.codes.clear();
  state.info = await vault.getInfo();
  showList();
  toast('All data erased');
}

/* ============================== LOCK ============================== */

function showLock() {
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
  $('#btn-settings').innerHTML = ICON.settings;
  $('#btn-lock').innerHTML = ICON.lock;
  $('#search-icon').innerHTML = ICON.search;
  $('#btn-add').innerHTML = ICON.plus + '<span>Add account</span>';
  $('#form-back').innerHTML = ICON.back;
  $('#settings-back').innerHTML = ICON.back;
  $('#ic-scan').innerHTML = ICON.scan;
  $('#ic-upload').innerHTML = ICON.upload;
  $('#ic-camera').innerHTML = ICON.camera;
  $('#btn-toggle-secret').innerHTML = ICON.eye;

  $('#btn-add').onclick = () => openForm();
  $('#btn-settings').onclick = () => { renderSettings(); showView('settings'); };
  $('#btn-lock').onclick = lockNow;
  $('#form-back').onclick = showList;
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
    $('#btn-toggle-secret').innerHTML = show ? ICON.eyeOff : ICON.eye;
  };

  $('#btn-scan-tab').onclick = scanTab;
  $('#btn-scan-camera').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('scan.html') }); window.close(); };
  $('#btn-scan-file').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('scan.html#upload') }); window.close(); }; // file dialogs close the popup, so use a tab
  
  $('#import-input').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) { await importFile(f); renderSettings(); }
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
    if (e.key === 'Escape' && !$('.overlay') && (state.view === 'form' || state.view === 'settings')) showList();
  });

  // lock screen
  $('#lock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#lock-password');
    try {
      state.accounts = await vault.unlock(input.value, minutes());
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
  bind();
  state.settings = await vault.getSettings();
  applyTheme();
  state.info = await vault.getInfo();
  if (state.info.encrypted && !state.info.unlocked) showLock();
  else {
    try { state.accounts = await vault.load(); } catch { state.info.unlocked = false; return showLock(); }
    showList();
    consumePendingScan();
  }
  setInterval(tick, 500);
}

init();

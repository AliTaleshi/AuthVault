const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Only static, bundled SVG and labels go through this parser. Account values are text nodes.
function setIcon(el, markup) {
  const doc = new DOMParser().parseFromString(markup, 'text/html');
  el.replaceChildren(...doc.body.childNodes);
}

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') setIcon(el, v);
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
let cancelDialog;
export function dismissDialog() { cancelDialog?.(); }
function dialog({ title, message, content, cancelLabel = 'Cancel', fields = [], okLabel = 'OK', danger = false, submit }) {
  return new Promise((resolve) => {
    const err = h('div', { class: 'error' });
    const inputs = fields.map((f) =>
      h('input', { type: f.type || 'password', placeholder: f.placeholder || '', autocomplete: 'off', 'data-name': f.name })
    );
    const ok = h('button', { class: 'btn small ' + (danger ? 'danger' : 'primary'), type: 'submit' }, okLabel);
    const cancel = h('button', { class: 'btn small', type: 'button' }, cancelLabel);
    const form = h('form', { class: 'modal', novalidate: true, role: 'dialog', 'aria-label': title, 'aria-modal': 'true' },
      h('h3', {}, title),
      message && h('p', {}, message), content,
      fields.map((f, i) => h('label', { class: 'field' }, h('span', {}, f.label), inputs[i])),
      err,
      h('div', { class: 'btn-row' }, cancel, ok)
    );
    const overlay = h('div', { class: 'overlay' }, form);
    const focus = document.activeElement;
    const close = (v) => { if (!overlay.isConnected) return; cancelDialog = null; overlay.remove(); $('#app').inert = false; document.removeEventListener('keydown', onKey, true); focus?.focus(); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); if (!ok.disabled) close(null); } };
    document.addEventListener('keydown', onKey, true);
    cancelDialog = () => close(null);
    cancel.onclick = () => { if (!ok.disabled) close(null); };
    $('#app').inert = true;
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay && !ok.disabled) close(null); });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(inputs.map((i) => [i.dataset.name, i.value]));
      err.textContent = '';
      ok.disabled = true;
      try {
        const msg = submit ? await submit(values) : null;
        if (msg) { err.textContent = msg; return; }
        close(values);
      } catch (ex) { err.textContent = ex.message || 'Operation failed.'; }
      finally { ok.disabled = false; }
    };
    $('#modal-root').append(overlay);
    (inputs[0] || (danger || content ? cancel : ok)).focus();
  });
}

export { $, $$, h, ICON, setIcon, dialog, hueFor, toast };

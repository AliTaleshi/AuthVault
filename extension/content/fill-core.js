// Finds the one-time-code field on a page and fills it. Runs in the extension's isolated world.
// It never sees the secret key: it only ever receives the 6-8 digit code.
(() => {
  const OTP_HINT = /(otp|totp|2fa|mfa|two[-_ ]?factor|verif|authenticator|one[-_ ]?time|security[-_ ]?code|auth[-_ ]?code|passcode|token|sms[-_ ]?code|login[-_ ]?code)/i;
  const NOT_OTP = /(search|e-?mail|user|phone|mobile|zip|postal|captcha|coupon|promo|card|cvv|cvc|address|first|last|company)/i;
  const TEXT_TYPES = new Set(['', 'text', 'tel', 'number', 'search']);

  const api = {
    layoutCheck: true, // tests switch this off (jsdom has no layout)

    isVisible(el) {
      if (el.hidden || el.disabled || el.readOnly || el.type === 'hidden') return false;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        if (n.hidden) return false;
        const s = getComputedStyle(n);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
      }
      if (api.layoutCheck) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return false;
      }
      return true;
    },

    describe(el) {
      const labels = el.labels ? [...el.labels].map((l) => l.textContent).join(' ') : '';
      return [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), el.getAttribute('autocomplete'), labels].filter(Boolean).join(' ');
    },

    score(el) {
      const type = (el.getAttribute('type') || '').toLowerCase();
      const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
      if (ac.includes('one-time-code')) return 100;
      if (!TEXT_TYPES.has(type)) return 0;
      const text = api.describe(el);
      if (NOT_OTP.test(text) && !/(otp|2fa|mfa|verif|authenticator)/i.test(text)) return 0;
      let s = 0;
      if (OTP_HINT.test(text)) s += 50;
      const max = Number(el.getAttribute('maxlength')) || 0;
      if (max >= 6 && max <= 8) s += 15;
      if (/numeric|decimal/i.test(el.getAttribute('inputmode') || '')) s += 10;
      if (/\\?d\{6/.test(el.getAttribute('pattern') || '') || /\[0-9\]\{6/.test(el.getAttribute('pattern') || '')) s += 15;
      return s;
    },

    /** -> { type: 'single', el } | { type: 'split', els } | null */
    find(root = document) {
      const inputs = [...root.querySelectorAll('input')].filter(api.isVisible);
      let best = null, bestScore = 0;
      for (const el of inputs) {
        if (Number(el.getAttribute('maxlength')) === 1) continue;
        const s = api.score(el);
        if (s > bestScore) { best = el; bestScore = s; }
      }
      if (best && bestScore >= 50) return { type: 'single', el: best };
      // One box per digit: a run of 4-8 inputs with maxlength=1 inside the same container.
      const boxes = inputs.filter((el) => Number(el.getAttribute('maxlength')) === 1 && (TEXT_TYPES.has((el.getAttribute('type') || '').toLowerCase()) || el.type === 'password'));
      const groups = new Map();
      for (const el of boxes) {
        const key = el.parentElement && el.parentElement.parentElement ? el.parentElement.parentElement : el.parentElement;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(el);
      }
      for (const els of groups.values()) if (els.length >= 4 && els.length <= 8) return { type: 'split', els };
      if (best && bestScore >= 30) return { type: 'single', el: best };
      return null;
    },

    setValue(el, value) {
      const proto = Object.getPrototypeOf(el);
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) desc.set.call(el, value); else el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    },

    /** Fills a plan with the code. Returns the number of boxes filled. */
    fillPlan(plan, code) {
      if (!plan) return 0;
      if (plan.type === 'single') {
        plan.el.focus();
        api.setValue(plan.el, code);
        return 1;
      }
      const n = Math.min(plan.els.length, code.length);
      for (let i = 0; i < n; i++) { plan.els[i].focus(); api.setValue(plan.els[i], code[i]); }
      return n;
    },

    fill(code, root = document) {
      if (!/^\d{4,10}$/.test(String(code))) return 0;
      return api.fillPlan(api.find(root), String(code));
    },

    isEmpty(plan) {
      return plan.type === 'single' ? !plan.el.value : plan.els.every((e) => !e.value);
    },
  };
  globalThis.AuthVaultFill = api;
})();

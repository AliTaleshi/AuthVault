// Automatic fill on sites the user linked to an account (and granted access to).
// Asks the extension for a code; the extension only answers for the exact site the page is on,
// only while the vault is unlocked, and only when exactly one account is linked there.
(() => {
  if (globalThis.__authvaultAuto) return;
  globalThis.__authvaultAuto = true;
  const F = globalThis.AuthVaultFill;
  if (!F || !globalThis.chrome || !chrome.runtime || !chrome.runtime.id) return;

  let busy = false, stopped = false, timer = 0;
  const filled = new WeakSet();

  async function attempt() {
    if (busy || stopped) return;
    const plan = F.find();
    if (!plan) return;
    const first = plan.type === 'single' ? plan.el : plan.els[0];
    if (filled.has(first) || !F.isEmpty(plan)) return;
    busy = true;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'av:code' });
      if (res && res.ok) { F.fillPlan(plan, res.code); filled.add(first); }
      else if (res) stop(); // locked / disabled / ambiguous / not linked: nothing more to do here
    } catch { /* extension reloaded or asleep */ }
    finally { busy = false; }
  }

  function stop() { stopped = true; observer.disconnect(); clearTimeout(timer); }

  const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(attempt, 300); });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(stop, 120000); // single-page apps get two minutes to show the code field
  attempt();
})();

const chrome = globalThis.browser ?? globalThis.chrome;
// Enterprise policy, read from chrome.storage.managed (set by an administrator through
// Chrome policy / MDM / Group Policy). On an unmanaged browser every value is the default.
// Schema: managed_schema.json. Documentation: docs/ENTERPRISE.md

export const POLICY_DEFAULTS = Object.freeze({
  autofillMode: 'enabled',       // 'enabled' | 'clickOnly' | 'disabled'
  autoLockMinutes: null,         // 1..1440 forces the auto-lock timeout (users cannot change it)
  updateChannel: 'stable',       // 'stable' | 'prerelease' | 'disabled' (disabled = no update check, IT deploys updates)
  allowExport: true,             // false hides backup export
  requireMasterPassword: false,  // true forces encryption before accounts can be added
});

export function normalizePolicy(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const p = { ...POLICY_DEFAULTS };
  if (['enabled', 'clickOnly', 'disabled'].includes(r.autofillMode)) p.autofillMode = r.autofillMode;
  if (Number.isInteger(r.autoLockMinutes) && r.autoLockMinutes >= 1 && r.autoLockMinutes <= 1440) p.autoLockMinutes = r.autoLockMinutes;
  if (['stable', 'prerelease', 'disabled'].includes(r.updateChannel)) p.updateChannel = r.updateChannel;
  if (typeof r.allowExport === 'boolean') p.allowExport = r.allowExport;
  if (typeof r.requireMasterPassword === 'boolean') p.requireMasterPassword = r.requireMasterPassword;
  p.managed = Object.keys(r).some((k) => k in POLICY_DEFAULTS);
  return p;
}

export async function getPolicy() {
  try {
    return normalizePolicy(await chrome.storage.managed.get(null));
  } catch {
    return normalizePolicy({}); // managed storage unavailable -> unmanaged
  }
}

const chrome = globalThis.browser ?? globalThis.chrome;
import { checkForUpdate, downloadAndVerify } from '../lib/update.js';
import { getPolicy } from '../lib/policy.js';
import { RELEASES_URL } from '../lib/config.js';
import { $, h } from './components.js';
import { download } from './transfer.js';

export async function updateFlow() {
  const out = $('#update-result');
  out.textContent = 'Checking…';
  try {
    const pol = await getPolicy();
    const r = await checkForUpdate({ currentVersion: chrome.runtime.getManifest().version, channel: pol.updateChannel });
    out.textContent = '';
    if (!r.available) { out.textContent = `You're up to date (v${r.current}).`; return; }
    out.append(h('p', {}, `Version ${r.latest} is available (you have ${r.current}).`));
    if (!r.digest) out.append(h('p', {}, 'No checksum published. Automatic download unavailable.'));
    if (!r.digest || !r.assetUrl || chrome.runtime.getURL('').startsWith('moz-extension:') || chrome.runtime.getURL('').startsWith('safari-web-extension:')) {
      out.append(h('a', { href: r.pageUrl || RELEASES_URL, target: '_blank', rel: 'noopener' }, 'Open release page'));
      return;
    }
    const btn = h('button', { class: 'btn small primary', onclick: () => downloadFlow(r, btn, out) }, `Download v${r.latest}`);
    out.append(h('div', { class: 'btn-row' }, btn));
  } catch (ex) { out.textContent = ex.message || 'Update check failed.'; }
}

async function downloadFlow(r, btn, out) {
  let temporary = [];
  btn.disabled = true;
  const msg = h('p', {}, 'Downloading…');
  out.append(msg);
  try {
    if ((await getPolicy()).updateChannel === 'disabled') throw new Error('Updates disabled by policy.');
    const origins = ['https://github.com/*', 'https://release-assets.githubusercontent.com/*'];
    const granted = (await chrome.permissions.getAll()).origins || [];
    if (!await chrome.permissions.request({ origins })) throw new Error('Download permission declined.');
    temporary = origins.filter(origin => !granted.includes(origin));
    const { blob, filename } = await downloadAndVerify(r);
    download(filename, blob);
    msg.textContent = 'Checksum verified. Download started for ' + filename;
    out.append(h('p', {}, 'Now unzip it over your AuthVault folder (replace all files), then click Reload.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn small', onclick: () => chrome.runtime.reload() }, 'Reload extension')));
  } catch (ex) { msg.textContent = ex.message || 'Download failed.'; btn.disabled = false; }
  finally {
    const { avPatterns = [] } = await chrome.storage.local.get('avPatterns');
    const origins = temporary.filter(origin => !avPatterns.includes(origin));
    if (origins.length) await chrome.permissions.remove({ origins });
  }
}

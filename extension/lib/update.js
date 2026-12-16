// "Check for updates": asks the GitHub Releases API whether a newer AuthVault exists.
// Runs only when the user clicks the button. Chrome cannot replace an extension that was
// installed from a folder, so the result is a download link + instructions, not a silent install.
import { REPO, REPO_URL, RELEASES_API } from './config.js';

/** "v1.2.3-beta.1" -> { core: [1,2,3], pre: ['beta', 1] } | null */
export function parseVersion(v) {
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(String(v || '').trim());
  if (!m) return null;
  const core = [m[1], m[2], m[3] || 0, m[4] || 0].map(Number);
  const pre = m[5] ? m[5].split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [];
  return { core, pre };
}

/** semver-style compare: -1, 0, 1 (a pre-release is lower than its release). */
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) throw new Error(`Invalid version: ${!x ? a : b}`);
  for (let i = 0; i < 4; i++) if (x.core[i] !== y.core[i]) return x.core[i] < y.core[i] ? -1 : 1;
  if (!x.pre.length && !y.pre.length) return 0;
  if (!x.pre.length) return 1;
  if (!y.pre.length) return -1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    if (typeof p === 'number' && typeof q === 'number') return p < q ? -1 : 1;
    if (typeof p === 'number') return -1;
    if (typeof q === 'number') return 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

const PAGE_PREFIX = `${REPO_URL}/`;
const ASSET_PREFIX = `${REPO_URL}/releases/download/`;

function summarize(rel, currentVersion) {
  const latest = String(rel.tag_name || '').replace(/^v/, '');
  const asset = (rel.assets || []).find(a => a.name === 'authvault-v' + latest + '.zip');
  // Never trust URLs from the network blindly: only ever offer links that stay inside this repository.
  const pageUrl = typeof rel.html_url === 'string' && rel.html_url.startsWith(PAGE_PREFIX) ? rel.html_url : `${REPO_URL}/releases`;
  const assetUrl = asset && typeof asset.browser_download_url === 'string' && asset.browser_download_url === ASSET_PREFIX + rel.tag_name + '/' + asset.name
    ? asset.browser_download_url : '';
  const digest = asset && /^sha256:[0-9a-f]{64}$/i.test(asset.digest || '') ? asset.digest.slice(7).toLowerCase() : '';
  return {
    current: currentVersion,
    latest,
    available: compareVersions(latest, currentVersion) > 0,
    name: String(rel.name || rel.tag_name || ''),
    notes: String(rel.body || '').slice(0, 1500),
    prerelease: !!rel.prerelease,
    pageUrl, assetUrl, assetName: asset ? asset.name : '', digest,
  };
}

/**
 * @param {{currentVersion:string, channel?:'stable'|'prerelease'|'disabled', fetchImpl?:Function}} o
 */
export async function checkForUpdate({ currentVersion, channel = 'stable', fetchImpl = globalThis.fetch }) {
  if (channel === 'disabled') throw new Error('Update checks are disabled by your administrator.');
  const url = channel === 'prerelease' ? `${RELEASES_API}?per_page=15` : `${RELEASES_API}/latest`;
  let res;
  try {
    res = await fetchImpl(url, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  } catch {
    throw new Error('Could not reach GitHub. Check your connection (or proxy / firewall) and try again.');
  }
  if (res.status === 404) throw new Error(`No releases are published yet at github.com/${REPO}.`);
  if (res.status === 403 || res.status === 429) throw new Error('GitHub is rate-limiting requests. Try again in a few minutes.');
  if (!res.ok) throw new Error(`GitHub answered with an error (HTTP ${res.status}).`);
  const data = await res.json();
  let rel = data;
  if (channel === 'prerelease') {
    const list = (Array.isArray(data) ? data : []).filter((r) => !r.draft && parseVersion(r.tag_name));
    if (!list.length) throw new Error(`No releases are published yet at github.com/${REPO}.`);
    rel = list.reduce((best, r) => (compareVersions(r.tag_name, best.tag_name) > 0 ? r : best));
  }
  if (!rel || !parseVersion(rel.tag_name)) throw new Error('GitHub returned an unexpected response.');
  return summarize(rel, currentVersion);
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Downloads the release zip and checks its SHA-256 against the hash GitHub published.
 * Returns { blob, filename, verified }. Throws if the hash is known and does not match.
 * `verified:false` means GitHub published no hash for this asset (caller should warn).
 */
export async function downloadAndVerify(info, { fetchImpl = globalThis.fetch } = {}) {
  if (!info || !info.assetUrl || !info.assetUrl.startsWith(ASSET_PREFIX)) throw new Error('This release has no downloadable zip.');
  let res;
  try { res = await fetchImpl(info.assetUrl, { cache: 'no-store' }); }
  catch { throw new Error('Download failed. Check your connection and try again.'); }
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`);
  const buf = await res.arrayBuffer();
  if (!buf.byteLength) throw new Error('Download failed: empty file.');
  const digest = hex(await crypto.subtle.digest('SHA-256', buf));
  if (info.digest && digest !== info.digest) throw new Error('Download failed verification: the file does not match the hash GitHub published. It was discarded.');
  return { blob: new Blob([buf], { type: 'application/zip' }), filename: info.assetUrl.split('/').pop(), verified: !!info.digest };
}

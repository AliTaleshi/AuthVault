const chrome = globalThis.browser ?? globalThis.chrome;
import { getPolicy } from '../lib/policy.js';
import { getInfo } from '../lib/vault.js';
import { hostFromUrl } from '../lib/domains.js';
import { generateTOTP } from '../lib/totp.js';

export async function fillAccount(account, dialog) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = hostFromUrl(tab?.url);
  if (!host) throw new Error('Open an HTTPS sign-in page first.');
  if (!await dialog({ title: 'Fill code on ' + host + '?',
    message: 'Share the current code for ' + [account.issuer, account.name].filter(Boolean).join(' · ') + ' with this site?',
    okLabel: 'Fill code' })) return;
  if ((await getPolicy()).autofillMode === 'disabled') throw new Error('Filling disabled by policy.');
  if (!(await getInfo()).unlocked) throw new Error('Vault is locked.');
  const target = { tabId: tab.id };
  await chrome.scripting.executeScript({ target, files: ['content/fill-core.js'] });
  const [result] = await chrome.scripting.executeScript({ target, args: [host, await generateTOTP(account)],
    func: (expected, code) => location.origin === 'https://' + expected && globalThis.AuthVaultFill.fill(code) });
  if (!result?.result) throw new Error('No empty verification field found.');
}

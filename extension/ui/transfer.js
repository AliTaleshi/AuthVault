import qrcode from '../lib/qrcode.js';
import { buildOtpauth } from '../lib/totp.js';
import { encryptBackup, decryptBackup, isEncryptedBackup } from '../lib/backup.js';
import { parseAccounts } from '../lib/accounts.js';
import { getPolicy } from '../lib/policy.js';
import { getInfo } from '../lib/vault.js';

export function qrCanvas(account) {
  const code = qrcode(0, 'M');
  code.addData(buildOtpauth(account), 'Byte');
  try { code.make(); } catch { throw new Error('Account too large for QR. Use a backup instead.'); }
  const canvas = document.createElement('canvas');
  canvas.className = 'export-qr';
  canvas.setAttribute('aria-label', 'Authenticator setup QR code');
  const count = code.getModuleCount(), size = 8;
  canvas.width = canvas.height = (count + 8) * size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) {
    if (code.isDark(y, x)) ctx.fillRect((x + 4) * size, (y + 4) * size, size, size);
  }
  return canvas;
}

export function download(filename, blob) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function checkExport() {
  if (!(await getPolicy()).allowExport) throw new Error('Export disabled by your administrator.');
  if (!(await getInfo()).unlocked) throw new Error('Vault is locked.');
}

export async function exportQr(account, dialog) {
  await checkExport();
  if (!await dialog({ title: 'Reveal setup QR?', message: 'Anyone who scans this QR code can generate your codes. Only show it to a device you control.', okLabel: 'Reveal QR' })) return;
  await checkExport();
  const canvas = qrCanvas(account);
  try {
    const save = await dialog({ title: [account.issuer, account.name].filter(Boolean).join(' · '),
      message: 'Scan with another authenticator. A saved PNG contains the unencrypted secret.',
      content: canvas, cancelLabel: 'Close', okLabel: 'Save PNG' });
    if (!save) return;
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    await checkExport();
    if (!blob) throw new Error('Could not create QR image.');
    download('authvault-setup.png', blob);
  } finally { canvas.width = 0; }
}

export async function exportAccounts(accounts, dialog, plain = false) {
  await checkExport();
  if (!accounts.length) throw new Error('Nothing to export yet');
  const result = await dialog(plain ? {
    title: 'Export unencrypted JSON?', danger: true, okLabel: 'Export plaintext',
    message: 'Anyone with the file can generate your codes. Store it securely.'
  } : {
    title: 'Encrypt backup', message: 'Choose a backup password. You will need it to restore these accounts.',
    fields: [{ name: 'password', label: 'Backup password (8+ characters)' }, { name: 'confirm', label: 'Confirm password' }],
    okLabel: 'Save backup',
    submit: ({ password, confirm }) => password.length < 8 ? 'Use at least 8 characters.' : password !== confirm ? 'Passwords do not match.' : null,
  });
  if (!result) return;
  const payload = { app: 'AuthVault', version: 1, exportedAt: new Date().toISOString(), accounts };
  const file = plain ? payload : await encryptBackup(payload, result.password);
  await checkExport();
  download('authvault-' + (plain ? 'plaintext-' : 'backup-') + payload.exportedAt.slice(0, 10) + '.json',
    new Blob([JSON.stringify(file)], { type: 'application/json' }));
}

export async function readBackup(file, dialog) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Backup exceeds 10 MB.');
  const text = (await file.text()).trim();
  let payload = /^[{\[]/.test(text) ? JSON.parse(text) : text;
  if (isEncryptedBackup(payload)) {
    const ok = await dialog({ title: 'Unlock backup', fields: [{ name: 'password', label: 'Backup password' }],
      okLabel: 'Import', submit: async ({ password }) => { payload = await decryptBackup(payload, password); } });
    if (!ok) return null;
  }
  return parseAccounts(payload);
}

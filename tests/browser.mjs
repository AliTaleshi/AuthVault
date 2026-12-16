import { chromium } from 'playwright';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const version = JSON.parse(readFileSync('extension/manifest.json')).version;
const dir = mkdtempSync(join(tmpdir(), 'authvault-test-'));
execFileSync('unzip', ['-q', 'dist/authvault-v' + version + '.zip', '-d', dir]);
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium', executablePath: process.env.CHROMIUM_PATH, headless: true,
  args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
});
try {
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 8000 });
  const page = await context.newPage();
  await page.setViewportSize({width:380,height:580});
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') console.log(m.text()); });
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.setDefaultTimeout(5000);
  await page.goto(new URL('/popup.html', worker.url()).href);
  const click = selector => page.locator(selector).click();
  const button = name => page.getByRole('button', { name, exact: true }).click();
  const visible = selector => page.locator(selector).waitFor({ state: 'visible' });
  if (process.env.DOC_SCREENSHOT) {
    await visible('.empty');
    await page.evaluate(async () => {
      const accounts = ['Example', 'Work', 'Personal'].map((issuer,i) => ({
        issuer, name:'demo@example.org', secret:['JBSWY3DPEHPK3PXP','GEZDGNBVGY3TQOJQ','MFRGGZDFMZTWQ2LK'][i], id:String(i), pinned:i === 0
      }));
      await chrome.storage.local.set({vault:{v:1, encrypted:false, accounts}});
    });
    await page.reload();
    await visible('.card:first-child');
    await page.waitForTimeout(500);
    await page.screenshot({path:'docs/accounts.png'});
    await page.evaluate(() => chrome.storage.local.clear());
    await page.reload();
  }
  await click('#btn-add');
  await page.fill('#f-issuer', 'Example');
  await page.fill('#f-name', 'Test user');
  await page.fill('#f-secret', 'JBSWY3DPEHPK3PXP');
  await click('#form-submit');
  await visible('.card');
  await page.locator('.card').hover();
  await click('[title="Export QR"]');
  await button('Reveal QR');
  await visible('canvas.export-qr');
  assert.equal(await page.evaluate(() => {
    const c = document.querySelector('canvas.export-qr');
    const data = c.getContext('2d').getImageData(0,0,c.width,c.height);
    return window.jsQR(data.data,c.width,c.height)?.data;
  }), 'otpauth://totp/Example:Test%20user?secret=JBSWY3DPEHPK3PXP&issuer=Example');
  const png = page.waitForEvent('download');
  await button('Save PNG');
  assert.equal((await png).suggestedFilename(), 'authvault-setup.png');
  await click('#btn-settings');
  await button('Encrypted backup');
  const password = 'testing-only';
  for (const name of ['password','confirm']) await page.fill('[data-name="' + name + '"]', password);
  const download = page.waitForEvent('download');
  await button('Save backup');
  const path = await (await download).path();
  const backup = readFileSync(path, 'utf8');
  assert.equal(JSON.parse(backup).encrypted, true);
  assert.ok(!backup.includes('JBSWY3DPEHPK3PXP'));
  await button('Set master password');
  for (const name of ['p1','p2']) await page.fill('[data-name="' + name + '"]', password);
  await button('Enable encryption');
  await visible('.badge.on');
  await click('#settings-back');
  await page.locator('.card').hover();
  await click('[title="Edit"]');
  await page.evaluate(async () => {
    const { session } = await chrome.storage.session.get('session');
    await chrome.storage.session.set({ session: { ...session, expires: Date.now() - 1 } });
  });
  await visible('#view-lock');
  assert.equal(await page.inputValue('#f-secret'), '');
  assert.equal(await page.locator('.card').count(), 0);
  await page.fill('#lock-password', password);
  await button('Unlock');
  await visible('.card');
  await click('#btn-settings');
  await page.evaluate(() => chrome.storage.session.set({avPendingScan:{text:'dummy'}}));
  await button('Erase all data');
  await button('Erase everything');
  await visible('.empty');
  assert.deepEqual(await page.evaluate(async () => [Object.keys(await chrome.storage.local.get(null)), Object.keys(await chrome.storage.session.get(null))]), [[],[]]);
  await click('#btn-settings');
  await page.setInputFiles('#import-input', {name:'backup.json', mimeType:'application/json', buffer:Buffer.from(backup)});
  await page.fill('[data-name=password]', password);
  await click('.modal button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#toast').textContent.startsWith('Imported'));
  await click('#settings-back');
  await visible('.card');
  assert.deepEqual(errors, []);
  console.log('Packaged Chromium extension passed setup, QR round trip, backup, lock, reset and restore.');
} finally {
  await context.close();
  rmSync(dir, {recursive:true,force:true});
}

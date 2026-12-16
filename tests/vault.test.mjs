import assert from 'node:assert/strict';
const mk = () => { const d = {}; return {
  get: async (k) => (typeof k === 'string' ? (k in d ? { [k]: structuredClone(d[k]) } : {}) : {}),
  set: async (o) => { for (const [k, v] of Object.entries(o)) d[k] = structuredClone(v); },
  clear: async () => { for (const k in d) delete d[k]; },
  remove: async (k) => { delete d[k]; }, _d: d }; };
globalThis.chrome = { storage: { local: mk(), session: mk() } };
const v = await import('../extension/lib/vault.js');

const accts = [{ id: '1', issuer: 'GitHub', name: 'a@b.c', secret: 'JBSWY3DPEHPK3PXP' }];
await v.save(accts);
assert.deepEqual(await v.load(), accts);
assert.deepEqual(await v.getInfo(), { encrypted: false, unlocked: true });

await v.setPassword('correct horse', 5);
assert.deepEqual(await v.getInfo(), { encrypted: true, unlocked: true });
assert.ok(!JSON.stringify(chrome.storage.local._d).includes('JBSWY3DPEHPK3PXP'), 'secret must not be stored in clear');
assert.deepEqual(await v.load(), accts);

accts.push({ id: '2', issuer: 'X', name: 'y', secret: 'GEZDGNBVGY3TQOJQ' });
await v.save(accts);
await v.lock();
assert.deepEqual(await v.getInfo(), { encrypted: true, unlocked: false });
await assert.rejects(v.load(), /locked/i);
await assert.rejects(v.unlock('wrong', 5), /Incorrect/);
assert.deepEqual(await v.unlock('correct horse', 5), accts);

await assert.rejects(v.changePassword('nope', 'new password', 5), /Incorrect/);
await v.changePassword('correct horse', 'new password', 5);
await v.lock();
await assert.rejects(v.unlock('correct horse', 5));
assert.deepEqual(await v.unlock('new password', 5), accts);

// auto-lock expiry
chrome.storage.session._d.session.expires = Date.now() - 1;
assert.deepEqual(await v.getInfo(), { encrypted: true, unlocked: false });

await v.unlock('new password', 0);
await v.removePassword('new password');
assert.deepEqual(await v.getInfo(), { encrypted: false, unlocked: true });
assert.deepEqual(await v.load(), accts);
await v.wipeEverything();
assert.deepEqual(await v.load(), []);
console.log('All vault tests passed ✔');

const policy = { requireMasterPassword: true, autoLockMinutes: 1 };
chrome.storage.managed = { get: async () => policy };
await assert.rejects(v.save(accts), /master password/);
await v.setPassword('test password', 0);
await v.save(accts);
assert.equal(chrome.storage.session._d.session.minutes, 1);
await assert.rejects(v.removePassword('test password'), /administrator/);
chrome.storage.session._d.session.expires = Date.now() - 5;
await v.saveSettings({theme:'dark',autoLockMin:0});
assert.equal(await v.sessionActive(true), false);
await v.unlock('test password', 0);
await Promise.all([v.sessionActive(true), v.lock()]);
assert.equal(await v.sessionActive(), false);
await v.unlock('test password', 5);
await chrome.storage.session.set({avPendingScan:{text:'dummy'}});
await Promise.all([v.sessionActive(true), v.wipeEverything()]);
assert.deepEqual(chrome.storage.session._d, {});
assert.deepEqual(chrome.storage.local._d, {});

import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const manifest = JSON.parse(readFileSync('extension/manifest.json'));
assert.equal(manifest.version, JSON.parse(readFileSync('package.json')).version);
assert.equal(manifest.manifest_version, 3);
assert.ok(manifest.description.length <= 132);
for (const path of [manifest.background.service_worker, manifest.action.default_popup, manifest.storage.managed_schema, ...Object.values(manifest.icons)]) {
  assert.ok(readFileSync('extension/' + path).length);
}
for (const dir of ['extension','tests','scripts']) {
  for (const path of readdirSync(dir, {recursive:true}).filter(p => /\.m?js$/.test(p))) {
    execFileSync(process.execPath, ['--check', dir + '/' + path]);
  }
}
assert.deepEqual(readFileSync('extension/lib/qrcode.js'), readFileSync('node_modules/qrcode-generator/dist/qrcode.mjs'));

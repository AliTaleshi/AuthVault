// Rewrites a Chrome MV3 manifest in place so Firefox accepts it.
import { readFileSync, writeFileSync } from 'node:fs';
const path = process.argv[2];
const m = JSON.parse(readFileSync(path, 'utf8'));
m.background = { scripts: [m.background.service_worker], type: 'module' };
delete m.minimum_chrome_version;
m.browser_specific_settings = { gecko: { id: 'authvault@alitaleshi.github.io', strict_min_version: '128.0' } };
writeFileSync(path, JSON.stringify(m, null, 2) + '\n');

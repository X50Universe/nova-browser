'use strict';

const path = require('node:path');
const os = require('node:os');
const { _electron: electron } = require('playwright-core');

(async () => {
  const t0 = Date.now();
  console.log('A: bat dau launch...');
  const app = await electron.launch({
    executablePath: path.join(__dirname, '..', 'dist', 'Nova Browser-1.0.0-portable.exe'),
    args: ['--user-data-dir=' + path.join(os.tmpdir(), 'nova-bench-pkg2')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
    timeout: 120000,
  });
  console.log('B: launch xong sau ' + (Date.now() - t0) + 'ms');
  const w = await app.firstWindow({ timeout: 90000 });
  console.log('C: window moi sau ' + (Date.now() - t0) + 'ms');
  await w.waitForSelector('#tabs', { timeout: 90000 });
  console.log('D: giao dien xuat hien sau ' + (Date.now() - t0) + 'ms');
  await app.close();
})().catch((e) => { console.error('LOI:', e && e.message); process.exit(1); });

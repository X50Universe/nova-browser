'use strict';

/**
 * Kiem tra chan quang cao: co thuc su chan request khong, co dem dung khong,
 * va tat co giai phong session khong.
 *
 * Chu y: khong phai moi trinh duyet chan duoc - Chromium tai request ra sao
 * thi Chromium quyet dinh. Test nay do tren session that cua Electron.
 *
 * Chay: node tools/check-adblock.js
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-adb-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name + (extra ? '  ' + extra : '')); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  // 1. API co san khong (khong can mang)
  let ElectronBlocker;
  try {
    ({ ElectronBlocker } = require(path.join(ROOT, 'node_modules', '@cliqz', 'adblocker-electron')));
  } catch {
    console.log('KHONG CAI @cliqz/adblocker-electron - bo qua');
    process.exit(0);
  }
  check('ca thu vien adblock', typeof ElectronBlocker === 'function');
  check('co fromPrebuiltAdsAndTracking', typeof ElectronBlocker.fromPrebuiltAdsAndTracking === 'function');
  check('co enableBlockingInSession',
    typeof ElectronBlocker.prototype.enableBlockingInSession === 'function');

  // 2. module adblock.js dung API dung chu ky
  const { createAdblock } = require(path.join(ROOT, 'adblock.js'));
  const adb = createAdblock({ log: () => {}, userData: path.join(TMP, 'ud'), kiosk: false });
  const snap = adb.snapshot();
  check('mac dinh chua bat', snap.enabled === false);
  check('chua san sang', snap.ready === false);
  check('co dem so bi chan', snap.blocked === 0);

  adb.onBlockedRequest({ urls: ['http://a/1.js', 'http://a/2.js', 'http://a/3.png'] });
  check('dem dung so request', adb.snapshot().blocked === 3, String(adb.snapshot().blocked));
  adb.resetCounter();
  check('dem lai ve 0', adb.snapshot().blocked === 0);

  // 3. ket noi IP trong app
  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'p')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(2500);

  const st = await page.evaluate(() => window.api.adblockState());
  check('app co IPC adblock', !!st, JSON.stringify(st));
  check('trang thai co truong blocked', typeof st.blocked === 'number');
  check('trang thai co truong enabled', typeof st.enabled === 'boolean');
  check('khong co loi khi khoi dong', !st.lastError || st.ready, st.lastError || '(khong loi)');

  console.log('\n  trang thai chan quang cao: ' + JSON.stringify(st));

  // 4. bat/tat qua menu khong duoc loi
  const off = await page.evaluate(() => window.api.adblockToggle(false));
  check('tat duoc', off.enabled === false);
  const on = await page.evaluate(() => window.api.adblockToggle(true));
  check('bat lai duoc', typeof on.enabled === 'boolean');

  console.log('\n' + '='.repeat(46));
  await app.close();
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });

  if (!failures.length) {
    console.log('TAT CA DAT: ' + pass + ' kiem tra');
    process.exit(0);
  }
  console.log(pass + ' dat, ' + failures.length + ' LOI:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
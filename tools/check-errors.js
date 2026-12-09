'use strict';

/**
 * Kiem tra luroi an toan loi.
 *
 * Ly do: trong mot ngay tim duoc ba loi ma khong cai nao hien gi len man
 * hinh. Handler bi goi sai ham, tien ich nap sai session, listener gan
 * muon. Tat ca deu "bam khong co tac dung" ma khong ai thay.
 *
 * Bai nay phai chung minh ba thu:
 *   1. loi promise bi tu cho -> co thong bao
 *   2. loi nem ra (throw) -> co thong bao
 *   3. loi lap lai lien tiep -> khong lam treo, khong tran man hinh
 *   4. main process that su dang lang nghe (kiem tra tinh, vi khong
 *      co duong nao gay loi o main trong khoi thuong de bam vao)
 *
 * Chay: node tools/check-errors.js
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-err-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

const toastText = (page) => page.evaluate(() => {
  const t = document.querySelector('#toast');
  return t && !t.hidden ? t.textContent : '';
});

const waitToast = async (page, want, ms = 6000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await toastText(page);
    if (s.includes(want)) return s;
    await page.waitForTimeout(150);
  }
  return '';
};

(async () => {
  // ---------------------------------------------- 4. main that su lang nghe
  console.log('\n1. main process co bat loi o cap tien trinh');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  check('bat unhandledRejection',
    /process\.on\(['"]unhandledRejection['"]/.test(mainSrc));
  check('bat uncaughtException',
    /process\.on\(['"]uncaughtException['"]/.test(mainSrc));

  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'u')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1500);

  // ------------------------------------------------------ 1. promise bi cho
  console.log('\n2. promise bi tu cho -> nguoi dung phai thay');
  await page.evaluate(() => { Promise.reject(new Error('LOI_THU_NGHIEM_AAA')); });
  let t = await waitToast(page, 'LOI_THU_NGHIEM_AAA');
  check('da hien thong bao loi promise', !!t, 'toast=' + JSON.stringify(t));
  check('co nhan "Loi"', t.startsWith('L\u1ed7i:'), JSON.stringify(t.slice(0, 20)));

  // -------------------------------------------------------- 2. nem loi (throw)
  console.log('\n3. nem loi ra -> nguoi dung phai thay');
  await page.waitForTimeout(3200);   // cho qua han 3 giay cua chong spam
  await page.evaluate(() => {
    setTimeout(() => { throw new Error('BOI_SIEU_BBB'); }, 0);
  });
  t = await waitToast(page, 'BOI_SIEU_BBB');
  check('da hien thong bao loi nem', !!t, 'toast=' + JSON.stringify(t));

  // ----------------------------------------------------------- 3. loi lap lai
  console.log('\n4. loi lap lai lien tiep khong duoc lam treo');
  await page.evaluate(() => {
    for (let i = 0; i < 40; i++) Promise.reject(new Error('TRAN_LOI_CCC'));
  });
  await page.waitForTimeout(1500);
  const stillUp = await page.evaluate(() => !document.querySelector('#tabs').hidden);
  check('app van con song', stillUp);
  const dump = await page.evaluate(() => ({
    toast: document.querySelector('#toast').textContent,
    tabs: document.querySelectorAll('#tabs .tab').length,
  }));
  check('van co it nhat mot tab', dump.tabs >= 1, 'co ' + dump.tabs);
  t = await toastText(page);
  check('thong bao khong bi nham nhieu lan nhau', !/CCC.*CCC/s.test(t), JSON.stringify(t));

  // ---------------------------------------------------------- 5. thong diep dai
  console.log('\n5. thong diep qua dai phai bi cat, khong tran man hinh');
  await page.waitForTimeout(3200);
  await page.evaluate(() => {
    Promise.reject(new Error('D'.repeat(400)));
  });
  await page.waitForTimeout(1200);
  t = await toastText(page);
  check('da cat ngan', t.length > 0 && t.length <= 100, 'do dai ' + t.length);
  check('khong cat mat chu', t.endsWith('...'), JSON.stringify(t.slice(-6)));

  await app.close();
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });

  console.log('\n' + '='.repeat(46));
  if (!failures.length) {
    console.log('TAT CA DAT: ' + pass + ' kiem tra');
    process.exit(0);
  }
  console.log(pass + ' dat, ' + failures.length + ' LOI:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });

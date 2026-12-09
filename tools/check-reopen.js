'use strict';

/**
 * Kiem tra Ctrl+Shift+T: khoi phuc dung tab vua dong.
 *
 * Phai khoi phuc ca: dia chi, vi tri, trang thai ghim, trang thai an danh.
 * Truoc day chi nho URL nen tab ghim bi mo nhu tab thuong.
 *
 * Chay: node tools/check-reopen.js
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-reopen-'));
const PAGE = path.join(TMP, 'trang.html');
fs.writeFileSync(PAGE, '<!DOCTYPE html><title>Trang Thu Nghiem</title><h1>TN</h1>', 'utf8');
const PAGE_URL = 'file:///' + PAGE.replace(/\\/g, '/');

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name + (extra ? '  ' + extra : '')); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'p')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1000);

  const tabs = () => page.evaluate(() =>
    [...document.querySelectorAll('#tabs .tab')].map((e) => ({
      title: e.querySelector('.title').textContent.trim(),
      pinned: e.classList.contains('pinned'),
      active: e.classList.contains('active'),
      asleep: e.classList.contains('asleep'),
    })));

  const newTab = async () => {
    await page.locator('#new-tab').click();
    await page.waitForTimeout(400);
  };

  const nav = async (u) => {
    await page.locator('#url').click();
    await page.locator('#url').fill(u);
    await page.locator('#url').press('Enter');
    await page.waitForTimeout(1300);
  };

  const menuAction = async (act) => {
    await page.locator('#btn-menu').click();
    await page.waitForSelector('#menu:not([hidden])');
    await page.locator(`.mi[data-act="${act}"]`).click();
    await page.waitForTimeout(700);
  };

  // Tab ghim an nut "x", nen dung chuot giua (app ho tro dong tab khi bam giua)
  const closeAt = async (i) => {
    await page.locator('#tabs .tab').nth(i).click({ button: 'middle' });
    await page.waitForTimeout(600);
  };

  console.log('\n1. chuan bi 3 tab, tab giua co trang that');
  await newTab();
  await newTab();
  const before = await tabs();
  check('co 3 tab', before.length === 3, before.length + ' tab');

  await page.locator('#tabs .tab').nth(1).click();
  await page.waitForTimeout(300);
  await nav(PAGE_URL);
  const withPage = await tabs();
  check('tab giua da co tieu de trang',
    withPage[1].title === 'Trang Thu Nghiem', withPage[1].title);

  console.log('\n2. dong tab giua');
  await closeAt(1);
  const afterClose = await tabs();
  check('con 2 tab', afterClose.length === 2, afterClose.length + ' tab');
  check('tab bi dong da bien mat',
    !afterClose.some((t) => t.title === 'Trang Thu Nghiem'),
    afterClose.map((t) => t.title).join(' | '));

  console.log('\n3. mo lai (Khoi phuc tab da dong)');
  await menuAction('reopen');
  const afterReopen = await tabs();
  check('da khoi phuc 1 tab', afterReopen.length === 3, afterReopen.length + ' tab');
  check('noi dung dung tab bi dong',
    afterReopen.some((t) => t.title === 'Trang Thu Nghiem'),
    afterReopen.map((t) => t.title).join(' | '));
  check('khoi phuc ve DUNG vi tri (giua)',
    afterReopen[1].title === 'Trang Thu Nghiem',
    afterReopen.map((t) => t.title).join(' | '));
  check('khoi phuc xong thi tab do active', afterReopen[1].active);

  console.log('\n4. ghim tab roi dong, mo lai van phai ghim');
  await page.locator('#tabs .tab').nth(2).click();
  await page.waitForTimeout(300);
  await nav('file:///' + PAGE.replace(/\\/g, '/').replace('trang.html', 'trang.html'));
  await page.locator('#btn-menu').click();
  await page.waitForSelector('#menu:not([hidden])');
  await page.locator('.mi[data-act="pin"]').click();
  await page.waitForTimeout(600);
  const pinned = await tabs();
  check('da ghim tab', pinned.some((t) => t.pinned));

  const pinnedIdx = pinned.findIndex((t) => t.pinned);
  await closeAt(pinnedIdx);
  const noPinned = await tabs();
  check('dong xong thi mat tab ghim', !noPinned.some((t) => t.pinned));

  await menuAction('reopen');
  const backPinned = await tabs();
  const backIdx = backPinned.findIndex((t) => t.pinned);
  check('tab khoi phuc van con ghim', backIdx >= 0, backPinned.map((t) => t.title).join(' | '));
  check('tab ghim o dau danh sach', backIdx === 0, 'vi tri ' + backIdx);
  check('van la 3 tab', backPinned.length === 3, backPinned.length + ' tab');

  console.log('\n' + '='.repeat(46));
  if (!failures.length) {
    console.log('TAT CA DAT: ' + pass + ' kiem tra');
    await app.close();
    fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });
    process.exit(0);
  }
  console.log(pass + ' dat, ' + failures.length + ' LOI:');
  for (const f of failures) console.log('  - ' + f);
  console.log('Thu muc tam: ' + TMP);
  await app.close();
  process.exit(1);
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
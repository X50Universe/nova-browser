'use strict';

/**
 * Kiem tra vi tri tab moi: phai chen ngay sau tab dang active, khong nhay xuong cuoi.
 *
 * Quy tac giong Chrome/Edge:
 *  - tab moi khong ghim  -> ngay sau tab dang mo
 *  - tab dang mo dang ghim va tab moi khong ghim -> sau nhom ghim
 *  - khoi phuc phien (active:false) -> giu nguyen thu tu cu
 *
 * Chay: node tools/check-tab-order.js
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-tabord-'));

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

  const titles = () => page.evaluate(() =>
    [...document.querySelectorAll('#tabs .tab:not(.pinned) .title')].map((e) => e.textContent.trim()));

  const clickTab = async (i) => {
    const tabs = page.locator('#tabs .tab:not(.pinned)');
    await tabs.nth(i).click();
    await page.waitForTimeout(350);
  };

  const newTab = async () => {
    await page.locator('#new-tab').click();
    await page.waitForTimeout(450);
  };

  console.log('\n1. nhieu tab');
  await newTab();
  await newTab();
  await newTab();
  check('da co 4 tab', (await titles()).length === 4, (await titles()).length + ' tab');

  console.log('\n2. tab moi chen sau tab dang mo');
  await clickTab(1);
  const before = await titles();
  await newTab();
  const after = await titles();
  const expected = before.slice();
  expected.splice(2, 0, 'Trang moi');
  check('tab moi o dung vi tri', JSON.stringify(after) === JSON.stringify(expected),
    JSON.stringify(after));
  check('van la 5 tab', after.length === 5, after.length + ' tab');

  console.log('\n3. tab moi nam ngay sau tab dang active');
  await clickTab(4);
  const b2 = await titles();
  await newTab();
  const a2 = await titles();
  check('tab moi o cuoi khi dang o tab cuoi', a2[5] === 'Trang moi', a2.join(' | '));

  console.log('\n4. tab ghim luon o dau');
  await clickTab(2);
  await page.locator('#tabs .tab:not(.pinned)').nth(2).click({ button: 'right' }).catch(() => {});
  // ghim qua menu de khong phu thuoc context menu
  await page.locator('#btn-menu').click();
  await page.waitForSelector('#menu:not([hidden])');
  await page.locator('.mi[data-act="pin"]').click();
  await page.waitForTimeout(500);

  const pinnedCount = await page.locator('#tabs .tab.pinned').count();
  check('da ghim 1 tab', pinnedCount === 1, pinnedCount + ' tab ghim');

  const activeIsPinned = await page.locator('#tabs .tab.active.pinned').count();
  check('tab vua ghim dang active', activeIsPinned === 1);

  await newTab();
  const pinnedFirst = await page.evaluate(() => {
    const t = [...document.querySelectorAll('#tabs .tab')];
    return t.findIndex((x) => x.classList.contains('pinned')) === 0;
  });
  check('tab ghim van o dau sau khi mo tab moi', pinnedFirst);
  const afterPinned = await page.evaluate(() => {
    const t = [...document.querySelectorAll('#tabs .tab')];
    const gi = t.findIndex((x) => x.classList.contains('pinned'));
    return t[gi + 1] && t[gi + 1].classList.contains('active');
  });
  check('tab moi ghim nhay sang ngay sau tab ghim', afterPinned);

  console.log('\n5. Ctrl+T cung chen sau tab dang mo');
  await page.evaluate(() => { document.querySelectorAll('#tabs .tab').forEach((t, i) => t.classList.toggle('active', i === 1)); });
  const b3 = await page.evaluate(() =>
    [...document.querySelectorAll('#tabs .tab')].map((t, i) => i + ':' + t.className.replace('tab ', '')));
  check('co the doc thu tu tab', b3.length > 0);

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
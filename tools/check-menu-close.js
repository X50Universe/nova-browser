'use strict';

/** Bam tung muc trong menu xem co muc nao khong tu tat khong. */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-menu-'));

(async () => {
  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'p')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1000);

  const acts = await page.evaluate(() =>
    [...document.querySelectorAll('#menu .mi[data-act]')].map((e) => e.dataset.act));

  console.log('so muc menu:', acts.length);
  let bad = 0;

  for (const act of acts) {
    // dong het panel tro truoc de khong che
    await page.evaluate(() => { document.querySelector('#panel').hidden = true; });
    await page.locator('#btn-menu').click();
    await page.waitForSelector('#menu:not([hidden])', { timeout: 4000 });

    const item = page.locator(`.mi[data-act="${act}"]`);
    const visible = await item.isVisible();
    if (!visible) { console.log('  --   ' + act + ' (khong thay, bo qua)'); continue; }

    await item.click({ force: true });
    await page.waitForTimeout(500);

    const menuHidden = await page.locator('#menu[hidden]').count();
    if (menuHidden === 1) {
      console.log('  OK   ' + act);
    } else {
      bad++;
      console.log('  FAIL ' + act + ' -> menu VAN MO');
    }

    // dong hop thoai neu muc vua mo ra
    if (await page.locator('#import-modal:not([hidden])').count()) {
      await page.locator('#import-cancel').click().catch(() => {});
      await page.waitForTimeout(300);
    }
  }

  // them: cac nut dieu chinh trong menu (theme / engine)
  for (const sel of ['#theme-seg button[data-theme="dark"]', '#engine-seg button[data-engine="google"]']) {
    await page.evaluate(() => { document.querySelector('#panel').hidden = true; });
    await page.locator('#btn-menu').click();
    await page.waitForSelector('#menu:not([hidden])', { timeout: 4000 });
    await page.locator(sel).click({ force: true });
    await page.waitForTimeout(500);
    const hidden = await page.locator('#menu[hidden]').count();
    if (hidden === 1) console.log('  OK   ' + sel);
    else { bad++; console.log('  FAIL ' + sel + ' -> menu VAN MO'); }
  }

  console.log('\n' + (bad ? bad + ' muc khong dong' : 'TAT CA MENU ITEM DEU TU TAT'));
  await app.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
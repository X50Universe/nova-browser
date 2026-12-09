'use strict';

/**
 * Kiem thu giao dien that bang Playwright + Electron.
 * Mo app that, thao tac nhu nguoi dung, kiem tra ket qua.
 * Chi dung trang file:// va trang noi bo nen khong can mang.
 *
 * Chay: npm run test:ui
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-uitest-'));

// trang mau de kiem thu dieu huong - file cuc bo, khong can internet
const SAMPLE = path.join(TMP, 'sample.html');
fs.writeFileSync(SAMPLE, `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Trang mau</title></head>
<body style="font-family:sans-serif;padding:40px">
<h1 id="tieude">Trang mau</h1>
<a id="link" href="https://example.com/duong-dan">Sang trang khac</a>
</body></html>`, 'utf8');

let pass = 0;
const failures = [];

function check(name, cond, extra) {
  if (cond) {
    pass++;
    console.log('  OK   ' + name);
  } else {
    failures.push(name + (extra ? ' — ' + extra : ''));
    console.log('  FAIL ' + name + (extra ? ' — ' + extra : ''));
  }
}

const fileUrl = 'file:///' + SAMPLE.replace(/\\/g, '/');
const OTHER = 'file:///' + path.join(TMP, 'other.html').replace(/\\/g, '/');
fs.writeFileSync(path.join(TMP, 'other.html'), '<!DOCTYPE html><title>Trang hai</title><h1>Trang 2</h1>', 'utf8');

async function run() {
  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'profile')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });

  const page = await app.firstWindow();
  await page.waitForSelector('#tabs', { timeout: 20000 });
  await page.waitForTimeout(1200);

  // Luu y: phim tat cua Electron Menu duoc xu ly o tien trinh browser tu ban
  // phim that, nen Playwright (gui key qua CDP thang vao renderer) KHONG kich
  // hoat duoc. Test nay di qua menu item - dung duong danh that cua nguoi dung.
  async function menuClick(selector) {
    await page.locator('#btn-menu').click();
    await page.waitForSelector('#menu:not([hidden])', { timeout: 5000 });
    await page.locator(selector).click();
    await page.waitForTimeout(900);
  }

  async function tabsCount() {
    return page.locator('#tabs .tab').count();
  }

  console.log('\n1. khoi dong');
  check('co it nhat 1 tab', await tabsCount() >= 1);
  check('tab strip o duoi theo mac dinh', await page.locator('body.tabs-bottom').count() === 1);
  check('trang moi hien thi', await page.locator('#newtab:not([hidden])').count() === 1);
  check('co dong ho trong thanh trang thai', /^\d{1,2}:\d{2}$/.test((await page.locator('#clock').innerText()).trim()));

  console.log('\n2. dieu huong bang o dia chi');
  await page.locator('#url').click();
  await page.locator('#url').fill(fileUrl);
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(1800);
  check('trang moi da an', await page.locator('#newtab:not([hidden])').count() === 0);
  const activeTitle = await page.locator('#tabs .tab.active .title').innerText();
  check('tab lay dung tieu de trang', activeTitle.includes('Trang mau'), activeTitle);
  check('o dia chi hien duong dan', (await page.locator('#url').inputValue()).includes('sample.html'));
  check('co webview trong slot', await page.locator('#slots webview').count() === 1);

  console.log('\n3. mo tab moi');
  const before = await tabsCount();
  await menuClick('.mi[data-act="newtab"]');
  check('them duoc 1 tab', await tabsCount() === before + 1, `${before} -> ${await tabsCount()}`);

  console.log('\n4. ghim tab');
  await menuClick('.mi[data-act="pin"]');
  check('tab active duoc ghim', await page.locator('#tabs .tab.active.pinned').count() === 1);
  check('tab ghim khong con hien tieu de',
    await page.locator('#tabs .tab.active.pinned .title').isVisible() === false);
  check('tab ghim thu hep lai',
    (await page.locator('#tabs .tab.active').boundingBox()).width < 80,
    String(Math.round((await page.locator('#tabs .tab.active').boundingBox()).width)));
  await menuClick('.mi[data-act="pin"]');
  check('bo ghim duoc', await page.locator('#tabs .tab.active.pinned').count() === 0);

  console.log('\n5. tab an danh');
  await menuClick('.mi[data-act="incognito"]');
  check('hien nhan Incognito', await page.locator('#incog-badge:not([hidden])').count() === 1);
  check('tab an danh co dau', await page.locator('#tabs .tab.active.incognito').count() === 1);

  console.log('\n6. trang lich su noi bo');
  await page.locator('#url').click();
  await page.locator('#url').fill('nova://history');
  await page.locator('#url').press('Enter');
  await page.waitForSelector('#intpage:not([hidden])', { timeout: 8000 }).catch(() => {});
  check('trang lich su hien ra', await page.locator('#intpage:not([hidden])').count() === 1);
  check('khong con webview o trang noi bo', await page.locator('#slots .slot.active webview').count() === 0);

  console.log('\n7. lui ve trang truoc (nut Back)');
  check('nut Back duoc bat', (await page.locator('#btn-back').isDisabled()) === false);
  await page.locator('#btn-back').click();
  await page.waitForTimeout(1300);
  check('da lui khoi trang lich su', await page.locator('#intpage:not([hidden])').count() === 0);

  console.log('\n8. doi giao dien va cong cu tim kiem');
  await menuClick('#theme-seg button[data-theme="dark"]');
  check('chuyen sang toi', await page.locator('html[data-theme="dark"]').count() === 1);
  await menuClick('#theme-seg button[data-theme="system"]');
  await menuClick('#engine-seg button[data-engine="google"]');
  const engineOn = await page.evaluate(() => {
    const b = document.querySelector('#engine-seg button.on');
    return b ? b.dataset.engine : 'khong co';
  });
  check('cong cu tim kiem doi sang Google', engineOn === 'google', engineOn);
  await menuClick('#engine-seg button[data-engine="bing"]');

  console.log('\n9. chuyen tab len / xuong');
  await menuClick('.mi[data-act="tabspos"]');
  check('chuyen tab len tren', await page.locator('body.tabs-top').count() === 1);
  await menuClick('.mi[data-act="tabspos"]');
  check('chuyen tab xuong duoi', await page.locator('body.tabs-bottom').count() === 1);

  console.log('\n10. dong tab');
  const tabsBefore = await tabsCount();
  await page.locator('#tabs .tab.active .close').click({ force: true });
  await page.waitForTimeout(900);
  check('dong duoc 1 tab', await tabsCount() === tabsBefore - 1, `${tabsBefore} -> ${await tabsCount()}`);

  console.log('\n11. phim tat duoc gan dung');
  const accels = await app.evaluate(async ({ Menu }) => {
    const found = {};
    const walk = (items) => {
      for (const it of items) {
        if (it.accelerator) found[it.label] = it.accelerator;
        if (it.submenu) walk(it.submenu.items);
      }
    };
    walk(Menu.getApplicationMenu().items);
    return found;
  });
  check('Ctrl+T gan cho Tab moi', accels['Tab moi'] === 'CmdOrCtrl+T', accels['Tab moi']);
  check('Ctrl+L gan thanh dia chi', accels['Vao thanh dia chi'] === 'CmdOrCtrl+L', accels['Vao thanh dia chi']);
  check('Ctrl+Shift+P gan ghim tab', accels['Ghim / bo ghim tab'] === 'CmdOrCtrl+Shift+P', accels['Ghim / bo ghim tab']);
  check('Ctrl+Shift+N gan tab an danh', accels['Tab an danh moi'] === 'CmdOrCtrl+Shift+N', accels['Tab an danh moi']);
  check('F12 mo Developer Tools', accels['Developer Tools'] === 'F12', accels['Developer Tools']);
  check('Ctrl+Shift+W dong cua so', accels['Dong cua so'] === 'CmdOrCtrl+Shift+W', accels['Dong cua so']);
  check('Ctrl+Shift+S ngu tab', accels['Ngau tab hien tai'] === 'CmdOrCtrl+Shift+S', accels['Ngau tab hien tai']);

  console.log('\n13. khong trung phim tat giua cac muc menu');
  const dupes = await app.evaluate(async ({ Menu }) => {
    const seen = new Map();
    const dup = [];
    const walk = (items) => {
      for (const it of items) {
        if (it.accelerator) {
          // CmdOrCtrl = Control tren Windows, phai chuan hoa moi so sanh dung
          const key = it.accelerator
            .toLowerCase()
            .replace(/commandorcontrol|cmdorctrl/g, 'ctrl')
            .replace(/\s+/g, '');
          if (seen.has(key)) dup.push(`${it.accelerator}: "${seen.get(key)}" va "${it.label}"`);
          else seen.set(key, it.label);
        }
        if (it.submenu) walk(it.submenu.items);
      }
    };
    walk(Menu.getApplicationMenu().items);
    return dup;
  });
  check('khong co phim tat bi trung', dupes.length === 0, dupes.join(' | '));

  console.log('\n14. vuot mep phai de lui');
  // di chuyen 2 lan tren cung mot tab de co lich su: A -> B
  await page.locator('#url').click();
  await page.locator('#url').fill(fileUrl);
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(1300);
  await page.locator('#url').click();
  await page.locator('#url').fill(OTHER);
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(1300);
  const beforeSwipe = await page.evaluate(() => document.querySelector('#url').value);
  check('dang o trang B truoc khi vuot', beforeSwipe.includes('other.html'), beforeSwipe);

  const strip = await page.locator('#swipe-strip').boundingBox();
  check('co dai vuot o mep phai', !!strip && strip.width <= 24 && strip.width >= 16,
    strip ? Math.round(strip.width) + 'px' : 'khong co');

  const y = strip.y + strip.height / 2;
  const x1 = strip.x + strip.width / 2;
  await page.mouse.move(x1, y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(x1 - i * 20, y, { steps: 2 });
  check('hien chu thich khi dang vuot', await page.locator('#swipe-hint.on').count() === 1);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const afterSwipe = await page.evaluate(() => document.querySelector('#url').value);
  check('vuot xong bi lui ve trang A', afterSwipe.includes('sample.html'), afterSwipe);

  console.log('\n15. vuot qua ngan thi khong lui');
  await page.locator('#url').click();
  await page.locator('#url').fill(OTHER);
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(1300);
  await page.mouse.move(x1, y);
  await page.mouse.down();
  await page.mouse.move(x1 - 25, y, { steps: 3 });
  await page.mouse.up();
  await page.waitForTimeout(900);
  check('vuot duoi nguong giu nguyen trang',
    (await page.evaluate(() => document.querySelector('#url').value)).includes('other.html'));

  console.log('\n16. bat tat vuot mep phai');
  await menuClick('.mi[data-act="swipe"]');
  check('dai vuot bi an khi tat', await page.locator('body.no-swipe').count() === 1);
  await menuClick('.mi[data-act="swipe"]');
  check('dai vuot hien lai khi bat', await page.locator('body.no-swipe').count() === 0);

  console.log('\n17. dong menu');
  await page.locator('#btn-menu').click();
  await page.waitForSelector('#menu:not([hidden])');
  await page.locator('#omnibox').click();         // bam ra ngoai vung menu
  await page.waitForTimeout(400);
  check('bam ngoai menu thi menu tu tat', await page.locator('#menu[hidden]').count() === 1);

  await page.locator('#btn-menu').click();
  await page.waitForSelector('#menu:not([hidden])');
  await page.locator('#theme-seg button[data-theme="light"]').click();
  await page.waitForTimeout(400);
  check('chon muc trong menu thi menu tu tat', await page.locator('#menu[hidden]').count() === 1);

  await page.locator('#btn-menu').click();
  await page.waitForSelector('#menu:not([hidden])');
  await page.locator('#theme-seg button[data-theme="system"]').click();
  await page.waitForTimeout(300);
  check('chuyen ve Auto', await page.evaluate(() => {
    const b = document.querySelector('#theme-seg button.on');
    return !!b && b.dataset.theme === 'system';
  }));

  console.log('\n18. keo xuong de tai lai');
  await page.locator('#url').click();
  await page.locator('#url').fill(fileUrl);
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(1400);
  const pullBox = await page.locator('#pull-strip').boundingBox();
  check('co dai keo o mep tren', !!pullBox && pullBox.height <= 24,
    pullBox ? Math.round(pullBox.height) + 'px' : 'khong co');

  const px = pullBox.x + pullBox.width / 2;
  const py = pullBox.y + pullBox.height / 2;

  // keo ngan: khong duoc tai lai
  await page.mouse.move(px, py);
  await page.mouse.down();
  await page.mouse.move(px, py + 25, { steps: 3 });
  check('keo duoi nguong khong doi thanh tick', await page.locator('#pull-hint.armed').count() === 0);
  await page.mouse.up();
  await page.waitForTimeout(400);

  // keo du: duoc tai lai
  await page.mouse.move(px, py);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(px, py + i * 20, { steps: 2 });
  check('hien vong tron khi keo', await page.locator('#pull-hint.on').count() === 1);
  check('vuot nguong thi doi thanh tick', await page.locator('#pull-hint.armed').count() === 1);
  await page.mouse.up();
  await page.waitForTimeout(250);
  check('keo duoc thi co vong quay', await page.locator('#pull-hint.spinning').count() === 1);
  await page.waitForTimeout(1300);
  check('vong quay bien mat sau khi xong', await page.locator('#pull-hint.spinning').count() === 0);

  console.log('\n19. doi trang phan hoi nhanh');
  const t0 = Date.now();
  await page.locator('#url').click();
  await page.locator('#url').fill(OTHER);
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(1300);
  check('doi trang trong 3 giay', Date.now() - t0 < 3000, (Date.now() - t0) + ' ms');

  await page.screenshot({ path: path.join(TMP, 'cuoi.png') });
  console.log('\nAnh chup: ' + path.join(TMP, 'cuoi.png'));

  await app.close();
}

run()
  .then(() => {
    console.log('\n' + '='.repeat(46));
    if (!failures.length) {
      console.log('TAT CA DAT: ' + pass + ' kiem tra');
      try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* ignore */ }
      process.exit(0);
    }
    console.log(pass + ' dat, ' + failures.length + ' LOI:');
    for (const f of failures) console.log('  - ' + f);
    console.log('\nThu muc tam giu lai de xem: ' + TMP);
    process.exit(1);
  })
  .catch((err) => {
    console.error('\nLOI KHI CHAY TEST:', err.message);
    console.error('Thu muc tam: ' + TMP);
    process.exit(1);
  });
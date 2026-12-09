'use strict';

/**
 * Kiem tra lich su - dac biet lan DIEU HUONG DAU TIEN cua moi tab.
 *
 * Loi da gap: webview bao dom-ready truoc khi trang tai xong, nen listener
 * gan muon. did-navigate cua lan dieu huong dau no roi khong ai nghe, muc do
 * "mo tab moi roi vao trang" bien mat khoi ca lich su lan goi y dia chi.
 * Test nay khoa ngay cai do lai.
 *
 * Chay: node tools/check-history.js
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-hist-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name + (extra ? '  ' + extra : '')); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><title>Tieu de ${req.url}</title><h1>${req.url}</h1>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const U = (p) => base + p;

  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'u')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1500);

  // giu danh sach tab moi nhat: payload co ca activeId
  await page.evaluate(() => {
    window.__st = { tabs: [], activeId: '' };
    window.api.onTabsUpdate((s) => { window.__st = s; });
  });
  const history = () => page.evaluate(() => window.api.listHistory(100));
  const activeId = () => page.evaluate(() => window.__st.activeId);
  const go = async (url) => {
    await page.locator('#url').click();
    await page.locator('#url').fill(url);
    await page.locator('#url').press('Enter');
    await page.waitForTimeout(1800);
  };

  console.log('\n1. lan dieu huong DAU TIEN cua tab dau tien');
  await go(U('/a'));
  let h = await history();
  check('trang dau tien da vao lich su', h.some((x) => x.url === U('/a')),
    'co ' + h.length + ' muc: ' + h.map((x) => x.url.replace(base, '')).join(','));
  check('tieu de dung', h.find((x) => x.url === U('/a')).title === 'Tieu de /a',
    JSON.stringify(h.find((x) => x.url === U('/a')).title));

  console.log('\n2. dieu huong tiep trong cung tab');
  await go(U('/b'));
  h = await history();
  check('ca hai trang deu co', h.some((x) => x.url === U('/a')) && h.some((x) => x.url === U('/b')));
  check('moi nhat len dau', h[0].url === U('/b'), h[0].url.replace(base, ''));
  check('tieu de /b dung', h[0].title === 'Tieu de /b', JSON.stringify(h[0].title));

  console.log('\n3. tao lai trang da xem -> khong duoc trung');
  await go(U('/a'));
  h = await history();
  check('khong co muc trung', h.filter((x) => x.url === U('/a')).length === 1,
    'so lan=' + h.filter((x) => x.url === U('/a')).length);

  console.log('\n4. lui lai -> phai that su lui ve trang truoc');
  const id0 = await activeId();
  await page.evaluate((id) => window.api.back(id), id0);
  await page.waitForTimeout(1800);
  const urlNow = await page.evaluate(() => window.__st.tabs.find((t) => t.id === window.__st.activeId).url);
  check('tab da lui ve /b', urlNow === U('/b'), urlNow.replace(base, ''));
  h = await history();
  // Vua xem /b thi /b phai o dau - day la nghia cua "moi nhat", dung de
  // goi y dia chi. Kiem "trang vua xem len dau" chu khong phai "/a len dau".
  check('trang vua xem (/b) len dau', h[0].url === U('/b'), h[0].url.replace(base, ''));
  check('/a van con trong lich su', h.some((x) => x.url === U('/a')));

  console.log('\n5. tab moi: trang mo ra cung phai vao lich su');
  await page.keyboard.press('Control+t');
  await page.waitForTimeout(1200);
  await go(U('/c'));
  h = await history();
  check('trang cua tab moi da ghi', h.some((x) => x.url === U('/c')),
    'co ' + h.length + ' muc');

  console.log('\n6. tab an danh -> KHONG ghi gi ca');
  const before = (await history()).length;
  const incId = await page.evaluate(() => window.api.newIncognitoTab());
  await page.waitForTimeout(800);
  await page.evaluate((a) => window.api.go(a.id, a.url), { id: incId, url: U('/bi-mat') });
  await page.waitForTimeout(2000);
  h = await history();
  check('trang an danh khong vao lich su', !h.some((x) => x.url === U('/bi-mat')),
    h.map((x) => x.url.replace(base, '')).join(','));
  check('lich su khong tang them', h.length === before, before + ' -> ' + h.length);

  console.log('\n7. goi y o dia chi thay duoc trang da qua');
  const sug = await page.evaluate(() => window.api.searchHistory('/a', 8));
  check('tim thay /a', sug.some((x) => x.url === U('/a')), JSON.stringify(sug.map((x) => x.url)));

  console.log('\n8. xoa lich su');
  await page.evaluate(() => window.api.clearHistory());
  await page.waitForTimeout(400);
  h = await history();
  check('da sach', h.length === 0, 'con ' + h.length);

  console.log('\n' + '='.repeat(46));
  await app.close();
  server.close();
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });

  if (!failures.length) {
    console.log('TAT CA DAT: ' + pass + ' kiem tra');
    process.exit(0);
  }
  console.log(pass + ' dat, ' + failures.length + ' LOI:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
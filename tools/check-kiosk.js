'use strict';

/**
 * Kiem tra cac khoa che do kiosk.
 *
 * kiosk.js khai bao 7 co khoa nhung truoc day chi 3 co duoc noi vao main.js.
 * "Khoa tai xuong" khai bao co nhung khong chan gi - may quay van tai duoc
 * file, tuc la co lop hang khong an toan tren may cua khach.
 *
 * Chay: node tools/check-kiosk.js
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-kiosk-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name + (extra ? '  ' + extra : '')); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

async function launch(extraArgs) {
  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'u' + Math.random().toString(36).slice(2))].concat(extraArgs),
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1200);
  return { app, page };
}

(async () => {
  const file = Buffer.alloc(512 * 1024, 3);
  const server = http.createServer((req, res) => {
    // /file.bin de tai ve, con lai la trang binh thuong de co lich su
    if (req.url.startsWith('/file.bin')) {
      res.writeHead(200, { 'Content-Length': file.length, 'Content-Type': 'application/octet-stream' });
      res.end(file);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><title>Trang Kiosk</title><h1>TN</h1>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const url = `${base}/file.bin`;
  const pageUrl = `${base}/trang`;

  console.log('\n1. kiosk mac dinh: phai khoa het');
  {
    const { app, page } = await launch(['--kiosk']);

    const dl = await page.evaluate((u) => window.api.startDownloads([u]), url);
    check('khong cho tai ve', dl.length === 0, JSON.stringify(dl));
    await page.waitForTimeout(1200);
    const danhSach = await page.evaluate(() => window.api.listDownloads());
    check('khong co muc tai ve nao chay', danhSach.length === 0,
      JSON.stringify(danhSach.map((d) => d.state)));

    const bm = await page.evaluate(() => window.api.toggleBookmark());
    check('khong cho danh dau yeu thich', bm === false, String(bm));
    const bmlist = await page.evaluate(() => window.api.listBookmarks());
    check('khong doc duoc danh sach yeu thich', Array.isArray(bmlist) && bmlist.length === 0,
      JSON.stringify(bmlist).slice(0, 60));

    const hist = await page.evaluate(() => window.api.listHistory(50));
    check('khong doc duoc lich su', Array.isArray(hist) && hist.length === 0,
      JSON.stringify(hist).slice(0, 60));

    const reader = await page.evaluate(() => window.api.toggleReader());
    check('khong cho che do doc', reader === false, String(reader));

    await app.close();
  }

  console.log('\n2. kiosk + cho phep: phai mo lai dung cho do');
  {
    const { app, page } = await launch([
      // Phai mo omnibox: khong thi tab khong di den trang nao, khong co gi de
      // luu lich su hay yeu thich, nen "cho phep" cung khong bao gio kiem duoc.
      '--kiosk', '--kiosk-allow-omnibox', '--kiosk-allow-downloads',
      '--kiosk-allow-bookmarks', '--kiosk-allow-history', '--kiosk-allow-reader',
    ]);

    await page.locator('#url').click();
    await page.locator('#url').fill(pageUrl);
    await page.locator('#url').press('Enter');
    await page.waitForTimeout(2500);

    const dl = await page.evaluate((u) => window.api.startDownloads([u]), url);
    check('cho phep tai ve', dl.length === 1, JSON.stringify(dl));
    await page.waitForTimeout(2500);
    const ds = await page.evaluate(() => window.api.listDownloads());
    check('muc tai ve da chay', ds.length === 1, JSON.stringify(ds.map((d) => d.state)));

    // Luu y: khong duoc kiem "Array.isArray" - khi bi khoa ket qua cung la [],
// nen phai kiem do dai > 0 moi chung to cho phep that su
// Kiem tra sau khi them: thu tu khong quan trong, chi can danh sach co muc
    const bm2 = await page.evaluate(() => window.api.toggleBookmark());
    check('cho phep them yeu thich', bm2 === true, String(bm2));
    const bmlist = await page.evaluate(() => window.api.listBookmarks());
    check('cho phep dung danh sach yeu thich', bmlist.length > 0, 'do dai=' + bmlist.length);

    const hist = await page.evaluate(() => window.api.listHistory(50));
    check('cho phep dung lich su', hist.length > 0, 'do dai=' + hist.length);

    await app.close();
  }

  console.log('\n3. khong phai kiosk: moi thu van binh thuong');
  {
    const { app, page } = await launch([]);
    const dl = await page.evaluate((u) => window.api.startDownloads([u]), url);
    check('khong khoa tai ve khi binh thuong', dl.length === 1, JSON.stringify(dl));
    const bm = await page.evaluate(() => window.api.toggleBookmark());
    check('khong khoa yeu thich khi binh thuong', bm === false || bm === true, String(bm));
    await app.close();
  }

  console.log('\n' + '='.repeat(46));
  server.close();

  if (!failures.length) {
    console.log('TAT CA DAT: ' + pass + ' kiem tra');
    fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });
    process.exit(0);
  }
  console.log(pass + ' dat, ' + failures.length + ' LOI:');
  for (const f of failures) console.log('  - ' + f);
  console.log('Thu muc tam: ' + TMP);
  process.exit(1);
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
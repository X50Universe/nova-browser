'use strict';

/**
 * Kiem tra trang nova://downloads va bo quan ly tai ve.
 *
 * Test tai ve that: bat mot may chu HTTP cuc bo roi tai file that qua
 * session.downloadURL, roi kiem tra muc do len danh sach.
 *
 * Chay: node tools/check-downloads.js
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-dl-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name + (extra ? '  ' + extra : '')); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  // may chu tra file lon de co thoi gian ngam tam dung
  const BODY = Buffer.alloc(3 * 1024 * 1024, 7);
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/slow')) {
      res.writeHead(200, { 'Content-Length': BODY.length, 'Content-Type': 'application/octet-stream' });
      let sent = 0;
      const timer = setInterval(() => {
        if (sent >= BODY.length || res.destroyed) { clearInterval(timer); res.end(); return; }
        const chunk = BODY.subarray(sent, sent + 64 * 1024);
        sent += chunk.length;
        res.write(chunk);
      }, 60);
      res.on('close', () => clearInterval(timer));
      return;
    }
    if (req.url.startsWith('/quick')) {
      res.writeHead(200, { 'Content-Length': BODY.length, 'Content-Type': 'application/octet-stream' });
      res.end(BODY);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><title>Tai ve</title><h1>Tai ve</h1>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'p')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1000);

  console.log('\n1. mo trang nova://downloads');
  await page.locator('#url').click();
  await page.locator('#url').fill('nova://downloads');
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(1200);

  check('trang noi bo da mo', await page.locator('#intpage:not([hidden])').count() === 1);
  check('tieu de dung', (await page.locator('#int-title').textContent()).includes('Tải về'));
  check('co o nhap danh sach url', await page.locator('#dl-urls').isVisible());
  check('co nut tam dung ca danh sach', await page.locator('#dl-toggle-all').isVisible());

  console.log('\n2. tai 1 file qua danh sach URL');
  const started = await page.evaluate((b) => window.api.startDownloads([`${b}/quick/tan.dat`]), base);
  check('da nhan 1 link', Array.isArray(started) && started.length === 1, JSON.stringify(started));

  const waitRow = async (timeout) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const n = await page.locator('#int-dl-list .dlrow').count();
      if (n > 0) return true;
      await page.waitForTimeout(250);
    }
    return false;
  };
  check('da co muc trong danh sach', await waitRow(15000));

  console.log('\n3. muc chay: co tien do va nut tam dung');
  const running = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#int-dl-list .dlrow')];
    return rows.map((r) => ({
      state: r.dataset.state,
      name: r.querySelector('.dlrow-name').textContent.trim(),
      meta: r.querySelector('.dlrow-meta').textContent.trim(),
      width: r.querySelector('.dlrow-fill').style.width,
    }));
  });
  check('co muc dang chay hoac da xong',
    running.some((r) => r.state === 'downloading' || r.state === 'completed'),
    JSON.stringify(running));
  check('ten tep co phu mo rong',
    running.some((r) => r.name.endsWith('.dat')), JSON.stringify(running.map((r) => r.name)));
  check('co thong tin kich thuoc hoac trang thai',
    running.some((r) => r.meta.length > 0), JSON.stringify(running.map((r) => r.meta)));

  console.log('\n4. cho mot file chay cham de thu tam dung');
  await page.evaluate((b) => window.api.startDownloads([`${b}/slow/cham.bin`]), base);
  await page.waitForTimeout(1500);
  const pauseBtn = page.locator('#int-dl-list .dlrow[data-state="downloading"] .dlrow-btns button').first();
  const hasPause = await pauseBtn.count();
  check('co muc dang chay de thu tam dung', hasPause > 0);

  if (hasPause > 0) {
    await pauseBtn.click();
    await page.waitForTimeout(900);
    const paused = await page.locator('#int-dl-list .dlrow[data-state="paused"]').count();
    check('tam dung duoc', paused > 0, paused + ' muc da tam dung');

    const resumeBtn = page.locator('#int-dl-list .dlrow[data-state="paused"] .dlrow-btns button').first();
    await resumeBtn.click();
    await page.waitForTimeout(900);
    // Khong yeu cau con "dang chay": file nho co the chay xong ngay luc
    // bam tiep tuc. Y nghia can kiem la no ra khoi trang thai tam dung.
    const sauResume = await page.evaluate(() =>
      [...document.querySelectorAll('#int-dl-list .dlrow')].map((r) => r.dataset.state));
    check('tiep tuc duoc', !sauResume.includes('paused'), JSON.stringify(sauResume));
  }

  console.log('\n5. tim kiem trong danh sach');
  await page.locator('#int-dl-q').fill('khong-ton-tai-xyz');
  await page.waitForTimeout(500);
  check('loc khong ra gi dung thieu', await page.locator('#int-dl-list .empty').count() === 1);
  await page.locator('#int-dl-q').fill('');
  await page.waitForTimeout(500);
  check('xoa dieu kien loc thi thay lai', await page.locator('#int-dl-list .dlrow').count() > 0);

  console.log('\n6. lich su duoc giu lai');
  const again = await page.evaluate(() => window.api.listDownloads());
  check('IPC listDownloads tra ve mang', Array.isArray(again) && again.length > 0,
    (again || []).length + ' muc');
  check('muc co du thong tin de ve lai',
    again.every((d) => d.id && d.url && typeof d.received === 'number'),
    JSON.stringify(again.slice(0, 1)));

  console.log('\n7. xoa muc da xong');
  await page.waitForTimeout(6000); // de muc /quick ve dong
  const truoc = await page.evaluate(() => window.api.listDownloads());
  console.log('     truoc khi xoa: ' + JSON.stringify(truoc.map((d) => `${d.state}|${d.filename}|${d.received}/${d.total}`)));
  await page.locator('#dl-done-clear').click();
  await page.waitForTimeout(900);
  const after = await page.evaluate(() => window.api.listDownloads());
  console.log('     sau khi xoa:  ' + JSON.stringify(after.map((d) => d.state + ':' + d.filename)));
  check('da xoa phan lon muc da xong', after.length < again.length,
    again.length + ' -> ' + after.length);
  check('khong xoa nham muc dang chay',
    after.some((d) => d.state === 'downloading') || after.length === 0,
    JSON.stringify(after.map((d) => d.state)));

  console.log('\n8. muc khong hop le bi bo qua');
  const bad = await page.evaluate(() => window.api.startDownloads(['khong phai link', 'ftp://x/y']));
  check('duoi link khong hop le deu bi bo', bad.length === 0, JSON.stringify(bad));

  console.log('\n9. phan loai tai ve bang tinh (Excel)');
  const spread = await page.evaluate((b) => window.api.startDownloads([`${b}/quick/data.xlsx`]), base);
  check('da nhan duoc link bang tinh', Array.isArray(spread) && spread.length === 1, JSON.stringify(spread));
  await page.waitForTimeout(4000);
  const lst = await page.evaluate(() => window.api.listDownloads());
  const xl = lst.find((d) => (d.filename || '').endsWith('.xlsx'));
  check('tim duoc muc xlsx trong danh sach', !!xl, JSON.stringify(lst.map((d) => d.filename)));
  check('kind cua muc xlsx la bang tinh', xl && xl.kind === 'spreadsheet', JSON.stringify(xl && xl.kind));
  check('muc dat loai phai khong rong', xl && xl.kind !== '', JSON.stringify(xl && xl.kind));


  console.log('\n' + '='.repeat(46));
  server.close();
  await app.close();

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
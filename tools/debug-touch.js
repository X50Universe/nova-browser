'use strict';

/** Soi viec tiem gesture.js: co chay khong, co loi khong? */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-tdbg-'));

(async () => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><title>T</title><body style="margin:0;height:100vh">x</body>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;

  // bat ghi log trong app de soi
  const mainPath = path.join(ROOT, 'main.js');
  const backup = fs.readFileSync(mainPath, 'utf8');

  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'p')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1200);

  await page.locator('#url').click();
  await page.locator('#url').fill(url);
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(2500);

  console.log('1. webview ton tai:      ' + (await page.locator('#slots webview').count()));
  console.log('2. script co trong page: ' + (await page.evaluate(() => !!window.__novaTouch)));

  // goi truc tiep xem co quyen khong
  const thu = await page.evaluate(async () => {
    const wv = document.querySelector('#slots webview');
    if (!wv) return 'khong co webview';
    try {
      const r = await wv.executeJavaScript('1 + 1');
      return 'executeJavaScript = ' + r;
    } catch (e) {
      return 'LOI: ' + e.message;
    }
  });
  console.log('3. tu renderer goi:     ' + thu);

  // co phai do khong phai trang do khong chap nhan inject?
  const src = fs.readFileSync(path.join(ROOT, 'gesture.js'), 'utf8');
  console.log('4. do dai gesture.js:    ' + src.length + ' ky tu');
  console.log('5. ket thuc bang:        ' + JSON.stringify(src.slice(-40)));

  const log = path.join(os.tmpdir(), 'nova-debug.log');
  console.log('\nlog:');
  console.log(fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).slice(-6).join('\n'));

  fs.writeFileSync(mainPath, backup, 'utf8');
  await app.close();
  server.close();
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
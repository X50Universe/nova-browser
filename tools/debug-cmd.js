'use strict';

/** Co lenh __NOVA__ co ve duoc main khong? */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-cmd-'));

(async () => {
  let loads = 0;
  const server = http.createServer((_req, res) => {
    loads++;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><title>T${loads}</title><body>T${loads}</body>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'p')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1200);

  const nav = async (u) => {
    await page.locator('#url').click();
    await page.locator('#url').fill(u);
    await page.locator('#url').press('Enter');
    await page.waitForTimeout(1800);
  };
  const active = () => page.evaluate(() => {
    const a = document.querySelector('#tabs .tab.active .title');
    return a ? a.textContent.trim() : null;
  });
  const inPage = (code) => page.evaluate((src) => {
    const wv = document.querySelector('#slots webview');
    return wv ? wv.executeJavaScript(src) : 'khong co webview';
  }, code);

  await nav(`${base}/a`);
  await page.locator('#new-tab').click();
  await page.waitForTimeout(500);
  await nav(`${base}/b`);

  await page.locator('#tabs .tab').nth(0).click();
  await page.waitForTimeout(1000);
  console.log('tab dang mo: ' + await active());

  console.log('\n1. ghep lenh tab:next truc tiep');
  await inPage("console.log('__NOVA__:tab:next')");
  await page.waitForTimeout(1500);
  console.log('   -> ' + await active());

  console.log('\n2. lenh reload truc tiep');
  const before = loads;
  await inPage("console.log('__NOVA__:reload')");
  await page.waitForTimeout(2500);
  console.log('   server nhan: ' + before + ' -> ' + loads);

  console.log('\n3. console.log binh thuong co qua duoc khong');
  await inPage("console.log('__NOVA__:tab:prev')");
  await page.waitForTimeout(1200);
  console.log('   -> ' + await active());

  await app.close();
  server.close();
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
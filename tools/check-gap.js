'use strict';

/**
 * Do khoang trong o giua thanh cong cu va noi dung trang.
 * Trong mo tinh huong nguoi dung thay mot khoang trong o tren man hinh -
 * can biet no thuoc ve ai: layout cua app hay cua trang web.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-gap-'));

(async () => {
  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'p')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1200);

  const doMeasure = async () => page.evaluate(() => {
    const box = (s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), w: Math.round(r.width) };
    };
    const wv = document.querySelector('#slots webview');
    return {
      toolbar: box('#toolbar'),
      pane: box('#pane'),
      slots: box('#slots'),
      webview: wv ? box('#slots webview') : null,
      pull: box('#pull-strip'),
      swipe: box('#swipe-strip'),
      bodyPad: getComputedStyle(document.body).padding,
      panePad: getComputedStyle(document.querySelector('#pane')).padding,
      slotPad: (() => {
        const s = document.querySelector('#slots > *');
        return s ? getComputedStyle(s).padding : null;
      })(),
      slotStyle: (() => {
        const s = document.querySelector('#slots > *');
        if (!s) return null;
        const c = getComputedStyle(s);
        return { pos: c.position, top: c.top, inset: c.inset, margin: c.margin, transform: c.transform };
      })(),
    };
  });

  console.log('\n1. trang noi bo (khong co webview)');
  await page.locator('#url').click();
  await page.locator('#url').fill('nova://downloads');
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(900);
  console.log(JSON.stringify(await doMeasure(), null, 1));

  console.log('\n2. trang that');
  const f = path.join(TMP, 'a.html');
  fs.writeFileSync(f, '<!DOCTYPE html><title>A</title><body style="margin:0;background:#c00"><div style="height:100vh"></div>', 'utf8');
  await page.locator('#url').click();
  await page.locator('#url').fill('file:///' + f.replace(/\\/g, '/'));
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(1800);
  console.log(JSON.stringify(await doMeasure(), null, 1));

  const r = await doMeasure();
  if (r.toolbar && r.webview) {
    const gap = r.webview.top - r.toolbar.bottom;
    console.log('\n=> KHOANG TRONG giua thanh cong cu va trang: ' + gap + ' px');
    console.log(gap > 0 ? '   DAY LA LOI LAYOUT' : '   khong co khoang trong');
  }

  await app.close();
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });

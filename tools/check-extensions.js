'use strict';

/**
 * Kiem tra tien ich (extensions).
 *
 * Dung MOT tien ich that, viet ra day, khong mock. No co content script gan
 * bien `window.__novaExt` - neu bien xuat hien trong trang thi Chromium that
 * su da chay ma cua tien ich. Mock khong chung minh duoc dieu do.
 *
 * Phai co ba phan:
 *   1. tien ich da ghi nho trong settings -> tu nap luc mo app
 *   2. content script that su chay
 *   3. goi tieng -> nap lai khong con -> bien bien mat
 *   4. kiosk -> KHONG nap gi ca
 *
 * Chay: node tools/check-extensions.js
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-ext-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

/** Tao mot tien ich MV3 that su dung duoc. */
function makeExtension(dir, name) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
    manifest_version: 3,
    name,
    version: '1.2.3',
    description: 'Tien ich kiem tra tu dong',
    content_scripts: [{
      matches: ['<all_urls>'],
      js: ['cs.js'],
      run_at: 'document_idle',
    }],
  }, null, 2));
  // Content script chay trong ISOLATED WORLD: chung DOM nhung KHONG chung bien
  // JS voi trang. Gan `window.__x` roi doc bang executeJavaScript se luon ra 0
  // va do la do sai, khong phai tien ich hong chay. Phai gan thuoc tinh DOM.
  fs.writeFileSync(path.join(dir, 'cs.js'),
    'document.documentElement.setAttribute("data-nova-ext",\n' +
    '  String((Number(document.documentElement.getAttribute("data-nova-ext")) || 0) + 1));\n');
}

const MANIFEST = { v: 1, tabs: [], bookmarks: [], history: [], settings: { extensionDirs: [] } };

/** Ghi settings vao store cua app truoc khi mo. */
function seed(userData, extensionDirs, extraSettings) {
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(path.join(userData, 'nova-store.json'), JSON.stringify({
    ...MANIFEST,
    settings: { ...MANIFEST.settings, extensionDirs, ...(extraSettings || {}) },
  }));
}

async function waitTabs(page) {
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1500);
}

/** Doc bien DOM do content script gan trong webview, hay null neu khong co webview. */
async function markerInView(page) {
  return page.evaluate(() => {
    const wv = document.querySelector('webview:not([hidden])');
    if (!wv) return null;
    return wv.executeJavaScript(
      'Number(document.documentElement.getAttribute("data-nova-ext")) || 0'
    ).catch(() => null);
  });
}

async function open(page, url) {
  await page.locator('#url').click();
  await page.locator('#url').fill(url);
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(2200);
}

/**
 * Dieu huong qua IPC thay vi go o dia chi.
 * O che do kiosk o dia chi bi KHOA (blockOmnibox) nen giao dien khong bat
 * duoc - thao tac chu se treo 30 giay. `null` = tab dang active.
 */
async function openIpc(page, url) {
  await page.evaluate((u) => window.api.go(null, u), url);
  await page.waitForTimeout(2200);
}

(async () => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><title>Trang thu nghiem</title><body>noi dung</body>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const U = (p) => base + p;

  const extDir = path.join(TMP, 'ext-cua-toi');
  makeExtension(extDir, 'Tien ich Thu Nghiem');

  // ---------------------------------------------------------------- 1
  console.log('\n1. tien ich da ghi nho -> tu nap luc mo app');
  const ud1 = path.join(TMP, 'u1');
  seed(ud1, [extDir]);
  let app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + ud1],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  let page = await app.firstWindow();
  await waitTabs(page);

  let list = await page.evaluate(() => window.api.listExtensions());
  check('da nap 1 tien ich', list.length === 1, JSON.stringify(list.map((e) => e.name)));
  check('ten dung', list[0] && list[0].name === 'Tien ich Thu Nghiem', list[0] && list[0].name);
  check('phien ban dung', list[0] && list[0].version === '1.2.3', list[0] && list[0].version);
  check('manifest_version doc dung', list[0] && list[0].mv === 3, String(list[0] && list[0].mv));

  // ---------------------------------------------------------------- 1b
  console.log('\n1b. trang giao dien nova://extensions');
  await page.evaluate(() => window.api.go(null, 'nova://extensions'));
  await page.waitForTimeout(1500);
  const ui = await page.evaluate(() => {
    const wrap = document.querySelector('#int-ext-wrap');
    const q = (s) => document.querySelector(s);
    return {
      visible: !!wrap && !wrap.hidden,
      title: (q('#int-title') || {}).textContent || '',
      rows: document.querySelectorAll('#ext-list .ext-row').length,
      name: (q('#ext-list .ext-name') || {}).textContent || '',
      menu: !!q('.mi[data-act="extensions"]'),
      add: !!q('#ext-add'),
    };
  });
  check('trang tien ich hien ra', ui.visible, JSON.stringify(ui));
  check('tieu de dung', ui.title === 'Ti\u1ec7n \u00edch', ui.title);
  check('ve 1 dong tien ich', ui.rows === 1, 'co ' + ui.rows);
  check('ten hien dung', ui.name === 'Tien ich Thu Nghiem', ui.name);
  check('co nut trong menu', ui.menu);
  check('co nut nap tien ich', ui.add);
  await page.evaluate(() => window.api.go(null, 'about:blank'));

  // ---------------------------------------------------------------- 2
  console.log('\n2. content script THAT SU chay');
  await open(page, U('/trang-1'));
  const m1 = await markerInView(page);
  check('content script da gan bien trong trang', m1 === 1, 'bien=' + JSON.stringify(m1));

  // ---------------------------------------------------------------- 3
  console.log('\n3. goi tieng -> nap lai khong con -> bien bien mat');
  const id = list[0].id;
  const removed = await page.evaluate((x) => window.api.removeExtension(x), id);
  check('goi tien ich thanh cong', removed === true);
  list = await page.evaluate(() => window.api.listExtensions());
  check('danh sach rong', list.length === 0, 'con ' + list.length);

  await open(page, U('/trang-2'));
  const m2 = await markerInView(page);
  check('bien da bien mat', !m2, 'bien=' + JSON.stringify(m2));

  await app.close();

  // ---------------------------------------------------------------- 4
  console.log('\n4. mo app lan nua: thu muc da goi thi KHONG tu nap lai');
  app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + ud1],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  page = await app.firstWindow();
  await waitTabs(page);
  list = await page.evaluate(() => window.api.listExtensions());
  check('khong nap lai tien ich da goi', list.length === 0, 'con ' + list.length);

  await app.close();

  // ---------------------------------------------------------------- 5
  console.log('\n5. thu muc khong co manifest.json -> nap duoc bao loi');
  const notExt = path.join(TMP, 'thu-muc-thuong');
  fs.mkdirSync(notExt, { recursive: true });
  const ud5 = path.join(TMP, 'u5');
  seed(ud5, [notExt]);
  app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + ud5],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  page = await app.firstWindow();
  await waitTabs(page);
  list = await page.evaluate(() => window.api.listExtensions());
  check('khong nap thu muc thuong', list.length === 0, 'con ' + list.length);
  await app.close();

  // ---------------------------------------------------------------- 6
  console.log('\n6. kiosk -> KHONG nap gi ca');
  const ud6 = path.join(TMP, 'u6');
  seed(ud6, [extDir]);
  const kioskCfg = path.join(TMP, 'kiosk.json');
  fs.writeFileSync(kioskCfg, JSON.stringify({ allowExtensions: false }));
  app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + ud6, '--kiosk=' + kioskCfg],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  page = await app.firstWindow();
  await waitTabs(page);
  list = await page.evaluate(() => window.api.listExtensions());
  check('kiosk khong nap tien ich', list.length === 0, 'con ' + list.length);
  await openIpc(page, U('/trang-3'));
  const m6 = await markerInView(page);
  check('content script khong chay o kiosk', !m6, 'bien=' + JSON.stringify(m6));
  await app.close();

  console.log('\n' + '='.repeat(46));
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

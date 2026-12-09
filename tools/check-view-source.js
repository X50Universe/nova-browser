'use strict';

/**
 * Kiem tra Xem ma nguon + DevTools trang.
 *
 * 1. Static: IPC / menu / UI / INTERNAL_PAGES phai co day du
 * 2. E2E: mo trang local -> viewSource -> tab nova://view-source hien dung HTML
 *
 * Chay: npm run check:source
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-src-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else {
    failures.push(name + (extra ? ' — ' + extra : ''));
    console.log('  FAIL ' + name + (extra ? ' — ' + extra : ''));
  }
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

console.log('\n1. static — IPC / UI / menu');
const main = read('main.js');
const preload = read('preload.js');
const appJs = read('renderer/app.js');
const html = read('renderer/index.html');
const css = read('renderer/styles.css');

check("INTERNAL_PAGES co nova://view-source",
  /'nova:\/\/view-source'\s*:\s*\{\s*title:/.test(main));
check('co ham viewSource', /async function viewSource\s*\(/.test(main));
check('co ham togglePageDevTools', /function togglePageDevTools\s*\(/.test(main));
check('co ham inspectPageElement', /function inspectPageElement\s*\(/.test(main));
check('co ham fetchPageSource', /async function fetchPageSource\s*\(/.test(main));

for (const ch of ['page:view-source', 'page:devtools', 'page:inspect', 'source:get']) {
  check('ipcMain.handle ' + ch, main.includes("ipcMain.handle('" + ch + "'"));
}

check("preload expose viewSource", /viewSource\s*:\s*\(/.test(preload));
check("preload expose pageDevTools", /pageDevTools\s*:\s*\(/.test(preload));
check("preload expose pageInspect", /pageInspect\s*:\s*\(/.test(preload));
check("preload expose getSource", /getSource\s*:\s*\(/.test(preload));
check("preload invoke page:view-source", preload.includes("invoke('page:view-source'"));
check("preload invoke page:devtools", preload.includes("invoke('page:devtools'"));
check("preload invoke source:get", preload.includes("invoke('source:get'"));

check('app.js goi bridge.viewSource', /bridge\.viewSource\s*\(/.test(appJs));
check('app.js goi bridge.pageDevTools', /bridge\.pageDevTools\s*\(/.test(appJs));
check('app.js goi bridge.getSource', /bridge\.getSource\s*\(/.test(appJs));
check('app.js co renderViewSource', /async function renderViewSource\s*\(/.test(appJs));
check("MENU_ACTIONS viewSource", /viewSource\s*:\s*\(\)\s*=>/.test(appJs));
check("MENU_ACTIONS devtools", /devtools\s*:\s*\(\)\s*=>/.test(appJs));

check('menu hamburger viewSource', html.includes('data-act="viewSource"'));
check('menu hamburger devtools', html.includes('data-act="devtools"'));
check('co #int-src-wrap', html.includes('id="int-src-wrap"'));
check('co #int-src-code', html.includes('id="int-src-code"'));
check('co #src-copy', html.includes('id="src-copy"'));
check('CSS .src-code', css.includes('.src-code'));
check('CSS data-page source', css.includes('[data-page="source"]') || css.includes("data-page=\"source\""));

check('menu Xem ma nguon trang + Ctrl+U',
  /Xem ma nguon trang[\s\S]*CmdOrCtrl\+U/.test(main));
check('F12 goi togglePageDevTools',
  /accelerator:\s*'F12'[\s\S]{0,80}togglePageDevTools/.test(main));
check('context-menu co Xem ma nguon',
  /context-menu[\s\S]*Xem ma nguon trang/.test(main));
check('context-menu co Kiem tra',
  /context-menu[\s\S]*Kiem tra[\s\S]*inspectPageElement/.test(main));
check('navigate giai phong sourceHtml khi roi trang',
  /url !== 'nova:\/\/view-source'[\s\S]{0,80}delete tab\.sourceHtml/.test(main));
check('SOURCE_MAX gioi han', /SOURCE_MAX\s*=\s*5\s*\*\s*1024\s*\*\s*1024/.test(main));

(async () => {
  const MARKER = 'NOVA_VIEW_SOURCE_MARKER_' + Date.now();
  const BODY = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>SrcTest</title></head>
<body><h1 id="hi">Xin chao</h1><p>${MARKER}</p><script>window.__nova=1</script></body></html>`;

  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(BODY);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;

  console.log('\n2. e2e — mo trang roi xem ma nguon');
  // Khi chay bang `ELECTRON_RUN_AS_NODE=1 electron script.js`, env do
  // phai bi go khoi app that - neu de lai thi cua so Electron khong mo.
  const childEnv = Object.assign({}, process.env, { NOVA_TEST: '1' });
  delete childEnv.ELECTRON_RUN_AS_NODE;

  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'profile')],
    env: childEnv,
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs', { timeout: 20000 });
  await page.waitForTimeout(1500);

  await page.evaluate(() => {
    window.__st = { tabs: [], activeId: '' };
    window.api.onTabsUpdate((s) => { window.__st = s; });
  });

  await page.locator('#url').click();
  await page.locator('#url').fill(base);
  await page.locator('#url').press('Enter');
  await page.waitForTimeout(2200);

  const loaded = await page.evaluate(() => {
    const t = window.__st.tabs.find((x) => x.id === window.__st.activeId);
    return t ? { url: t.url, internal: t.internal, isStart: t.isStart } : null;
  });
  check('trang mau da tai', !!(loaded && loaded.url && loaded.url.startsWith('http://127.0.0.1')),
    JSON.stringify(loaded));

  // menu hamburger
  await page.locator('#btn-menu').click();
  await page.waitForSelector('#menu:not([hidden])', { timeout: 5000 });
  check('menu co muc Xem ma nguon', await page.locator('.mi[data-act="viewSource"]').count() === 1);
  check('menu co muc Developer Tools', await page.locator('.mi[data-act="devtools"]').count() === 1);
  await page.locator('.mi[data-act="viewSource"]').click();
  await page.waitForTimeout(2500);

  const after = await page.evaluate(() => {
    const t = window.__st.tabs.find((x) => x.id === window.__st.activeId);
    return t ? {
      url: t.url,
      internal: t.internal,
      sourceOf: t.sourceOf,
      title: t.title,
    } : null;
  });
  check('tab active la nova://view-source', after && after.internal === 'nova://view-source',
    JSON.stringify(after));
  check('sourceOf tro ve trang goc', after && after.sourceOf && after.sourceOf.startsWith(base),
    after && after.sourceOf);
  check('tieu de bat dau view-source:', after && String(after.title || '').startsWith('view-source:'),
    after && after.title);

  const ui = await page.evaluate(() => ({
    pageHidden: document.getElementById('intpage').hidden,
    dataset: document.getElementById('intpage').dataset.page,
    wrapHidden: document.getElementById('int-src-wrap').hidden,
    code: document.getElementById('int-src-code').textContent || '',
    url: document.getElementById('int-src-url').textContent || '',
    meta: document.getElementById('src-meta').textContent || '',
  }));
  check('intpage hien', ui.pageHidden === false);
  check('data-page=source', ui.dataset === 'source', ui.dataset);
  check('int-src-wrap hien', ui.wrapHidden === false);
  check('ma nguon chua marker', ui.code.includes(MARKER),
    'len=' + ui.code.length);
  check('ma nguon chua the h1', ui.code.includes('<h1') || ui.code.includes('<h1 '),
    ui.code.slice(0, 120));
  check('hien URL goc', ui.url.startsWith(base), ui.url);
  check('hien kich thuoc', /\d+\s*(KB|MB)/.test(ui.meta), ui.meta);

  // IPC getSource phai khop UI
  const viaIpc = await page.evaluate(() => window.api.getSource());
  check('source:get tra html', !!(viaIpc && viaIpc.html && viaIpc.html.includes(MARKER)));
  check('source:get.url khop', !!(viaIpc && viaIpc.url && viaIpc.url.startsWith(base)),
    viaIpc && viaIpc.url);

  // pageDevTools khong duoc nem loi (kho assert cua so DevTools trong CI)
  const dt = await page.evaluate(async () => {
    try {
      return { ok: true, val: await window.api.pageDevTools() };
    } catch (e) {
      return { ok: false, err: String(e && e.message || e) };
    }
  });
  check('pageDevTools khong throw', dt.ok === true, dt.err);
  check('pageDevTools tra boolean', typeof dt.val === 'boolean', String(dt.val));

  // dieu huong di khoi view-source -> giai phong
  const srcId = await page.evaluate(() => window.__st.activeId);
  await page.evaluate((id) => window.api.go(id, 'about:blank'), srcId);
  await page.waitForTimeout(900);
  const cleared = await page.evaluate(() => window.api.getSource());
  check('roi trang -> source:get = null', cleared === null, JSON.stringify(cleared));

  console.log('\n3. e2e — Back tu view-source ve LAI trang dang xem (cung tab)');
  await page.evaluate((url) => window.api.go(window.__st.activeId, url), base);
  await page.waitForTimeout(1800);
  const originId = await page.evaluate(() => window.__st.activeId);
  const tabsBefore = await page.evaluate(() => window.__st.tabs.length);
  await page.evaluate((id) => window.api.viewSource(id), originId);
  await page.waitForTimeout(2200);
  const onSrc = await page.evaluate(() => {
    const t = window.__st.tabs.find((x) => x.id === window.__st.activeId);
    return {
      sameTab: t && t.id,
      internal: t && t.internal,
      sourceOf: t && t.sourceOf,
      tabCount: window.__st.tabs.length,
      canGoBack: t && t.canGoBack,
    };
  });
  check('view-source trong CUNG tab', onSrc.sameTab === originId, JSON.stringify(onSrc));
  check('khong mo them tab', onSrc.tabCount === tabsBefore, String(onSrc.tabCount));
  check('internal = view-source', onSrc.internal === 'nova://view-source');
  check('sourceOf la trang goc', onSrc.sourceOf && onSrc.sourceOf.startsWith(base), onSrc.sourceOf);
  check('nut Back bat', !!onSrc.canGoBack);
  await page.evaluate(() => window.api.back(window.__st.activeId));
  await page.waitForTimeout(1200);
  const afterBack = await page.evaluate((oid) => {
    const t = window.__st.tabs.find((x) => x.id === window.__st.activeId);
    return {
      activeId: window.__st.activeId,
      sameTab: window.__st.activeId === oid,
      internal: t && t.internal,
      url: t && t.url,
    };
  }, originId);
  check('Back cung tab', afterBack.sameTab === true, JSON.stringify(afterBack));
  check('da roi view-source', !afterBack.internal, afterBack.internal);
  check('URL ve trang dang xem', afterBack.url && afterBack.url.startsWith(base), afterBack.url);

  console.log('\n4. e2e — dong tab bang nut X (mousedown)');
  await page.evaluate(() => window.api.newTab('about:blank'));
  await page.waitForTimeout(800);
  const beforeClose = await page.locator('#tabs .tab').count();
  check('co it nhat 2 tab truoc khi dong', beforeClose >= 2, String(beforeClose));
  // Bam that nut X cua tab active — dung mousedown (dung nhu nguoi dung)
  await page.locator('#tabs .tab.active .close').dispatchEvent('mousedown', { button: 0 });
  await page.waitForTimeout(900);
  const afterClose = await page.locator('#tabs .tab').count();
  check('dong tab bang nut X', afterClose === beforeClose - 1,
    `${beforeClose} -> ${afterClose}`);

  // Dong tab khong active: tao them, click X o tab khong active
  await page.evaluate(() => window.api.newTab('about:blank'));
  await page.waitForTimeout(600);
  await page.evaluate(() => window.api.newTab('about:blank'));
  await page.waitForTimeout(600);
  const n0 = await page.locator('#tabs .tab').count();
  await page.locator('#tabs .tab:not(.active) .close').first()
    .dispatchEvent('mousedown', { button: 0 });
  await page.waitForTimeout(900);
  const n1 = await page.locator('#tabs .tab').count();
  check('dong tab khong active bang nut X', n1 === n0 - 1, `${n0} -> ${n1}`);

  console.log('\n' + '='.repeat(46));
  await app.close();
  server.close();
  try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 }); } catch { /* ignore */ }

  if (!failures.length) {
    console.log('TAT CA DAT: ' + pass + ' kiem tra');
    process.exit(0);
  }
  console.log(pass + ' dat, ' + failures.length + ' LOI:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
})().catch((e) => {
  console.error('LOI:', e && e.stack || e);
  try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 }); } catch { /* ignore */ }
  process.exit(1);
});

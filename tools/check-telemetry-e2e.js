'use strict';

/**
 * Telemetry - KIEM TRA CA DUONG TRUYEN, TUC LA MOT MAY CHU THAT.
 *
 * Chi kiem tra mot lan gui that su. Rate limiting da duoc test trong
 * check-telemetry.js (28/28). Bai nay chi chung minh day du: app -> IPC ->
 * main -> fetch -> may chu -> payload dung dang, khong lo, bo dem xoa.
 *
 * Chay: node tools/check-telemetry-e2e.js
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-tele2-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

const toastText = (page) => page.evaluate(() => {
  const t = document.querySelector('#toast');
  return t && !t.hidden ? t.textContent : '';
});

async function waitToast(page, want, ms = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await toastText(page);
    if (s.includes(want)) return s;
    await page.waitForTimeout(150);
  }
  return '';
}

/** Kiem tra payload co lo nuoc gi khong: khong duong dan, khong tieu de. */
const PII = /(^|[.\[])(url|href|title|query|search|host|domain|path|name|email|user|ip)\b/i;

(async () => {
  // ------------------------------------------------------ may chu that
  const got = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let j = null;
      try { j = JSON.parse(body); } catch { /* giu nguyen de test doc loi */ }
      got.push({ method: req.method, type: req.headers['content-type'], j });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/nova`;

  // ---------------------------------------------------------------- 1
  console.log('\n1. app that gui toi may chu that');
  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'u')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1', NOVA_TELEMETRY_URL: url }),
  });
  const page = await app.firstWindow();
  await page.waitForSelector('#tabs');
  await page.waitForTimeout(1500);

  let st = await page.evaluate(() => window.api.telemetryState());
  check('mac dinh van la TAT', st.enabled === false, JSON.stringify(st));
  check('canSend=true vi da co may chu', st.canSend === true, JSON.stringify(st.canSend));

  await page.evaluate(() => window.api.telemetrySet(true));
  st = await page.evaluate(() => window.api.telemetryState());
  check('da bat thong ke', st.enabled === true);

  // ------------------------------------------------------- 2. ep gui ngay
  console.log('\n2. ep gui ngay (bo qua han 24 gio)');
  const flushed = await page.evaluate(() => window.api.flushTelemetry());
  check('bao da gui', flushed && flushed.sent === true, JSON.stringify(flushed));
  await page.waitForTimeout(600);
  check('may chu nhan duoc 1 lan', got.length === 1, 'nhan ' + got.length);

  const p = got[0] && got[0].j;
  check('gui bang POST', got[0] && got[0].method === 'POST', got[0] && got[0].method);
  check('Content-Type la json', /application\/json/.test(String(got[0] && got[0].type)), String(got[0] && got[0].type));

  // ------------------------------------------------------------ 3. hinh dang
  console.log('\n3. dung hinh dang payload');
  check('co app', p && p.app === 'nova-browser', p && p.app);
  check('co phien ban', p && typeof p.version === 'string' && p.version.length > 0, p && p.version);
  check('co he dieu hanh', p && p.os === 'win32', p && p.os);
  check('co id ngau nhien 32 ky tu', p && /^[0-9a-f]{32}$/.test(p.id), p && String(p.id).slice(0, 12));
  check('co ngay', p && /^\d{4}-\d{2}-\d{2}$/.test(p.day), p && p.day);
  check('co bo dem', p && p.counters && typeof p.counters === 'object', JSON.stringify(p && p.counters));
  // app.start khong co vi chay LUC telemetry TAT - neu co thi sai (khong thu hoi nghet qua)
  check('khong thu thap nghet qua app.start', p && p.counters && !('app.start' in p.counters), JSON.stringify(p && p.counters));

  // -------------------------------------------------------------- 4. khong lo
  console.log('\n4. payload khong lo thong tin ca nhan');
  const flat = [];
  (function walk(o, pre) {
    if (!o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      flat.push(pre ? pre + '.' + k : k);
      walk(o[k], pre ? pre + '.' + k : k);
    }
  })(p, '');
  const bad = flat.filter((k) => PII.test(k));
  check('khong co khoa nao la duong dan/tieu de/ten mien', bad.length === 0, bad.join(', '));

  const s = JSON.stringify(p);
  check('khong chua dia chi 127.0.0.1 hay cong may chu', !s.includes('127.0.0.1'), '');
  check('khong chua duong dan file', !/C:\\\\/i.test(s), '');
  check('khong chua http', !s.includes('http'), '');

  // --------------------------------------------------- 5. bo dem da xoa
  console.log('\n5. gui xong thi bo dem duoc xoa');
  st = await page.evaluate(() => window.api.telemetryState());
  const c = st.counters || {};
  check('khong con so dem cu', Object.keys(c).length === 0, JSON.stringify(c));

  // ----------------------------------------------- 6. gui lai ngay -> bi chan (1 lan/ngay)
  console.log('\n6. gui lai ngay -> bi chan (1 lan/ngay)');
  const again = await page.evaluate(() => window.api.flushTelemetry());
  check('khong gui lai', again && again.sent === false, JSON.stringify(again));
  check('va noi ly do', again && /24 gio/.test(again.why || ''), again && again.why);
  check('may chu van chi nhan 1 lan', got.length === 1, 'nhan ' + got.length);

  await app.close();

  // --------------------------------- 7. bat ma chua co may chu -> phai BAO
  console.log('\n7. bat thong ke ma chua co may chu -> app phai bao, khong im');
  const app2 = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'u2')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const page2 = await app2.firstWindow();
  await page2.waitForSelector('#tabs');
  await page2.waitForTimeout(1500);
  st = await page2.evaluate(() => window.api.telemetryState());
  check('canSend=false', st.canSend === false, JSON.stringify(st.canSend));
  await page2.evaluate(() => window.api.telemetrySet(true));
  const t = await waitToast(page2, 'c\u1ea5u h\u00ecnh');
  check('da canh bao nguoi dung', !!t, 'toast=' + JSON.stringify(t));
  const f2 = await page2.evaluate(() => window.api.flushTelemetry());
  check('khong co noi thi khong gui duoc', f2 && f2.sent === false, JSON.stringify(f2));
  await app2.close();

  server.close();
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });

  console.log('\n' + '='.repeat(46));
  if (!failures.length) {
    console.log('TAT CA DAT: ' + pass + ' kiem tra');
    process.exit(0);
  }
  console.log(pass + ' dat, ' + failures.length + ' LOI:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
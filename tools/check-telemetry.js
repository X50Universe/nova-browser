'use strict';

/**
 * Kiem tra telemetry: mac dinh tat, bat duoc, khong gui gi khi chua cau hinh,
 * va chan duong dan/nguoi dung.
 *
 * Chay: node tools/check-telemetry.js
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Telemetry } = require('../telemetry.js');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-tlm-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name + (extra ? '  ' + extra : '')); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  const file = path.join(TMP, 'telemetry.json');

  console.log('\n1. mac dinh phai TAT');
  const t1 = new Telemetry({ file });
  t1.id = 'test-id';
  check('mac dinh khong bat', t1.enabled === false);
  check('khong gui khi chua bat', t1.shouldSend() === false);
  check('khong ghi so dem khi chua bat', t1.count('app.open') === false);
  check('khong co gi trong file', !fs.existsSync(file) || t1.counters.length === 0);

  console.log('\n2. bat len: chi dem, khong gui khi chua co dia chi may chu');
  const t2 = new Telemetry({ file });
  t2.id = 'test-id';
  t2.setEnabled(true);
  check('da bat', t2.enabled === true);
  check('bat ro co ghi so dem', t2.count('app.open') === true);
  check('bang co dem', t2.snapshot().counters['app.open'] === 1);
  check('chua co url nen KHONG gui', t2.shouldSend() === false);
  const gui = await t2.send();
  check('send() tra ve null khi chua cau hinh', gui === null);

  console.log('\n3. chuyen tiep deu tinh');
  const t3 = new Telemetry({ file });
  t3.id = 'test-id';
  t3.setEnabled(true);
  t3.count('a.b');
  t3.count('a.b');
  t3.count('a.c');
  check('gop dung so lan', t3.snapshot().counters['a.b'] === 2, JSON.stringify(t3.snapshot().counters));

  console.log('\n4. chan thong tin dinh danh');
  const bad = ['user.url', 'search.query', 'page.title', 'site.host', 'bookmark.path'];
  for (const k of bad) {
    check('chan ' + k, t3.count(k) === false);
  }
  check('van dem duoc khoa binh thuong', t3.count('reader.toggle') === true);

  console.log('\n5. tat di -> xoa so dem');
  t3.setEnabled(false);
  check('da tat', t3.enabled === false);
  check('so dem bi xoa', Object.keys(t3.counters).length === 0, JSON.stringify(t3.counters));

  console.log('\n6. gui that len may chu cuc bo');
  const http = require('node:http');
  let nhan = null;
  const srv = http.createServer((_req, res) => {
    let body = '';
    _req.on('data', (c) => { body += c; });
    _req.on('end', () => {
      try { nhan = JSON.parse(body); } catch { nhan = { raw: body }; }
      res.writeHead(200).end('ok');
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/s`;

  const t4 = new Telemetry({ file, url });
  t4.id = 'test-id';
  t4.setEnabled(true);
  t4.count('app.open');
  t4.count('reader.toggle');
  check('san sang gui', t4.shouldSend() === true);

  const daGui = await t4.send();
  srv.close();
  check('da gui len may chu', daGui !== null);
  check('may chu nhan duoc payload', nhan !== null);
  check('co id an danh', nhan && nhan.id === 'test-id');
  check('co phien ban', nhan && typeof nhan.version === 'string');
  check('KHONG co dia chi IP', nhan && !('ip' in nhan) && !('address' in nhan));
  check('KHONG co duong dan trang', nhan && !JSON.stringify(nhan).includes('http'));
  check('so dem da duoc xoa sau khi gui', Object.keys(t4.counters).length === 0);
  check('khong gui lai ngay lap tuc', t4.shouldSend() === false);

  console.log('\n7. xoa hoan toan');
  t4.setEnabled(true);
  t4.forget();
  check('khong con file', !fs.existsSync(file));

  console.log('\n' + '='.repeat(46));
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });

  if (!failures.length) {
    console.log('TAT CA DAT: ' + pass + ' kiem tra');
    process.exit(0);
  }
  console.log(pass + ' dat, ' + failures.length + ' LOI:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
'use strict';

/**
 * Do hieu nang thuc te cua Nova Browser.
 *
 * Do bang app.getAppMetrics() cua Electron (tong RAM cua ca cay tien trinh
 * electron), khong phai Task Manager, nen khong co thoi gian thu thap.
 *
 * Chay: node tools/bench-perf.js
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-bench-'));

/** Trang "nang": nhieu DOM + vong lap + animation, gan voi mot trang tin tuc/video */
function heavyPage(i) {
  const rows = Array.from({ length: 4000 }, (_, k) =>
    `<div class="row"><span>#${k}</span><b>Tieu de muc so ${k}</b><i>${(k * 37) % 997}</i></div>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Trang nang ${i}</title>
<style>
  body{font:14px sans-serif;margin:0}
  .row{display:flex;gap:10px;padding:3px 8px;border-bottom:1px solid #eee}
  .row:nth-child(odd){background:#f6f8fa}
  .orb{position:fixed;inset:0;pointer-events:none;
       background:radial-gradient(circle at 30% 40%,#4f8cff55,transparent 60%),
                  radial-gradient(circle at 70% 60%,#ff4f8c55,transparent 60%);
       animation:spin 8s linear infinite}
  @keyframes spin{to{transform:rotate(360deg)}}
</style></head><body>
<div class="orb"></div>${rows}
<script>
  // chiem chut bo nho nhu trang thuc te
  window.__junk = [];
  for (let k = 0; k < 60000; k++) window.__junk.push({ k, s: 'chuingoi-' + k });
  let n = 0;
  setInterval(() => { n++; document.title = 'Trang nang ' + ${i} + ' ' + n; }, 1000);
</script></body></html>`;
}

function fmtKB(kb) {
  const mb = kb / 1024;
  return mb >= 1024 ? (mb / 1024).toFixed(2) + ' GB' : mb.toFixed(0) + ' MB';
}

(async () => {
  const server = http.createServer((req, res) => {
    const m = /^\/heavy\/(\d+)/.exec(req.url);
    if (m) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(heavyPage(Number(m[1])));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><title>Trang moi</title><h1>Trang moi</h1>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  console.log('=== DO HIEU NANG NOVA BROWSER ===\n');

  const t0 = Date.now();
  const app = await electron.launch({
    args: [ROOT, '--user-data-dir=' + path.join(TMP, 'p')],
    env: Object.assign({}, process.env, { NOVA_TEST: '1' }),
  });
  const tLaunch = Date.now() - t0;

  const page = await app.firstWindow();
  const tWindow = Date.now() - t0;
  await page.waitForSelector('#tabs');
  await page.waitForSelector('#new-tab');
  const tUI = Date.now() - t0;
  await page.waitForTimeout(1500);

  /** tong RAM (KB) cua cay tien trinh electron */
  const ram = async () => {
    const m = await app.evaluate(({ app: a }) => a.getAppMetrics());
    return {
      total: m.reduce((s, x) => s + x.memory.workingSetSize, 0),
      procs: m.length,
      cpu: m.reduce((s, x) => s + (x.cpu ? x.cpu.percentCPUUsage : 0), 0),
      list: m.map((x) => ({
        type: (x.type || '?'),
        mb: Math.round(x.memory.workingSetSize / 1024),
      })).sort((a, b) => b.mb - a.mb),
    };
  };

  const showBreakdown = async (label) => {
    const r = await ram();
    const gom = {};
    for (const p of r.list) gom[p.type] = (gom[p.type] || 0) + p.mb;
    const phan = Object.entries(gom).map(([k, v]) => `${k} ${v}`).join(' | ');
    console.log(`   ${label.padEnd(20)} ${fmtKB(r.total).padStart(8)}   ${phan}`);
    return r;
  };

  const nav = async (u) => {
    await page.locator('#url').click();
    await page.locator('#url').fill(u);
    await page.locator('#url').press('Enter');
    await page.waitForTimeout(2200);
  };

  const r0 = await showBreakdown('mo app, chua mo tab');
  console.log(`\n   electron.launch() ${tLaunch} ms | cua so ${tWindow} ms | giao dien ${tUI} ms\n`);

  console.log('2. MOT TRANG NANG');
  const tNav = Date.now();
  await nav(`${base}/heavy/1`);
  const tNavMs = Date.now() - tNav;
  const r1 = await showBreakdown('1 trang nang');
  console.log(`   tai trang ${tNavMs} ms | tang ${fmtKB(r1.total - r0.total)}\n`);

  console.log('3. MO THEM TAB');
  const tabs = [2, 3, 4, 5, 6, 7];
  const times = [];
  for (const n of tabs) {
    const t = Date.now();
    await page.locator('#new-tab').click();
    await page.waitForTimeout(320);
    await nav(`${base}/heavy/${n}`);
    times.push(Date.now() - t);
  }
  const r2 = await showBreakdown('7 trang nang');
  console.log(`   moi tab: ${times.join(', ')} ms | tb ${Math.round(times.reduce((a, b) => a + b, 0) / times.length)} ms`);
  console.log(`   them 6 tab: +${fmtKB(r2.total - r1.total)} | moi tab ${fmtKB((r2.total - r1.total) / 6)}\n`);

  console.log('4. TRANG NOI BO');
  await nav('nova://downloads');
  await page.waitForTimeout(700);
  await showBreakdown('nova://downloads');
  console.log('');

  console.log('5. TAT CAC TAB NEN - THU HOI RAM');
  const slept = await page.evaluate(() => {
    const list = [...document.querySelectorAll('#tabs .tab:not(.active)')];
    for (const b of list) b.dispatchEvent(new MouseEvent('mousedown', { button: 1, bubbles: true }));
    return list.length;
  });
  await page.waitForTimeout(7000); // cho he thong trai lai bo nho
  const r3 = await showBreakdown('sau khi ngu ' + slept + ' tab');
  console.log(`   thu hoi duoc ${fmtKB(r2.total - r3.total)}`);
  console.log(`   neu khong co tinh nang ngu: ${fmtKB(r2.total)}\n`);

  await app.close();
  server.close();

  console.log('=== TONG ===');
  console.log(`Khoi dong den giao dien : ${tUI} ms`);
  console.log(`RAM luc moi             : ${fmtKB(r0.total)}`);
  console.log(`RAM 1 tab nang          : ${fmtKB(r1.total)}`);
  console.log(`RAM 7 tab nang          : ${fmtKB(r2.total)}`);
  console.log(`RAM/tab nang them       : ${fmtKB((r2.total - r1.total) / 6)}`);
  console.log(`Ram thu hoi khi ngu tab : ${fmtKB(r2.total - r3.total)}`);
  console.log('\nGhi chu: so RAM tren gom ca tien trinh GPU, tien trinh tien ich,');
  console.log('va ca trang dang mo - khong chi cua tab dang xem.');
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3 });
})().catch((e) => { console.error('LOI:', e.message); process.exit(1); });
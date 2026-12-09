'use strict';

/**
 * Kiem tra cu chi cham: vuot ngang doi tab + keo xuong tai lai.
 *
 * Luu y khi viet test nay: page.evaluate() chay trong CUA SO UNG DUNG, khong
 * phai trong webview. Script cu chi nam trong trang web, nen moi thao tac
 * phai chay qua webview.executeJavaScript() - neu khong se bao "that bai"
 * trong khi app hoan toan dung.
 *
 * Chay: node tools/check-touch.js
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-touch-'));

let pass = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK   ' + name); }
  else { failures.push(name + (extra ? '  ' + extra : '')); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

/** Ma gia lap vuot cham, chay BEN TRONG webview. */
function swipe(fromX, toX, y) {
  return `(() => {
    const el = document.body || document.documentElement;
    const mk = (type, x, live) => {
      const t = new Touch({
        identifier: 1, target: el, clientX: x, clientY: ${y},
        pageX: x, pageY: ${y}, screenX: x, screenY: ${y},
        radiusX: 10, radiusY: 10, rotationAngle: 0, force: 1,
      });
      return new TouchEvent(type, {
        touches: live ? [t] : [],
        targetTouches: live ? [t] : [],
        changedTouches: [t],
        bubbles: true, cancelable: true,
      });
    };
    el.dispatchEvent(mk('touchstart', ${fromX}, true));
    el.dispatchEvent(mk('touchend', ${toX}, false));
    return 1;
  })()`;
}

/** Keo doc trong webview: tu (fromX,fromY) xuong (toX,toY). */
function pull(fromX, fromY, toX, toY) {
  return `(() => {
    const el = document.body || document.documentElement;
    const mk = (type, x, y, live) => {
      const t = new Touch({
        identifier: 1, target: el, clientX: x, clientY: y,
        pageX: x, pageY: y, screenX: x, screenY: y,
        radiusX: 10, radiusY: 10, rotationAngle: 0, force: 1,
      });
      return new TouchEvent(type, {
        touches: live ? [t] : [],
        targetTouches: live ? [t] : [],
        changedTouches: [t],
        bubbles: true, cancelable: true,
      });
    };
    el.dispatchEvent(mk('touchstart', ${fromX}, ${fromY}, true));
    el.dispatchEvent(mk('touchend', ${toX}, ${toY}, false));
    return 1;
  })()`;
}

(async () => {
  let loads = 0;
  const server = http.createServer((_req, res) => {
    loads++;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><title>Trang Cham ${loads}</title>
      <body style="margin:0;height:100vh;background:#123"><h1>${loads}</h1></body>`);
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

  /** chay code trong webview cua tab dang active */
  const inPage = (code) => page.evaluate(
    (src) => {
      const wv = document.querySelector('#slots webview.active, #slots .slot.active webview')
        || document.querySelector('#slots webview');
      if (!wv) return 'khong co webview';
      return wv.executeJavaScript(src);
    },
    code,
  );

  const nav = async (u) => {
    await page.locator('#url').click();
    await page.locator('#url').fill(u);
    await page.locator('#url').press('Enter');
    await page.waitForTimeout(2000);
  };

  const activeTitle = () => page.evaluate(() => {
    const a = document.querySelector('#tabs .tab.active .title');
    return a ? a.textContent.trim() : null;
  });

  console.log('\n1. script da tiem vao trang chua');
  await nav(`${base}/trang-1`);
  await page.waitForTimeout(800);
  const injected = await inPage('!!window.__novaTouch');
  check('script cu chi chay trong trang', injected === true, String(injected));

  console.log('\n2. mo 3 tab');
  await page.locator('#new-tab').click();
  await page.waitForTimeout(500);
  await nav(`${base}/trang-2`);
  await page.locator('#new-tab').click();
  await page.waitForTimeout(500);
  await nav(`${base}/trang-3`);
  check('co 3 tab va dang o tab cuoi', (await page.locator('#tabs .tab').count()) === 3, await activeTitle());

  console.log('\n3. vuot sang trai -> sang tab sau');
  // Phai bat dau o TAB DAU: o tab cuoi thi vuot trai khong co tab sau -
  // giu nguyen la dung, khong phai loi.
  await page.locator('#tabs .tab').nth(0).click();
  await page.waitForTimeout(1200);
  const first = await activeTitle();
  check('dang o tab dau', first === 'Trang Cham 1', first);

  await inPage(swipe(300, 120, 300));
  await page.waitForTimeout(1500);
  const afterNext = await activeTitle();
  check('vuot sang trai chuyen sang tab sau', afterNext !== first, first + ' -> ' + afterNext);
  check('dung sang tab ke tiep', afterNext === 'Trang Cham 2', afterNext);

  console.log('\n4. vuot sang phai -> ve tab truoc');
  await inPage(swipe(120, 300, 300));
  await page.waitForTimeout(1500);
  check('vuot sang phai ve tab truoc', (await activeTitle()) === 'Trang Cham 1', await activeTitle());

  console.log('\n4b. o tab cuoi thi vuot trai giu nguyen');
  await page.locator('#tabs .tab').nth(2).click();
  await page.waitForTimeout(1200);
  await inPage(swipe(300, 120, 300));
  await page.waitForTimeout(1200);
  check('tab cuoi thi khong vuot duoc', (await activeTitle()) === 'Trang Cham 3', await activeTitle());

  console.log('\n5. vuot ngan khong doi tab');
  await inPage(swipe(300, 260, 300));
  await page.waitForTimeout(1200);
  check('vuot duoi ngan giu nguyen tab', (await activeTitle()) === 'Trang Cham 3', await activeTitle());

  console.log('\n6. vuot doc (cuon trang) khong doi tab');
  await inPage(swipe(300, 120, 300).replace(/clientY: 300/g, 'clientY: 700'));
  await page.waitForTimeout(1200);
  check('vuot doc khong lam doi tab', (await activeTitle()) === 'Trang Cham 3', await activeTitle());

  console.log('\n7. keo xuong o dau trang -> tai lai');
  const before = loads;
  await inPage(pull(200, 5, 200, 160));
  await page.waitForTimeout(3000);
  check('keo xuong da tai lai trang', loads > before, before + ' -> ' + loads);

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
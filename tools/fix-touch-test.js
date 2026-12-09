'use strict';

/** Sua cac buoc 3-7 cua check-touch.js: vuot trai phai bat dau o tab dau. */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'tools', 'check-touch.js');
let src = fs.readFileSync(FILE, 'utf8');

const OLD3 = `console.log('\\n3. vuot sang trai -> sang tab sau');
  const last = await activeTitle();
  await inPage(swipe(300, 120, 300));
  await page.waitForTimeout(1500);
  const afterNext = await activeTitle();
  check('vuot sang trai chuyen sang tab sau', afterNext !== last, last + ' -> ' + afterNext);
  check('dung sang tab ke tiep', afterNext === 'Trang Cham 2', afterNext);

  console.log('\\n4. vuot sang phai -> ve tab truoc');
  await inPage(swipe(120, 300, 300));
  await page.waitForTimeout(1500);
  check('vuot sang phai ve tab truoc', (await activeTitle()) === 'Trang Cham 3', await activeTitle());`;

const NEW3 = `console.log('\\n3. vuot sang trai -> sang tab sau');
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

  console.log('\\n4. vuot sang phai -> ve tab truoc');
  await inPage(swipe(120, 300, 300));
  await page.waitForTimeout(1500);
  check('vuot sang phai ve tab truoc', (await activeTitle()) === 'Trang Cham 1', await activeTitle());

  console.log('\\n4b. o tab cuoi thi vuot trai giu nguyen');
  await page.locator('#tabs .tab').nth(2).click();
  await page.waitForTimeout(1200);
  await inPage(swipe(300, 120, 300));
  await page.waitForTimeout(1200);
  check('tab cuoi thi khong vuot duoc', (await activeTitle()) === 'Trang Cham 3', await activeTitle());`;

if (!src.includes(OLD3)) {
  console.error('khong tim thay phan 3-4');
  process.exit(1);
}
src = src.replace(OLD3, NEW3);

// buoc 5-6 phai chay o tab 3 cho nhat quan
src = src.replace(
  `check('vuot duoi ngan giu nguyen tab', (await activeTitle()) === 'Trang Cham 3', await activeTitle());`,
  `check('vuot duoi ngan giu nguyen tab', (await activeTitle()) === 'Trang Cham 3', await activeTitle());`);

// buoc 7: phai keo THAT su xuong duoi, diem dau o tren
const OLD7 = `  await inPage(swipe(200, 205, 10).replace(/clientX: 205/g, 'clientX: 205'));`;
const NEW7 = `  await inPage(pull(200, 5, 200, 160));`;
if (!src.includes(OLD7)) { console.error('khong tim thay buoc 7'); process.exit(1); }
src = src.replace(OLD7, NEW7);

// them helper keo doc
const ANCHOR = '(async () => {\n  let loads = 0;';
const HELPER = `/** Keo doc trong webview: tu (fromX,fromY) xuong (toX,toY). */
function pull(fromX, fromY, toX, toY) {
  return \`(() => {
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
    el.dispatchEvent(mk('touchstart', \${fromX}, \${fromY}, true));
    el.dispatchEvent(mk('touchend', \${toX}, \${toY}, false));
    return 1;
  })()\`;
}

(async () => {
  let loads = 0;`;
if (!src.includes(ANCHOR)) { console.error('khong tim thay cho chen helper'); process.exit(1); }
src = src.replace(ANCHOR, HELPER);

fs.writeFileSync(FILE, src, 'utf8');
console.log('da sua buoc 3-4b va 7 cua check-touch.js');
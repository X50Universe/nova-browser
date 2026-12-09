'use strict';

/**
 * Sinh hinh appx cho Microsoft Store, tu dong ve truc tiep (khong can thu vien anh).
 *
 * Store yeu cau dung kich thuoc chinh xac; thieu hoac sai kich thuoc thi app
 * bi tu choi khi duyet. electron-builder co san hinh mau, nhung hinh mau khong
 * phai logo cua app nen phai tu sinh.
 *
 * Chay: node tools/make-appx-assets.js
 */

const fs = require('node:fs');
const path = require('node:path');
const { render, encodePngWH } = require('./make-icon.js');

const OUT_DIR = path.join(__dirname, '..', 'build', 'appx');
const BG = [0x1b, 0x1b, 0x1f, 0xff]; // nen toi, khop "backgroundColor" trong package.json

/**
 * Tao canvaskich thuoc w x h, chua nen (hoac nen dac), roi dan icon vuong
 * canh giua vao. Icon duoc render o kich thuoc nho hon chieu cao de
 * khi giong nhu "logo" chu khong cham vao canh.
 */
function compose(w, h, iconSide, opts = {}) {
  const canvas = Buffer.alloc(w * h * 4);
  const bg = opts.bg || null;

  if (bg) {
    for (let i = 0; i < canvas.length; i += 4) {
      canvas[i] = bg[0];
      canvas[i + 1] = bg[1];
      canvas[i + 2] = bg[2];
      canvas[i + 3] = bg[3];
    }
  }

  const icon = render(iconSide);
  const offX = Math.round((w - iconSide) / 2);
  const offY = Math.round((h - iconSide) / 2);

  for (let y = 0; y < iconSide; y++) {
    const ty = offY + y;
    if (ty < 0 || ty >= h) continue;
    for (let x = 0; x < iconSide; x++) {
      const tx = offX + x;
      if (tx < 0 || tx >= w) continue;
      const si = (y * iconSide + x) * 4;
      const di = (ty * w + tx) * 4;
      const a = icon[si + 3] / 255;
      if (a === 0) continue;
      // che p alpha (nen luon moc hoac trong suot)
      canvas[di] = Math.round(icon[si] * a + canvas[di] * (1 - a));
      canvas[di + 1] = Math.round(icon[si + 1] * a + canvas[di + 1] * (1 - a));
      canvas[di + 2] = Math.round(icon[si + 2] * a + canvas[di + 2] * (1 - a));
      canvas[di + 3] = Math.max(canvas[di + 3], icon[si + 3]);
    }
  }
  return canvas;
}

/** [ten file, rong, cao, canh icon, nen] */
const ASSETS = [
  ['StoreLogo.png', 50, 50, 44, null],
  ['Square44x44Logo.png', 44, 44, 44, null],
  ['Square150x150Logo.png', 150, 150, 150, null],
  ['Wide310x150Logo.png', 310, 150, 120, null],
  ['SplashScreen.png', 620, 300, 140, BG],
  ['LockScreenLogo.png', 24, 24, 24, null],
];

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [name, w, h, side, bg] of ASSETS) {
    const png = encodePngWH(compose(w, h, side, { bg }), w, h);
    fs.writeFileSync(path.join(OUT_DIR, name), png);
    console.log(`${name.padEnd(22)} ${w}x${h}  ${png.length} bytes`);
  }
  console.log('\nSan xong -> ' + OUT_DIR);
}

main();
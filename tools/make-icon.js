'use strict';

/**
 * Tao icon cho app ma khong can thu vien anh.
 * Sinh ra build/icon.png (256x256) va build/icon.ico (chua PNG, ho tro tu Vista tro len).
 *
 * Chay: node tools/make-icon.js
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SIZE = 256;
const OUT_DIR = path.join(__dirname, '..', 'build');

// ---------------------------------------------------------------------------
// toan hoc
// ---------------------------------------------------------------------------

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Signed distance của hình chữ nhật bo góc (âm = bên trong). */
function sdRoundRect(px, py, hw, hh, r) {
  const qx = Math.abs(px) - hw + r;
  const qy = Math.abs(py) - hh + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - r;
}

/** Khoảng cách từ điểm tới đoạn thẳng AB. */
function sdSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const t = clamp((wx * vx + wy * vy) / (vx * vx + vy * vy), 0, 1);
  return Math.hypot(wx - vx * t, wy - vy * t);
}

/** Chuyen coverage 0..1 thanh alpha byte. */
function aa(dist) {
  return clamp(0.5 - dist, 0, 1);
}

// ---------------------------------------------------------------------------
// ve
// ---------------------------------------------------------------------------

function render(size = SIZE) {
  const px = Buffer.alloc(size * size * 4);
  const c = size / 2;

  // hinh chu N duoc ve theo ti le so voi khung 256
  const k = size / 256;
  const barW = 30 * k;
  const capHW = 96 * k;
  const capHH = 96 * k;
  const top = -70 * k;
  const bottom = 70 * k;
  const leftX = -62 * k;
  const rightX = 62 * k;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = x + 0.5 - c;
      const fy = y + 0.5 - c;

      // nen bo goc, gradient xanh
      const dBg = sdRoundRect(fx, fy, capHW, capHH, 46 * k);
      const aBg = aa(dBg);
      const t = clamp((fx + capHW) / (capHW * 2), 0, 1);
      let r = Math.round(38 + t * 38);
      let g = Math.round(70 + t * 71);
      let b = Math.round(140 + t * 115);

      // chu N trang
      const dLeft = Math.max(Math.abs(fx - leftX) - barW / 2, Math.max(top - fy, fy - bottom));
      const dRight = Math.max(Math.abs(fx - rightX) - barW / 2, Math.max(top - fy, fy - bottom));
      const dDiag = sdSegment(fx, fy, leftX, top, rightX, bottom) - barW / 2;
      const dN = Math.min(dLeft, dRight, dDiag);
      const aN = aa(dN);

      r = Math.round(r * (1 - aN) + 255 * aN);
      g = Math.round(g * (1 - aN) + 255 * aN);
      b = Math.round(b * (1 - aN) + 255 * aN);

      const i = (y * size + x) * 4;
      px[i] = clamp(r, 0, 255);
      px[i + 1] = clamp(g, 0, 255);
      px[i + 2] = clamp(b, 0, 255);
      px[i + 3] = Math.round(aBg * 255);
    }
  }
  return px;
}

// ---------------------------------------------------------------------------
// png
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(rgba, size) {
  return encodePngWH(rgba, size, size);
}

/** Dong goi PNG cho khong hinh vuong (appx can Wide310x150, SplashScreen 620x300). */
function encodePngWH(rgba, width, height) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// ico (ban goc chua PNG)
// ---------------------------------------------------------------------------

function encodeIco(png, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // so anh

  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size;
  entry[1] = size >= 256 ? 0 : size;
  entry[2] = 0;  // so mau
  entry[3] = 0;  // reserved
  entry.writeUInt16LE(1, 4);  // planes
  entry.writeUInt16LE(32, 6); // bit depth
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(header.length + entry.length, 12);

  return Buffer.concat([header, entry, png]);
}

// ---------------------------------------------------------------------------

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const rgba = render();
  const png = encodePng(rgba, SIZE);
  const ico = encodeIco(png, SIZE);

  fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), png);
  fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), ico);

  console.log(`icon.png: ${png.length} bytes`);
  console.log(`icon.ico: ${ico.length} bytes`);
}

module.exports = { render, encodePng, encodePngWH, encodeIco, sdRoundRect, aa, clamp };

if (require.main === module) main();
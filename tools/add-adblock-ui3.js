'use strict';

/** Ghep phan theo doi trang thai chan quang cao vao app.js (lan 2). */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'renderer', 'app.js');
let src = fs.readFileSync(FILE, 'utf8');

const ANCHOR = 'bridge.onStatus((url) => {';
const BLOCK = `bridge.onAdblockState((s) => {
  adblockState = s;
  renderAdblockMenu();
});

bridge.onStatus((url) => {`;

if (src.includes('bridge.onAdblockState')) {
  console.log('da co roi');
  process.exit(0);
}
if (!src.includes(ANCHOR)) {
  console.error('khong tim thay neo');
  process.exit(1);
}
fs.writeFileSync(FILE, src.replace(ANCHOR, BLOCK), 'utf8');
console.log('da them theo doi trang thai chan quang cao');
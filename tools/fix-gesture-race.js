'use strict';

/** Tiem lai gesture.js theo lich thay vi dua vao moc thoi gian nao ca. */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'main.js');
let src = fs.readFileSync(FILE, 'utf8');

const OLD = `  wc.on('dom-ready', run);
  wc.on('did-finish-load', run);
  // Trang tai rat nhanh (may chu cuc bo) co the da "dom-ready" xong TRUOC
  // khi ta kip gan listener - cung loai race lam tab mat tieu de. Phai chay
  // luon mot lan ngay bay gio. gesture.js tu chong inject trung (__novaTouch).
  run();`;

const NEW = `  wc.on('did-start-loading', run);
  wc.on('dom-ready', run);
  wc.on('did-finish-load', run);
  // Trang tai nhanh (may chu cuc bo) co the "dom-ready" xong TRUOC khi ta kip
  // gan listener, con lenh chay som se nem vao context cu cua trang cu.
  // Khong moc thoi gian nao dua duoc - nen them vai lan thu lai lich.
  // gesture.js tu chong inject trung bang co __novaTouch.
  run();
  for (const ms of [250, 800, 2000, 5000]) setTimeout(run, ms);`;

if (src.includes('for (const ms of [250, 800, 2000, 5000])')) {
  console.log('da co roi');
  process.exit(0);
}
if (!src.includes(OLD)) {
  console.error('khong tim thay khoi can sua');
  process.exit(1);
}
fs.writeFileSync(FILE, src.replace(OLD, NEW), 'utf8');
console.log('da them lich tiem lai gesture.js');
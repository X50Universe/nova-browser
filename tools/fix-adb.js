'use strict';

/** Sua loi truyen ham thay vi chuoi cho createAdblock. */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'main.js');
let src = fs.readFileSync(FILE, 'utf8');

const OLD = `const ADB = createAdblock({
  log: debugLog,
  userData: () => app.getPath('userData'),
  kiosk: !!KIOSK,
});`;

const NEW = `const ADB = createAdblock({
  log: debugLog,
  userData: app.getPath('userData'),   // phai la CHUOI, khong phai ham
  kiosk: !!KIOSK,
});`;

if (src.includes(NEW)) { console.log('da sua roi'); process.exit(0); }
if (!src.includes(OLD)) { console.error('khong tim thay khoi'); process.exit(1); }
fs.writeFileSync(FILE, src.replace(OLD, NEW), 'utf8');
console.log('da sua');
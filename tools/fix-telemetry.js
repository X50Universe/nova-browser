'use strict';

/** Sua telemetry.js de an toan khi chay ngoai Electron. */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'telemetry.js');
let src = fs.readFileSync(FILE, 'utf8');

const OLD = `const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app } = require('electron');

const FILE = 'telemetry.json';`;

const NEW = `const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FILE = 'telemetry.json';

/**
 * require('electron') khi chay voi Node thuan tra ve CHUOI duong dan chu
 * khong phai module - nen app se undefined. Phai an toan o moi noi dung app.
 */
function electronApp() {
  try {
    const e = require('electron');
    return e && e.app ? e.app : null;
  } catch {
    return null;
  }
}

function version() {
  const a = electronApp();
  try {
    return a && a.getVersion ? a.getVersion() : (require('../package.json').version || '0');
  } catch {
    return '0';
  }
}

function defaultFile() {
  const a = electronApp();
  try {
    return a && a.getPath ? path.join(a.getPath('userData'), FILE) : path.join(os.tmpdir(), FILE);
  } catch {
    return path.join(os.tmpdir(), FILE);
  }
}`;

if (src.includes('function electronApp()')) { console.log('da sua roi'); process.exit(0); }
if (!src.includes(OLD)) { console.error('khong tim thay khoi dau'); process.exit(1); }
src = src.replace(OLD, NEW);

src = src.replace(
  "this.file = opts.file || path.join(app.getPath('userData'), FILE);",
  'this.file = opts.file || defaultFile();');
src = src.replace(
  "      version: app.getVersion(),",
  '      version: version(),');

fs.writeFileSync(FILE, src, 'utf8');
console.log('da sua telemetry.js cho an toan ngoai Electron');
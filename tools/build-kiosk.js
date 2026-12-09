'use strict';

/**
 * GOI BAN KIOSK CHO KHACH.
 *
 *   node tools/build-kiosk.js <ten-khach> [config.json]
 *
 * Xuat:
 *   dist/kiosk/kiosk-<ten>.json          config day du
 *   dist/kiosk/kiosk.json                 config (cung thu muc exe -> tu dong
 *                                       bat kiosk khi chay file portable)
 *   dist/kiosk/Nova Browser-<ten>-Kiosk.exe   ban portable da nhung config do
 */

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist', 'kiosk');

const DEFAULT_CFG = {
  allowed: [
    '^https?://(www\\.)?google\\.com/',
    '^https?://(www\\.)?youtube\\.com/',
    '^https?://(www\\.)?facebook\\.com/',
  ],
  homepage: 'https://www.google.com/',
  idleResetMinutes: 5,
  allowNewTab: false,
  allowOmnibox: false,
  allowBookmarks: false,
  allowHistory: false,
  allowDownloads: false,
  allowReader: false,
  allowMenu: false,
  allowExtensions: false,
  telemetryUrl: '',
};

function readJSON(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { console.error('Khong doc duoc ' + file + ': ' + e.message); process.exit(1); }
}

function main() {
  const [, , clientName, cfgFile] = process.argv;
  if (!clientName) {
    console.log('Dung: node tools/build-kiosk.js <ten-khach> [config.json]');
    process.exit(1);
  }

  const cfg = cfgFile ? readJSON(path.resolve(cfgFile)) : DEFAULT_CFG;
  fs.mkdirSync(OUT, { recursive: true });

  const cfgPerCustomer = path.join(OUT, 'kiosk-' + clientName + '.json');
  fs.writeFileSync(cfgPerCustomer, JSON.stringify(cfg, null, 2), 'utf8');

  const cfgHere = path.join(OUT, 'kiosk.json');
  fs.writeFileSync(cfgHere, JSON.stringify(cfg, null, 2), 'utf8');

  console.log('Da ghi config:', cfgPerCustomer);
  console.log('Da ghi config (cung thu muc exe):', cfgHere);

  const portableName = 'Nova Browser-' + clientName + '-Kiosk.exe';
  const portablePath = path.join(OUT, portableName);

  console.log('\nDang build portable...');
  execSync(
    'npx electron-builder --win portable --config.extraMetadata.name="Nova Browser ' + clientName + ' Kiosk"',
    { cwd: ROOT, env: { ...process.env, NOVA_TEST: '' }, stdio: 'inherit' }
  );

  const defaultPortable = path.join(ROOT, 'dist', 'Nova Browser-1.0.0-portable.exe');
  if (fs.existsSync(defaultPortable)) {
    fs.copyFileSync(defaultPortable, portablePath);
    fs.unlinkSync(defaultPortable);
    console.log('Portable:', portablePath);
  }

  console.log('\nXong. Chay thu:');
  console.log('  ' + portablePath);
}

main();

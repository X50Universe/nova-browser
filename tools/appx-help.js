'use strict';

/**
 * Kiem tra dieu kien phat hanh len Microsoft Store va in ra phan con thieu.
 *
 * Store "khong chay" la do het thu vien/khong khop ten, khong phai do code.
 * Chuay lenh nay truocc khi build lai, tranh mat thoi gian debug may.
 *
 * Chay: npm run appx:help
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const appx = pkg.build.appx || {};

const problems = [];
const notes = [];

// 1. makeappx.exe - target appx goi truc tiep file nay
function findMakeAppx() {
  const roots = [
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin',
    'C:\\Program Files\\Windows Kits\\10\\bin',
  ];
  for (const base of roots) {
    if (!fs.existsSync(base)) continue;
    const dirs = fs.readdirSync(base).sort().reverse();
    for (const ver of dirs) {
      const found = path.join(base, ver, 'x64', 'makeappx.exe');
      if (fs.existsSync(found)) return found;
    }
  }
  return null;
}

const makeAppx = findMakeAppx();
if (!makeAppx) {
  problems.push('Chua co makeappx.exe (Windows SDK). electron-builder goi truc tiep file nay.');
  notes.push('Cai: winget install --id Microsoft.WindowsSDK.10.0.26100 --exact');
} else {
  notes.push('makeappx.exe: ' + makeAppx);
}

// 2b. option appx phai khop schema cua electron-builder
// (loai loi nay ra thong bao "configuration.appx should be one of these: null"
//  rat kho hieu, them vao day de bao loi ro rang ten option sai)
const schemaPath = path.join(root, 'node_modules', 'app-builder-lib', 'scheme.json');
if (fs.existsSync(schemaPath)) {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const appxDef = (schema.definitions && schema.definitions.AppXOptions) || {};
  const allowed = Object.keys(appxDef.properties || appxDef);
  const wrong = Object.keys(appx).filter((k) => !allowed.includes(k));
  if (wrong.length) {
    problems.push('Option appx khong ton tai trong electron-builder: ' + wrong.join(', ') +
      '\n     Hop le: ' + allowed.join(', '));
  } else {
    notes.push('Cau hinh appx khop schema (' + allowed.length + ' option hop le).');
  }
} else {
  notes.push('Khong tim thay scheme.json, bo qua kiem tra option appx.');
}

// 3. publisher/identity - phai khop chinh xac tai khoan Partner Center
const isPlaceholder = (s) => !s || /^(CN=)?Nova(, O=Nova)?$/.test(s) || s === 'NovaBrowser';
if (isPlaceholder(appx.publisher)) {
  problems.push('publisher van la gia tri mau: "' + appx.publisher + '". Phai doi thanh "CN=<TenCongTy>, O=<TenCongTy>" lay tu Partner Center > Account settings.');
}
if (isPlaceholder(appx.identityName) || isPlaceholder(appx.applicationId)) {
  problems.push('identityName/applicationId van la gia tri mau. Phai khop voi Product name da dat trong Partner Center.');
}
notes.push('identityName se tro thanh ten ngan gon trong Store, vi du "NovaBrowser" -> ten hien thi la "Nova Browser".');

// 3. hinh appx
const assetDir = path.join(root, 'build', 'appx');
const need = ['StoreLogo.png', 'Square44x44Logo.png', 'Square150x150Logo.png', 'Wide310x150Logo.png', 'SplashScreen.png'];
const missing = need.filter((n) => !fs.existsSync(path.join(assetDir, n)));
if (missing.length) {
  problems.push('Thieu hinh appx: ' + missing.join(', '));
} else {
  notes.push('Hinh appx: du ' + need.length + ' tep.');
}

// 4. ban build cuoi
const dist = path.join(root, 'dist');
const msix = fs.existsSync(dist)
  ? fs.readdirSync(dist).filter((f) => f.endsWith('.msix') || f.endsWith('.appx'))
  : [];
notes.push(msix.length ? 'Da co goi: ' + msix.join(', ') : 'Chua build .msix lan nao.');

console.log('=== KIEM TRA PHAT HANH MICROSOFT STORE ===\n');
console.log('Ten phan mem : ' + pkg.productName + ' ' + pkg.version);
console.log('displayName : ' + (appx.displayName || '(chua dat)'));
console.log('publisher    : ' + (appx.publisher || '(chua dat)'));
console.log('identityName : ' + (appx.identityName || '(chua set)'));
console.log('');

for (const n of notes) console.log('  - ' + n);
console.log('');

if (!problems.length) {
  console.log('DA DU DIEU KIEN BUILD. Chay: npm run dist:appx');
  process.exit(0);
}

console.log('CON THIEU (' + problems.length + '):');
for (const p of problems) console.log('  ! ' + p);
console.log('\nSua xong chay lai lenh nay.');
process.exit(1);
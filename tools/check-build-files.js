'use strict';

/**
 * Kiem tra app.asar da dong goi co day du module khong.
 *
 * Loi: electron-builder chi dua "files" khai bao vao app.asar. Neu them file
 * moi (vi du importer.js) ma quen them vao danh sach, ban unpacked/portable
 * se chet ngay luc khoi dong voi "Cannot find module" - trong khi ban chay
 * dev (node .) thi van binh thuong vi doc truc tiep tu thu muc.
 *
 * Chay: node tools/check-build-files.js
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const ASAR = path.join(root, 'dist', 'win-unpacked', 'resources', 'app.asar');

if (!fs.existsSync(ASAR)) {
  console.log('chua build, bo qua (khong thay dist/win-unpacked/resources/app.asar)');
  process.exit(0);
}

let asar;
try {
  asar = require('@electron/asar');
} catch {
  console.log('khong co @electron/asar, bo qua kiem tra');
  process.exit(0);
}

const entries = asar.listPackage(ASAR).map((p) => p.replace(/^[\\/]/, '').replace(/\\/g, '/'));
if (process.env.SHOW_ASAR) console.log('\nNoi dung app.asar:\n' + entries.join('\n'));
const has = (rel) => entries.includes(rel.replace(/\\/g, '/'));

// 1) cac module ma main.js require
const mainSrc = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
const requires = [...mainSrc.matchAll(/require\('(\.\/[^']+)'\)/g)].map((m) => m[1]);

// 2) cac file renderer ma index.html/app.js can
const html = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'renderer', 'app.js'), 'utf8');
const assets = [
  ...[...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => 'renderer/' + m[1]),
];

const missing = [
  ...requires.map((r) => ({ what: r, target: r.replace('./', '') + '.js' })),
  ...assets.filter((a) => !a.includes('http')).map((a) => ({ what: a, target: a })),
].filter((x) => !has(x.target));

console.log(`module main.js require: ${requires.length}`);
console.log(`tai nguyen giao dien: ${assets.length}`);
console.log(`tong muc trong asar: ${entries.length}`);

if (!missing.length) {
  console.log('\nOK - app.asar co du moi module va tai nguyen.');
  process.exit(0);
}

console.log(`\nTHIEU TRONG app.asar (${missing.length}):`);
for (const m of missing) console.log(`  - ${m.what}  (can co ${m.target})`);
console.log('\nSua "build.files" trong package.json roi build lai.');
process.exit(1);
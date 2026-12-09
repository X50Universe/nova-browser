'use strict';

/** Tim cach tu lam cache ma thu vien ho tro. */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const base = path.join(root, 'node_modules', '@cliqz', 'adblocker-electron', 'dist', 'commonjs');

const hits = [];
function walk(dir) {
  let list;
  try { list = fs.readdirSync(dir); } catch { return; }
  for (const f of list) {
    const fp = path.join(dir, f);
    const st = fs.statSync(fp);
    if (st.isDirectory()) { walk(fp); continue; }
    if (!f.endsWith('.js')) continue;
    const s = fs.readFileSync(fp, 'utf8');
    for (const m of s.matchAll(/class (\w*(?:Cache|Config)\w*)/g)) {
      hits.push(path.relative(base, fp) + ' -> ' + m[1]);
    }
    for (const m of s.matchAll(/(\w+)\.read\s*=\s*function/g)) {
      hits.push(path.relative(base, fp) + ' read= ' + m[1]);
    }
  }
}
walk(base);
console.log(hits.slice(0, 25).join('\n') || '(khong tim thay class Cache/Config)');

// xem file dinh nghia ham read
const idxFile = path.join(base, 'index.js');
if (fs.existsSync(idxFile)) {
  const s = fs.readFileSync(idxFile, 'utf8');
  const i = s.indexOf('read =');
  console.log('\n--- nghi dinh read ---');
  console.log(s.slice(Math.max(0, i - 300), i + 260));
}
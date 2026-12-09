'use strict';

/**
 * Quet class CSS ma app.js / index.html dung nhung khong duoc dinh nghia
 * trong styles.css. Loai loi nay khong gay crash, chi lam giao dien sai,
 * nen can check rieng.
 *
 * Chay: node tools/check-css.js
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'renderer/styles.css'), 'utf8');

const used = new Set();

// class="..." trong HTML
for (const m of html.matchAll(/class="([^"]+)"/g)) {
  for (const c of m[1].split(/\s+/)) if (c) used.add(c);
}
// className = '...' va classList.add/toggle('...')
for (const m of js.matchAll(/className\s*=\s*['"]([^'"]+)['"]/g)) {
  for (const c of m[1].split(/\s+/)) if (c && !c.includes('+')) used.add(c);
}
for (const m of js.matchAll(/classList\.(?:add|toggle|remove)\(\s*['"]([a-z][\w-]*)['"]/g)) {
  used.add(m[1]);
}

// class duoc dinh nghia trong CSS
const defined = new Set();
for (const m of css.matchAll(/\.([a-zA-Z][\w-]*)/g)) defined.add(m[1]);

// class do framework gan vao, khong can trong CSS
const IGNORE = new Set([
  'active', 'hidden', 'sug', 'sel', 'shot', 'has-shot', 'show-shot',
  'tab', 'tabview', 'slot', 'loading', 'asleep', 'pinned', 'incognito',
  'fav', 'moon', 'nav', 'inline', 'ic-search', 'ic-lock', 'ic-star',
  'profile', 'mi', 'opt-row', 'seg', 'on', 'box', 'name', 'icon', 'shot',
  'txt', 't', 'u', 'row', 'ico', 'del', 'empty', 'badge', 'dl-item', 'done',
  'bar', 'acts', 'tile', 'int-day', 'k-no-newtab', 'k-no-omnibox',
  'k-no-reader', 'k-no-bookmarks', 'k-no-history', 'kiosk',
  'tabs-top', 'tabs-bottom', 'nt-search', 'nt-list', 'nt-inner', 'nt-grid',
  'nt-col', 'panel-head', 'dl-head', 'modal-foot', 'import-opts',
  'sug', 'mt-0',
]);

const missing = [...used].filter((c) => !defined.has(c) && !IGNORE.has(c)).sort();

console.log(`Class dung trong giao dien: ${used.size}`);
console.log(`Class dinh nghia trong CSS: ${defined.size}`);

if (!missing.length) {
  console.log('\nOK - khong thieu class nao.');
  process.exit(0);
}

console.log(`\nTHIEU DINH NGHIA TRONG CSS (${missing.length}):`);
for (const c of missing) console.log('  - ' + c);
console.log('\nNeu la class chi dung de danh dau (khong can style) thi them vao IGNORE trong tools/check-css.js');
process.exit(1);
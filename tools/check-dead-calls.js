'use strict';

/**
 * BAT HAM GOI MA KHONG TON TAI.
 *
 * Ly do co khi nay: trong main.js co
 *     if (wc && canGo(wc, 'canGoBack')) go(wc, 'back');
 * va ca `canGo` lan `go` deu khong duoc dinh nghia o bat ky dau. No chi
 * chet khi nguoi dung bam "Quay lai" tren trang noi bo - test UI khong bao
 * gio cham nho do, nen loi ngam mat den khi co test dung tinh huong do.
 *
 * `node --check` chi kiem CUNG, khong kiem pham vi (scope). Thu vien phan
 * tach lai (acorn/espree) thi du an khong cai. Vay dung heuristic hep:
 * chi bao ten
 *   1. duoc goi nhu `ten(` - khong phai `a.ten(`,
 *   2. khong phai tu khoa JavaScript,
 *   3. xuat hien DUNG MOT LAN trong ca file, sau khi da bo comment + chuoi.
 *
 * Dieu kien (3) la chua chon: mot ham that su duoc dinh nghia thi ten cua
 * no xuat hien it nhat hai lan (cho + noi goi), con ham ma khong ton tai
 * thi chi co duy nhat diem goi. It nhiemu hon nhieu.
 *
 * Chay: node tools/check-dead-calls.js
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

/**
 * Danh sach tep quet mac dinh. Cho phep truyen duong dan qua lenh de kiem
 * tra file bat ky:
 *   node tools/check-dead-calls.js duong/dan/a.js
 */
const EXTRA = process.argv.slice(2);
const FILES = EXTRA.length ? EXTRA : [
  'main.js', 'preload.js', 'store.js', 'kiosk.js', 'adblock.js',
  'telemetry.js', 'optimize.js', 'importer.js', 'reader.js', 'gesture.js',
  path.join('renderer', 'app.js'),
];

/** Bien toan cuc cua Node/Electron/trinh duyet - goi chung khong loi. */
const KNOWN = new Set([
  // ES
  'Array', 'ArrayBuffer', 'BigInt', 'Boolean', 'Date', 'Error', 'EvalError',
  'Function', 'JSON', 'Map', 'Math', 'Number', 'Object', 'Promise', 'Proxy',
  'RangeError', 'Reflect', 'RegExp', 'Set', 'String', 'Symbol', 'TypeError',
  'URIError', 'URL', 'URLSearchParams', 'WeakMap', 'WeakSet', 'Intl', 'TextDecoder',
  'TextEncoder', 'AbortController', 'Buffer', 'Int8Array', 'Uint8Array',
  'Float32Array', 'Float64Array', 'Uint32Array', 'BigInt64Array', 'queueMicrotask',
  'structuredClone', 'fetch', 'globalThis', 'parseInt', 'parseFloat', 'isNaN',
  'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI',
  // tu khoa
  'if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'new', 'delete',
  'do', 'else', 'function', 'await', 'void', 'in', 'of', 'instanceof', 'case',
  'super', 'this', 'throw', 'try', 'finally', 'break', 'continue', 'yield',
  'class', 'const', 'let', 'var', 'import', 'export', 'default', 'extends',
  'async', 'get', 'set', 'static', 'debugger',
  // Node / Electron
  'require', 'process', 'console', 'setTimeout', 'setInterval', 'clearTimeout',
  'clearInterval', 'setImmediate', 'clearImmediate', 'URL', 'Buffer', 'module',
  'exports', '__dirname', '__filename',
  // DOM
  'document', 'window', 'navigator', 'location', 'history', 'localStorage',
  'sessionStorage', 'fetch', 'alert', 'confirm', 'prompt', 'requestAnimationFrame',
  'cancelAnimationFrame', 'getComputedStyle', 'requestIdleCallback', 'queueMicrotask',
  'HTMLElement', 'CustomEvent', 'Event', 'FileReader', 'Blob', 'FormData',
  'IntersectionObserver', 'ResizeObserver', 'MutationObserver', 'performance',
  'matchMedia', 'CSS', 'Image', 'Node', 'URLSearchParams',
]);

/**
 * Bo comment va chuoi, giu nguyen so dong de bao loi sai cho.
 * Khong the cat comment '//' trong chuoi roi cat nham - vi du duong dan
 * "https://x" se lam phan duoi no bien mat.
 */
function strip(src) {
  let out = '';
  let i = 0;
  let mode = 'code'; // code | line | block | sq | dq | tpl
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (mode === 'code') {
      if (c === '/' && d === '/') { mode = 'line'; out += '  '; i += 2; continue; }
      if (c === '/' && d === '*') { mode = 'block'; out += '  '; i += 2; continue; }
      if (c === "'") { mode = 'sq'; out += ' '; i++; continue; }
      if (c === '"') { mode = 'dq'; out += ' '; i++; continue; }
      if (c === '`') { mode = 'tpl'; out += ' '; i++; continue; }
      out += c; i++; continue;
    }
    if (mode === 'line') {
      if (c === '\n') { mode = 'code'; out += '\n'; } else out += ' ';
      i++; continue;
    }
    if (mode === 'block') {
      if (c === '*' && d === '/') { mode = 'code'; out += '  '; i += 2; continue; }
      out += c === '\n' ? '\n' : ' '; i++; continue;
    }
    // chuoi
    if (mode === 'sq' || mode === 'dq') {
      if (c === '\\') { out += '  '; i += 2; continue; }
      if ((mode === 'sq' && c === "'") || (mode === 'dq' && c === '"')) { mode = 'code'; out += ' '; i++; continue; }
      out += c === '\n' ? '\n' : ' '; i++; continue;
    }
    if (mode === 'tpl') {
      if (c === '\\') { out += '  '; i += 2; continue; }
      if (c === '`') { mode = 'code'; out += ' '; i++; continue; }
      out += c === '\n' ? '\n' : ' '; i++; continue;
    }
  }
  return out;
}

let fail = 0;
let scanned = 0;

for (const rel of FILES) {
  // resolve chu khong join: khi nguoi dung truyen duong dan TUYET DOI,
  // path.join noi chong hai thanh thanh mot duong dan khong ton tai.
  const file = path.resolve(ROOT, rel);
  if (!fs.existsSync(file)) { console.log('  bo qua (khong ton tai): ' + rel); continue; }
  scanned++;
  const clean = strip(fs.readFileSync(file, 'utf8'));

  // 1. moi noi goi dang `ten(` - khong co dau cham phia truoc
  const calls = new Map(); // ten -> danh sach dong
  const re = /(^|[^\w$.?])([A-Za-z_$][\w$]*)\s*\(/g;
  let m;
  while ((m = re.exec(clean)) !== null) {
    const name = m[2];
    if (KNOWN.has(name)) continue;
    const before = m[1];

    // `return foo(` / `await foo(` van la GOI THAT, khong bo qua. Chi can
    // lo khi chinh `ten` la tu khoa - da lo o KNOWN.
    // Lo truong hop IIFE: `function(){}()` va `(function(){})()`
    const afterName = clean.slice(m.index + before.length + name.length, m.index + before.length + name.length + 40);
    if (/^\s*\(\s*(?:function|class|async)\b/.test(afterName)) continue;

    // Shorthand doi tuong / lop: `{ read(` va `{ async read(` va `{ *gen(`.
    // Phai cho phep `async` / `get` / `set` / `*` truoc ten, neu khong se bo
    // sot moi phuong thuc viet kieu nay (lan chay truoc bao 41 loi gia).
    const head = clean.slice(Math.max(0, m.index - 200), m.index + before.length);
    if (/(^|[{,])\s*(?:async\s+|get\s+|set\s+|\*\s*)*$/.test(head)) continue;

    const line = clean.slice(0, m.index).split('\n').length;
    if (!calls.has(name)) calls.set(name, []);
    calls.get(name).push(line);
  }

  // 2. tap ten DA duoc khai bao trong file
  //
  // KHONG dem so lan xuat hien - do sai. `function slotOf(` cung khop mau
  // "loi goi", nen mot ham that su bi tinh thanh 2 lan va ket luan la khong
  // co khai bao (loi nay lam linter bao 135 loi gia o lan chay truoc).
  // Phai nhin CACH xuat hien, khong phai BAO NHIEU lan.
  const declared = new Set();
  const addRe = (re) => {
    let d;
    while ((d = re.exec(clean)) !== null) declared.add(d[1]);
  };
  addRe(/function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g);                 // function ten(
  addRe(/(?:^|[\s;,({[])(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g); // const ten =
  addRe(/(?:^|[\s;,({[])(?:async\s+)?class\s+([A-Za-z_$][\w$]*)/g);   // class Ten
  // Tham so: quet MOI nhom `( ... )` dung truoc `=>` hoac `{`, lay het
  // dinh danh ben trong.
  // KHONG dung lookahead dang `(?:,\w+\s*)*` - no backtracking vo han, linter
  // treo mat 3 phut o lan chay truoc. Thay bang quet nhom dau ngoac.
  const PARAM_RE = /\(([^()]*)\)\s*(?:=>|\{)/g;
  let pm = PARAM_RE.exec(clean);
  while (pm) {
    const ids = String(pm[1] || '').match(/[A-Za-z_$][\w$]*/g) || [];
    for (const id of ids) declared.add(id);
    pm = PARAM_RE.exec(clean);
  }
  addRe(/(?:^|[\s;,({[])([A-Za-z_$][\w$]*)\s*=(?!=)/g);              // gan: ten =
  addRe(/([A-Za-z_$][\w$]*)\s*:/g);                                  // khoa doi tuong / nhan

  // Phuong thuc trong `class`. Khong duoc quy tac `{` o tren bat, vi phuong
  // thuc lop nam ngay sau `}` cua method truoc - khong co `{` hay `,` phia
  // truoc. Phai tim class roi dem dau ngoac de lay dung phan than. KHONG
  // them `}` vao quy tac cua, cach do se bo sot loi that.
  const CLASS_RE = /\bclass\b[^{]*\{/g;
  let cm = CLASS_RE.exec(clean);
  while (cm) {
    const open = cm.index + cm[0].length - 1;
    let depth = 0;
    let end = open;
    for (let i = open; i < clean.length; i++) {
      if (clean[i] === '{') depth++;
      else if (clean[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    const body = clean.slice(open, end + 1);
    for (const mm of body.matchAll(/^[ \t]+(?:static\s+)?(?:async\s+|get\s+|set\s+|\*\s*)*([A-Za-z_$][\w$]*)\s*\(/gm)) {
      declared.add(mm[1]);
    }
    cm = CLASS_RE.exec(clean);
  }
  // Tham so pha: ({ a, b }) => hoac const { a, b } =
  // Regex literal co `/g` phai NAM NGOAI vong lap. Neu dat trong dieu kien
  // `while`, no duoc tao lai moi lan -> lastIndex luon 0 -> khop lai cung
  // ket qua -> lap vo han. Day la loi treo thu hai cua chinh file nay.
  const DESTRUCT_RE = /\{([^{}]*)\}\s*(?=[,)=])/g;
  let dm = DESTRUCT_RE.exec(clean);
  while (dm) {
    for (const part of dm[1].split(',')) {
      const id = part.trim().split(/[:\s]/)[0];
      if (/^[A-Za-z_$][\w$]*$/.test(id)) declared.add(id);
    }
    dm = DESTRUCT_RE.exec(clean);
  }

  const suspects = [];
  for (const [name, lines] of calls) {
    if (declared.has(name)) continue;
    suspects.push({ name, lines });
  }

  if (!suspects.length) { console.log('  OK   ' + rel); continue; }

  for (const s of suspects) {
    fail++;
    console.log('  FAIL ' + rel + ':' + s.lines[0] + '  goi `' + s.name + '()` nhung khong dinh nghia o dau');
  }
}

console.log('\n' + '='.repeat(46));
console.log('quet ' + scanned + ' tep');
if (!fail) {
  console.log('OK - khong co ham goi ma khong ton tai');
  process.exit(0);
}
console.log(fail + ' cho nghi doi');
process.exit(1);
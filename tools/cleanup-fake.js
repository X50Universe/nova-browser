'use strict';

/**
 * Gop file tu thu muc anh "文档プロジェクト" (sinh ra khi lenh ghi file bi
 * hong) vao thu muc that, roi xoa thu muc anh di.
 *
 * Khong dung Copy-Item: PowerShell lam mang chuoi Unicode o ten thu muc,
 * "文档プロジェクト" khong con la "ドキュメントプロジェクト" nua.
 */

const fs = require('node:fs');
const path = require('node:path');

const DOCS = path.dirname(__dirname); // .../Documents
const REAL = path.join(DOCS, 'デフォルトプロジェクト');
const FAKE = path.join(DOCS, 'ドキュメントプロジェクト');

function walk(dir, base, out = []) {
  let list;
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, base, out);
    else out.push(path.relative(base, full));
  }
  return out;
}

if (!fs.existsSync(FAKE)) {
  console.log('khong con thu muc anh - sach');
  process.exit(0);
}

const files = walk(FAKE, FAKE);
let moved = 0;
let same = 0;

for (const rel of files) {
  const src = path.join(FAKE, rel);
  const dst = path.join(REAL, rel);
  if (fs.existsSync(dst)) { same++; continue; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  console.log('  chuyen: ' + rel);
  moved++;
}

console.log('\nda co san: ' + same + ' | chuyen moi: ' + moved);

fs.rmSync(FAKE, { recursive: true, force: true });
console.log(fs.existsSync(FAKE) ? 'KHONG xoa duoc thu muc anh' : 'da xoa thu muc anh');
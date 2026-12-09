'use strict';

/**
 * So sanh chi phi I/O: ghi toan bo JSON moi lan (cach cu) vs journal (cach moi).
 * Mo phong: 5000 muc lich su, nguoi dung xem 100 trang ( moi trang 2 thao tac ).
 * Chay: node tools/bench-io.js
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../store');

const OPS = 200; // 100 trang x 2 thao tac (ghi lich su + ghi nhan)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-bench-'));

function seed() {
  const history = [];
  for (let i = 0; i < 5000; i++) {
    history.push({
      url: `https://example${i}.com/some/long/path?with=query&and=more=params`,
      title: `Trang so ${i} - tieu de tieng viet co dau`,
      visitedAt: Date.now() - i * 1000,
    });
  }
  return {
    settings: { searchEngine: 'bing', homepage: '', theme: 'system', tabsPosition: 'bottom' },
    bookmarks: [{ url: 'https://github.com', title: 'GitHub', addedAt: Date.now() }],
    history,
    session: { tabs: [], activeId: null },
  };
}

function bytesOf(file) {
  try { return fs.statSync(file).size; } catch { return 0; }
}

// --- cach CU: ghi de toan bo file, debounce 250ms -------------------------
function benchOld() {
  const data = seed();
  const file = path.join(dir, 'old.json');
  let written = 0;
  let writes = 0;
  const t0 = process.hrtime.bigint();

  for (let i = 0; i < OPS; i++) {
    // moi thao tac: ghi lai toan bo file (nhu code cu: save() -> debounce 250ms)
    data.history.unshift({ url: `https://new${i}.com`, title: `New ${i}`, visitedAt: Date.now() });
    const text = JSON.stringify(data, null, 2);
    fs.writeFileSync(file, text, 'utf8');
    written += Buffer.byteLength(text);
    writes++;
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;

  // dem thêm phan ghi khi thoat (flush)
  const finalText = JSON.stringify(data, null, 2);
  fs.writeFileSync(file, finalText, 'utf8');
  written += Buffer.byteLength(finalText);
  writes++;

  fs.rmSync(file, { force: true });
  return { writes, written, ms };
}

// --- cach MOI: journal 5s + compact 60s -----------------------------------
function benchNew() {
  const snapshot = path.join(dir, 'nova-store.json');
  const journal = path.join(dir, 'nova-journal.log');
  fs.writeFileSync(snapshot, JSON.stringify(seed(), null, 2), 'utf8'); // lan ghi dau tien
  fs.writeFileSync(journal, '', 'utf8');

  const s = new Store(dir, { flushMs: 100000, compactMs: 100000 });
  let written = Buffer.byteLength(fs.readFileSync(snapshot));
  let writes = 1;
  const t0 = process.hrtime.bigint();

  for (let i = 0; i < OPS; i++) {
    s.addHistory(`https://new${i}.com`, `New ${i}`);
    s.toggleBookmark(`https://fav${i}.com`, `Fav ${i}`);
    // mo phong 5 giay da troi qua -> moi flush 1 lan
    if (i % 2 === 1) {
      s.flushJournal();
      written += bytesOf(journal);
      writes++;
    }
  }
  s.flush();
  written += bytesOf(journal) + bytesOf(snapshot);
  writes += 2;

  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  fs.rmSync(dir, { recursive: true, force: true });
  return { writes, written, ms };
}

const oldR = benchOld();
const newR = benchNew();

const mb = (n) => (n / 1048576).toFixed(2);
console.log(`Mo phong: ${OPS} thao tac tren kho du lieu ~5000 muc lich su\n`);
console.log('                  so lan ghi     tong bytes ghi      thoi gian');
console.log(`Cach cu (ghi de): ${String(oldR.writes).padStart(10)}   ${mb(oldR.written).padStart(10)} MB   ${oldR.ms.toFixed(0).padStart(8)} ms`);
console.log(`Cach moi (journal):${String(newR.writes).padStart(10)}   ${mb(newR.written).padStart(10)} MB   ${newR.ms.toFixed(0).padStart(8)} ms`);
console.log('');
console.log(`Giam ${(100 - (newR.written / oldR.written) * 100).toFixed(1)}% dung luong ghi, ${(oldR.writes / newR.writes).toFixed(1)}x it lan ghi`);
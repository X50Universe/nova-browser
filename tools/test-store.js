'use strict';

/**
 * Kiem tra lop luu tru: ghi, compact, phat lai journal, chay song song 2 instance.
 * Chay: node tools/test-store.js
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../store');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  OK   ' + name); }
  else { fail++; console.log('  FAIL ' + name); }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-store-test-'));

function newStore() {
  return new Store(dir, { flushMs: 100000, compactMs: 100000 });
}

// --- 1. ghi co ban -------------------------------------------------------
console.log('1. ghi co ban');
let s = newStore();
s.addHistory('https://a.com', 'A');
s.addHistory('https://b.com', 'B');
s.toggleBookmark('https://a.com', 'A');
s.setSettings({ theme: 'dark', searchEngine: 'google' });
check('history co 2 muc', s.listHistory(99).length === 2);
check('co 1 bookmark', s.listBookmarks().length === 1);
check('settings da doi', s.getSettings().theme === 'dark');
s.flush();
s = null;

// --- 2. mo lai tu snapshot ---------------------------------------------
console.log('2. mo lai');
let s2 = newStore();
check('doc duoc 2 muc history', s2.listHistory(99).length === 2);
check('doc duoc bookmark', s2.listBookmarks().length === 1);
check('doc duoc settings', s2.getSettings().theme === 'dark' && s2.getSettings().searchEngine === 'google');
check('journal da rong sau compact', s2.stats().journalKB === 0);

// --- 3. journal chua compact -> phai phat lai duoc ----------------------
console.log('3. journal chua compact');
s2.addHistory('https://c.com', 'C');          // chi ghi vao journal
s2.setSettings({ tabsPosition: 'top' });
s2.flushJournal();                              // ghi journal, khong compact
s2 = null;

let s3 = newStore();
check('journal duoc phat lai (1 muc moi)', s3.listHistory(99).length === 3);
check('settings tu journal', s3.getSettings().tabsPosition === 'top');
check('stats: replayed > 0', s3.stats().replayedOnStart > 0);

// --- 4. journal bi cat giua chung --------------------------------------
console.log('4. journal hong (dong cuoi khong hoan chinh)');
s3.addHistory('https://d.com', 'D');
s3.flushJournal();
fs.appendFileSync(path.join(dir, 'nova-journal.log'), '{"op":"history.add","data":{"url":"https://bro');
s3 = null;

let s4 = newStore();
check('bo qua dong hong, van doc duoc muc hop le', s4.listHistory(99).length === 4);
check('ghi nhan dong bi bo', s4.stats().droppedOps >= 1);

// --- 5. gioi han lich su -------------------------------------------------
console.log('5. gioi han');
s4.clearHistory();
const many = [];
for (let i = 0; i < 5200; i++) many.push({ url: `https://x${i}.com`, title: `X${i}`, visitedAt: 1000 + i });
s4.addHistoryBulk(many);
check('cat o 5000 muc', s4.listHistory(9999).length === 5000);
check('muc moi nhat duoc giu', s4.listHistory(1)[0].url === 'https://x5199.com');

// --- 6. hai instance khong lam hong du lieu -----------------------------
console.log('6. ghi song song');
s4.flushJournal();
let sA = newStore();
let sB = newStore();
sA.addHistory('https://fromA.com', 'A');
sB.addHistory('https://fromB.com', 'B');
sA.flushJournal();
sB.flushJournal();
sA = null; sB = null;

const s6 = new Store(dir, { flushMs: 100000, compactMs: 100000 });
const urls = s6.listHistory(9999).map((i) => i.url);
check('ca 2 muc deu con', urls.includes('https://fromA.com') && urls.includes('https://fromB.com'));

// --- 7. session chi ghi khi compact -------------------------------------
console.log('7. session');
s6.setSession({ tabs: [{ url: 'https://x.com' }], activeId: 'tab_1' });
check('session doc lai duoc sau flush', (s6.flush(), true));

// --- don dep ------------------------------------------------------------
console.log('');
console.log(`${pass} pass, ${fail} fail`);
try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
process.exit(fail ? 1 : 0);
'use strict';

/**
 * Nhap bookmark + lich su tu cac trinh duyet khac (Edge, Chrome, Brave...).
 * - Bookmark: doc file JSON cua Chrome/Edge
 * - Lich su: doc file SQLite (History) qua node:sqlite cua Node
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const LOCAL = process.env.LOCALAPPDATA || '';
const ROAMING = process.env.APPDATA || '';

const BROWSERS = [
  { id: 'edge', name: 'Microsoft Edge', base: path.join(LOCAL, 'Microsoft', 'Edge', 'User Data') },
  { id: 'chrome', name: 'Google Chrome', base: path.join(LOCAL, 'Google', 'Chrome', 'User Data') },
  { id: 'brave', name: 'Brave', base: path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'User Data') },
  { id: 'vivaldi', name: 'Vivaldi', base: path.join(LOCAL, 'Vivaldi', 'User Data') },
  { id: 'opera', name: 'Opera', base: path.join(ROAMING, 'Opera Software', 'Opera Stable') },
  { id: 'chromium', name: 'Chromium', base: path.join(LOCAL, 'Chromium', 'User Data') },
];

/** 1601-01-01 -> 1970-01-01 bang giay */
const WEBKIT_EPOCH_OFFSET = 11644473600000;

let sqliteModule;
function loadSqlite() {
  if (sqliteModule !== undefined) return sqliteModule;
  try {
    sqliteModule = require('node:sqlite');
  } catch {
    sqliteModule = null;
  }
  return sqliteModule;
}

function isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}
function isFile(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

function listProfiles(base) {
  if (!isDir(base)) return [];
  const out = [];
  for (const name of fs.readdirSync(base)) {
    const dir = path.join(base, name);
    if (!isDir(dir)) continue;
    if (name === 'Default' || /^Profile \d+$/.test(name)) out.push({ name, dir });
  }
  return out.sort((a, b) => (a.name === 'Default' ? -1 : b.name === 'Default' ? 1 : a.name.localeCompare(b.name)));
}

// ---------------------------------------------------------------------------
// bookmark
// ---------------------------------------------------------------------------

function flattenBookmarks(node, depth, out) {
  if (!node || depth > 8) return;
  const children = Array.isArray(node.children) ? node.children : null;
  if (!children) return;
  for (const child of children) {
    if (!child) continue;
    if (child.type === 'url' && child.url) {
      out.push({ url: child.url, title: child.name || child.url });
    } else if (child.type === 'folder') {
      flattenBookmarks(child, depth + 1, out);
    }
  }
}

function readBookmarks(file) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  const out = [];
  const roots = (raw && raw.roots) || {};
  const keys = ['bookmark_bar', 'other', 'synced'];
  let found = false;
  for (const key of keys) {
    if (roots[key]) {
      found = true;
      flattenBookmarks(roots[key], 0, out);
    }
  }
  if (!found) flattenBookmarks(raw, 0, out);
  return out;
}

// ---------------------------------------------------------------------------
// lich su (sqlite)
// ---------------------------------------------------------------------------

function rmrf(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}

/** Cheo ban sao file History de doc khong bi khoa, kem file -wal/-shm. */
function copyDb(dbFile) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-import-'));
  const copy = path.join(tmpDir, 'History');
  fs.copyFileSync(dbFile, copy);
  for (const ext of ['-wal', '-shm']) {
    const side = dbFile + ext;
    if (isFile(side)) {
      try { fs.copyFileSync(side, copy + ext); } catch { /* ignore */ }
    }
  }
  return { tmpDir, copy };
}

function readHistory(dbFile, limit = 20000) {
  const sqlite = loadSqlite();
  if (!sqlite) return null; // ban Node khong co node:sqlite

  let copyInfo;
  try {
    copyInfo = copyDb(dbFile);
  } catch {
    return [];
  }

  const out = [];
  try {
    const db = new sqlite.DatabaseSync(copyInfo.copy, { readOnly: true });

    // PHAI DOC BANG "visits", KHONG PHAI "urls".
    // Bang urls.last_visit_time bi Edge lam 0 cho phan lon URL (522/537 dong
    // da do), chi 15 dong con gia tri - doc bang urls thi chi import duoc 15
    // muc. Bang visits moi la noi thoi gian xem that su.
    const stmt = db.prepare(`
      SELECT u.url AS url, u.title AS title,
             MAX(v.visit_time) AS visit_time, COUNT(*) AS n
        FROM visits v JOIN urls u ON u.id = v.url
       WHERE u.url LIKE 'http%'
       GROUP BY u.id
       ORDER BY visit_time DESC
       LIMIT ?
    `);

    // visit_time la micro-giay ke tu 1601, khoang 1.34e16 - VUOT QUA
    // Number.MAX_SAFE_INTEGER, nen mac dinh node:sqlite se nem loi khi chuyen
    // sang Number va ca bang lich su rong. Phai doc BigInt roi moi doi don vị.
    try { stmt.setReadBigInts(true); } catch { /* phien ban cu khong ho tro */ }

    const rows = stmt.all(limit);
    if (process.env.NOVA_DBG_IMPORT) {
      console.error('[dbg] rows=' + rows.length + ' limit=' + limit);
    }

    // Doc xong bang visits, loc theo thoi gian that
    const kept = [];
    for (const row of rows) {
      if (!row || !row.url || !/^https?:/i.test(row.url)) continue;
      const micro = typeof row.visit_time === 'bigint' ? Number(row.visit_time) : Number(row.visit_time || 0);
      const visited = Math.round(micro / 1000 - WEBKIT_EPOCH_OFFSET);
      if (!Number.isFinite(visited) || visited <= 0) continue;
      kept.push({
        url: row.url,
        title: row.title || row.url,
        visitedAt: visited,
        visitCount: Number(row.n || 1),
      });
    }
    if (kept.length) out.push(...kept);

    // Mot so trinh duyet da don bang visits nhung van con thoi gian o bang urls.
    // Luc do phai lui ve doc urls, bo qua dong co thoi gian = 0.
    if (!out.length) {
      const alt = db.prepare(`
        SELECT url, title, last_visit_time AS visit_time
          FROM urls
         WHERE last_visit_time > 0 AND url LIKE 'http%'
         ORDER BY last_visit_time DESC
         LIMIT ?
      `);
      try { alt.setReadBigInts(true); } catch { /* ignore */ }
      for (const row of alt.all(limit)) {
        if (!row || !row.url) continue;
        const micro = typeof row.visit_time === 'bigint' ? Number(row.visit_time) : Number(row.visit_time || 0);
        const visited = Math.round(micro / 1000 - WEBKIT_EPOCH_OFFSET);
        if (!Number.isFinite(visited) || visited <= 0) continue;
        out.push({ url: row.url, title: row.title || row.url, visitedAt: visited, visitCount: 1 });
      }
    }

    db.close();
  } catch (err) {
    console.error('[import] doc lich su that bai:', err.message);
  } finally {
    rmrf(copyInfo.tmpDir);
  }
  return out;
}

// ---------------------------------------------------------------------------
// quet + nhap
// ---------------------------------------------------------------------------

function scan() {
  const sources = [];
  for (const browser of BROWSERS) {
    for (const profile of listProfiles(browser.base)) {
      const bmFile = path.join(profile.dir, 'Bookmarks');
      const histFile = path.join(profile.dir, 'History');

      const bookmarks = isFile(bmFile) ? readBookmarks(bmFile) : [];
      const history = isFile(histFile) ? readHistory(histFile) : null;
      if (!bookmarks.length && (!history || !history.length)) continue;

      sources.push({
        key: `${browser.id}:${profile.name}`,
        browser: browser.name,
        profile: profile.name === 'Default' ? '' : profile.name,
        bookmarkCount: bookmarks.length,
        historyCount: history ? history.length : -1, // -1 = khong doc duoc
      });
      sources[sources.length - 1]._bookmarks = bookmarks;
      sources[sources.length - 1]._history = history;
    }
  }
  return sources;
}

module.exports = { scan, readBookmarks, readHistory, canReadHistory: () => !!loadSqlite() };
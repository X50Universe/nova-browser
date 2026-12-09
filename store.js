'use strict';

/**
 * Lop luu tru du lieu: snapshot + journal.
 *
 * - Snapshot: toan bo du lieu, gia bang ghi file tam + doi ten (atomic).
 * - Journal: cac thao tac chua ghi vao snapshot, append NDJSON, dung khi app
 *   bi tat dot / mat dien.
 * - Mo lai: doc snapshot roi phat lai journal.
 * - Ghi dinh ky (mac dinh 5s) va compact lai (mac dinh 60s) khi journal lon.
 */

const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  settings: {
    searchEngine: 'bing',
    homepage: '',
    theme: 'system',      // 'system' | 'light' | 'dark'
    adBlock: true,            // chan quang cao
    extensions: true,         // cho nap tien ich da giai nen
    extensionDirs: [],        // thu muc tien ich nguoi dung tro toi
    telemetry: false,          // thong ke su dung - MAC DINH TAT
    telemetryUrl: '',          // noi nhan thong ke - rong = chi ghi cuc bo
    statusBar: false,      // thanh trang thai cuoi man hinh (mac dinh an de lay dien tich)
    tabsPosition: 'bottom',
    swipeBack: true,       // vuot tu mep phai sang trai de lui trang
    pullRefresh: true,    // keo xuong o mep tren de tai lai trang
    keepDownloadingOnClose: true, // dong cua so thi app van chay de tai noi
    autoUpdate: true,          // ban da dong goi tu tai ban moi
    restoreSession: true,
    sleepTabs: true,
    sleepAfterMin: 10,
  },
  bookmarks: [],
  history: [],
  downloads: [],
  session: { tabs: [], activeId: null },
};

const DOWNLOAD_LIMIT = 200;

const HISTORY_LIMIT = 5000;
const JOURNAL_LIMIT = 4 * 1024 * 1024; // 4MB -> compact
const FLUSH_MS = 5000;
const COMPACT_MS = 60000;

const DEFAULTS_SNAPSHOT = 'nova-store.json';
const JOURNAL_FILE = 'nova-journal.log';
const LEGACY_FILE = 'browser-data.json'; // du lieu doi thuong tu phien ban cu

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

/** Ghi file atomic: ghi file tam roi rename -> khong bao gio thay file ho. */
function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

class Store {
  constructor(dir, options = {}) {
    this.dir = dir;
    this.snapshotFile = path.join(dir, DEFAULTS_SNAPSHOT);
    this.journalFile = path.join(dir, JOURNAL_FILE);
    this.flushMs = options.flushMs || FLUSH_MS;
    this.compactMs = options.compactMs || COMPACT_MS;

    // phai khoi tao truoc this.load() - no gan self.replayed / self.droppedOps
    this.pending = [];      // thao tac chua ghi vao journal
    this.sessionDirty = false;
    this.dirty = false;
    this.lastFlush = 0;
    this.lastCompact = 0;
    this.replayed = 0;
    this.droppedOps = 0;

    this.data = this.load();

    this.timer = setInterval(() => this.tick(), this.flushMs);
    this.timer.unref?.();
  }

  // -------------------------------------------------------------------------
  // doc
  // -------------------------------------------------------------------------

  load() {
    let data = this.readSnapshot();
    if (!data) {
      const legacy = this.readLegacy();
      data = legacy || clone(DEFAULTS);
    }
    return this.normalize(data);
  }

  readSnapshot() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.snapshotFile, 'utf8'));
      this.replayed = this.replayJournal(raw);
      return raw;
    } catch {
      return null;
    }
  }

  readLegacy() {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.dir, LEGACY_FILE), 'utf8'));
    } catch {
      return null;
    }
  }

  normalize(raw) {
    const merged = Object.assign(clone(DEFAULTS), raw);
    merged.settings = Object.assign(clone(DEFAULTS.settings), raw.settings || {});
    merged.bookmarks = Array.isArray(raw.bookmarks) ? raw.bookmarks : [];
    merged.history = Array.isArray(raw.history) ? raw.history : [];
    merged.session = Object.assign({ tabs: [], activeId: null }, raw.session || {});
    merged.history.sort((a, b) => (b.visitedAt || 0) - (a.visitedAt || 0));
    merged.history = merged.history.slice(0, HISTORY_LIMIT);
    return merged;
  }

  /** Phat lai cac thao tac trong journal len tren snapshot. */
  replayJournal(snapshot) {
    let ops = 0;
    let lines;
    try {
      lines = fs.readFileSync(this.journalFile, 'utf8').split('\n');
    } catch {
      return 0;
    }
    for (const line of lines) {
      const raw = line.trim();
      if (!raw) continue;
      let entry;
      try {
        entry = JSON.parse(raw);
      } catch {
        this.droppedOps++; // dong cuoi bi cut do crash giua chung -> bo qua
        continue;
      }
      if (!entry || !entry.op) continue;
      try {
        applyOp(snapshot, entry);
        ops++;
      } catch {
        this.droppedOps++;
      }
    }
    return ops;
  }

  // -------------------------------------------------------------------------
  // ghi
  // -------------------------------------------------------------------------

  /** Ghi cac thao tac cho san vao journal (append, rẻ, chiu duoc). */
  flushJournal() {
    if (!this.pending.length) return 0;
    const text = this.pending.map((op) => JSON.stringify(op)).join('\n') + '\n';
    this.pending = [];
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.appendFileSync(this.journalFile, text, 'utf8');
      this.lastFlush = Date.now();
      this.dirty = false;
      return text.length;
    } catch (err) {
      console.error('[store] ghi journal that bai:', err.message);
      return 0;
    }
  }

  /** Ghi snapshot moi + xoa journal. */
  compact() {
    try {
      writeAtomic(this.snapshotFile, JSON.stringify(this.data, null, 2));
      fs.writeFileSync(this.journalFile, '', 'utf8');
      this.pending = [];
      this.dirty = false;
      this.lastCompact = Date.now();
      return true;
    } catch (err) {
      console.error('[store] compact that bai:', err.message);
      return false;
    }
  }

  tick() {
    if (this.pending.length) this.flushJournal();
    if (this.sessionDirty) {
      // phien lam viec khong can ghi vao journal -> ghi thang vao journal khi flush
      this.pending.push({ op: 'session.set', at: Date.now(), data: this.data.session });
      this.sessionDirty = false;
    }
    let size = 0;
    try { size = fs.statSync(this.journalFile).size; } catch { /* chua co */ }
    if (size > JOURNAL_LIMIT || Date.now() - this.lastCompact > this.compactMs) this.compact();
  }

  /** Ghi het: flush journal roi compact. Dung khi thoat app. */
  flush() {
    clearInterval(this.timer);
    if (this.sessionDirty) {
      this.pending.push({ op: 'session.set', at: Date.now(), data: this.data.session });
      this.sessionDirty = false;
    }
    this.flushJournal();
    this.compact();
  }

  /** Ghi ngay mot lan (goi khi thoat hoac khi can dinh ngay). */
  save() {
    this.dirty = true;
  }

  record(op, data) {
    this.pending.push({ op, at: Date.now(), data });
    this.dirty = true;
  }

  stats() {
    let journalSize = 0;
    try { journalSize = fs.statSync(this.journalFile).size; } catch { /* chua co */ }
    return {
      bookmarks: this.data.bookmarks.length,
      history: this.data.history.length,
      pendingOps: this.pending.length,
      journalKB: Math.round(journalSize / 1024),
      replayedOnStart: this.replayed,
      droppedOps: this.droppedOps,
      lastFlush: this.lastFlush,
      lastCompact: this.lastCompact,
    };
  }

  // -------------------------------------------------------------------------
  // settings
  // -------------------------------------------------------------------------

  getSettings() {
    return this.data.settings;
  }

  setSettings(patch) {
    Object.assign(this.data.settings, patch || {});
    this.record('settings.set', { patch });
    return this.data.settings;
  }

  // ---------------------------------------------------------------------------
  // tien ich
  //
  // Chi luu DUONG DAN thu muc da giai nen. Khong sao chep tien ich vao
  // userData - nho vay goi ram cua app khong phinh to len theo so tien ich.
  listExtensionDirs() {
    const d = this.data.settings.extensionDirs;
    return Array.isArray(d) ? d.slice() : [];
  }

  addExtensionDir(dir) {
    const d = this.listExtensionDirs();
    if (d.includes(dir)) return d;
    d.push(dir);
    this.setSettings({ extensionDirs: d });
    return d;
  }

  removeExtensionDir(dir) {
    const d = this.listExtensionDirs().filter((x) => x !== dir);
    this.setSettings({ extensionDirs: d });
    return d;
  }

  // -------------------------------------------------------------------------
  // history
  // -------------------------------------------------------------------------

  addHistory(url, title) {
    if (!/^(https?|file):/i.test(url || '')) return;
    const entry = { url, title: title || url, visitedAt: Date.now() };
    const list = this.data.history.filter((i) => i.url !== url);
    list.unshift(entry);
    this.data.history = list.slice(0, HISTORY_LIMIT);
    this.record('history.add', entry);
  }

  /** Nap nhieu muc mot luc (import tu trinh duyet khac) - 1 thao tac duy nhat. */
  addHistoryBulk(items) {
    const seen = new Set(this.data.history.map((i) => i.url));
    const added = [];
    for (const item of items) {
      if (!/^https?:/i.test(item.url || '') || seen.has(item.url)) continue;
      seen.add(item.url);
      const entry = { url: item.url, title: item.title || item.url, visitedAt: Number(item.visitedAt) || Date.now() };
      this.data.history.push(entry);
      added.push(entry);
    }
    this.data.history.sort((a, b) => b.visitedAt - a.visitedAt);
    this.data.history = this.data.history.slice(0, HISTORY_LIMIT);
    if (added.length) this.record('history.bulk', added);
    return this.data.history.length;
  }

  removeHistory(url) {
    this.data.history = this.data.history.filter((i) => i.url !== url);
    this.record('history.remove', { url });
  }

  clearHistory() {
    this.data.history = [];
    this.record('history.clear', {});
  }

  listHistory(limit = 12) {
    return this.data.history.slice(0, limit);
  }

  searchHistory(query, limit = 8) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return this.data.history.slice(0, limit);
    const now = Date.now();
    const scored = [];
    for (const item of this.data.history) {
      const title = (item.title || '').toLowerCase();
      const url = (item.url || '').toLowerCase();
      let score = 0;
      if (title.startsWith(q) || url.startsWith(q)) score = 100;
      else if (title.includes(q) || url.includes(q)) score = 60;
      else continue;
      score += Math.max(0, 20 - (now - (item.visitedAt || 0)) / 6e6);
      scored.push({ score, item });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((x) => x.item);
  }

  // -------------------------------------------------------------------------
  // bookmarks
  // -------------------------------------------------------------------------

  listBookmarks() {
    return this.data.bookmarks;
  }

  isBookmarked(url) {
    return this.data.bookmarks.some((b) => b.url === url);
  }

  toggleBookmark(url, title) {
    if (!url || !/^(https?|file):/i.test(url)) return false;
    const index = this.data.bookmarks.findIndex((b) => b.url === url);
    let added;
    if (index >= 0) {
      this.data.bookmarks.splice(index, 1);
      this.record('bookmark.remove', { url });
      added = false;
    } else {
      const entry = { url, title: title || url, addedAt: Date.now() };
      this.data.bookmarks.unshift(entry);
      this.record('bookmark.add', entry);
      added = true;
    }
    return added;
  }

  addBookmarksBulk(items) {
    const seen = new Set(this.data.bookmarks.map((b) => b.url));
    const added = [];
    for (const item of items) {
      if (!/^https?:/i.test(item.url || '') || seen.has(item.url)) continue;
      seen.add(item.url);
      const entry = { url: item.url, title: item.title || item.url, addedAt: Date.now() };
      this.data.bookmarks.push(entry);
      added.push(entry);
    }
    if (added.length) this.record('bookmark.bulk', added);
    return added.length;
  }

  // -------------------------------------------------------------------------
  // lich su tai ve
  // -------------------------------------------------------------------------

  /**
   * Luu danh sach tai ve. Cac muc da ket thuc duoc day xuoi len dau,
   * muc dang chay giu nguyen cho den khi xong.
   */
  saveDownloads(list) {
    const xongIds = new Set();
    const xong = [];
    const dangChay = [];
    for (const d of list) {
      if (!d || !d.id) continue;
      if (d.state === 'completed' || d.state === 'cancelled') xongIds.add(d.id);
      if (d.state === 'completed') xong.push(d);
      else dangChay.push(d);
    }
    const conLai = this.data.downloads.filter((d) => !xongIds.has(d.id) && !dangChay.some((c) => c.id === d.id));
    this.data.downloads = xong.concat(dangChay, conLai).slice(0, DOWNLOAD_LIMIT);
    this.record('download.upsert', this.data.downloads);
  }

  removeDownloads(ids) {
    const set = new Set(ids);
    this.data.downloads = this.data.downloads.filter((d) => !set.has(d.id));
    for (const id of ids) this.record('download.remove', { id });
  }

  clearDownloads(all) {
    this.data.downloads = all ? [] : this.data.downloads.filter((d) => d.state !== 'completed' && d.state !== 'cancelled');
    this.record('download.clear', { all: !!all });
  }

  getDownloads() {
    return this.data.downloads || [];
  }

  // -------------------------------------------------------------------------
  // session (chi ghi khi compact, khong vao journal)
  // -------------------------------------------------------------------------

  getSession() {
    return this.data.session;
  }

  setSession(session) {
    this.data.session = session;
    this.sessionDirty = true;
  }
}

// ---------------------------------------------------------------------------
// ap dung thao toc (dung chung cho ghi va phat lai)
// ---------------------------------------------------------------------------

function applyOp(data, entry) {
  const d = entry.data || {};
  switch (entry.op) {
    case 'history.add': {
      if (!d.url) return;
      data.history = data.history.filter((i) => i.url !== d.url);
      data.history.unshift(d);
      data.history.sort((a, b) => (b.visitedAt || 0) - (a.visitedAt || 0));
      data.history = data.history.slice(0, HISTORY_LIMIT);
      break;
    }
    case 'history.bulk': {
      if (!Array.isArray(d)) return;
      const seen = new Set(data.history.map((i) => i.url));
      for (const item of d) {
        if (!item || !item.url || seen.has(item.url)) continue;
        seen.add(item.url);
        data.history.push(item);
      }
      data.history.sort((a, b) => (b.visitedAt || 0) - (a.visitedAt || 0));
      data.history = data.history.slice(0, HISTORY_LIMIT);
      break;
    }
    case 'history.remove':
      data.history = data.history.filter((i) => i.url !== d.url);
      break;
    case 'history.clear':
      data.history = [];
      break;
    case 'bookmark.add':
      if (d.url && !data.bookmarks.some((b) => b.url === d.url)) data.bookmarks.unshift(d);
      break;
    case 'bookmark.bulk':
      if (!Array.isArray(d)) return;
      for (const item of d) {
        if (!item || !item.url) continue;
        if (data.bookmarks.some((b) => b.url === item.url)) continue;
        data.bookmarks.push(item);
      }
      break;
    case 'bookmark.remove':
      data.bookmarks = data.bookmarks.filter((b) => b.url !== d.url);
      break;
    case 'settings.set':
      Object.assign(data.settings, d.patch || {});
      break;
    case 'download.upsert': {
      if (!d || !d.id) break;
      const list = data.downloads || (data.downloads = []);
      const i = list.findIndex((x) => x.id === d.id);
      if (i >= 0) list[i] = d;
      else list.push(d);
      break;
    }
    case 'download.remove':
      data.downloads = (data.downloads || []).filter((x) => x.id !== d.id);
      break;
    case 'download.clear': {
      const list = data.downloads || [];
      // d.all = xoa het; khong co all = chi xoa muc da xong
      data.downloads = d.all ? [] : list.filter((x) => x.state !== 'completed' && x.state !== 'cancelled');
      break;
    }
    case 'session.set':
      data.session = d || { tabs: [], activeId: null };
      break;
    default:
      break;
  }
}

module.exports = { Store, DEFAULTS, applyOp };
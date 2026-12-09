'use strict';

/**
 * Chan chay tu tach file (patcher cho main.js).
 * Thay khoi quan ly tai ve co don bang bo quan ly day du.
 */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'main.js');
let src = fs.readFileSync(FILE, 'utf8');

// ---------------------------------------------------------------------------
// 1. khoi quan ly tai ve
// ---------------------------------------------------------------------------

const START = "/** id -> DownloadItem */\nconst downloads = new Map();";
const END = "// ---------------------------------------------------------------------------\n// window";

const from = src.indexOf(START);
const to = src.indexOf(END);
if (from < 0 || to < 0) {
  console.error('khong tim thay khoi tai ve');
  process.exit(1);
}

const BLOCK = `/**
 * QUAN LY TAI VE
 *
 * Mot ban sao "chi dung IDM": Electron/Chromium tai mot ket noi duy nhat, khong
 * chia duoc file ra nhieu phan. Phien ban nay lam dung cai gi lam duoc:
 *   - giu lich su tai ve (200 muc moi nhat) trong nova-store.json
 *   - do toc do thuc te bang cach mau byte theo thoi gian
 *   - tam dung / tiep tuc / huy / thu lai / xoa
 *   - hang doi: dan danh sach URL, gioi han so tai song song
 */

const DL_ACTIVE_MAX = 5;        // so tai chay dong thoi toi da
const DL_KEEP = 200;            // so muc giu trong lich su
const DL_TICK_MS = 700;         // chu ky do toc do

/** id -> ban ghi (co item neu dang chay) */
const dlRecords = new Map();
/** URL -> id, dung de lien ket yeu cau tao voi muc se sinh ra tu no */
const dlPending = new Map();
let dlSeq = 0;
let dlTimer = null;
/** hang doi: cac URL cho den khi nao co cho trong */
const dlQueue = [];

function dlLimit() {
  const n = db && db.getSettings ? db.getSettings().maxDownloads : 0;
  return Number.isFinite(n) && n > 0 ? Math.min(20, Math.max(1, Math.round(n))) : DL_ACTIVE_MAX;
}

function dlPublic(rec) {
  return {
    id: rec.id,
    url: rec.url,
    filename: rec.filename,
    received: rec.received,
    total: rec.total,
    speed: rec.speed || 0,
    state: rec.state,
    savePath: rec.savePath,
    mime: rec.mime || '',
    addedAt: rec.addedAt,
    doneAt: rec.doneAt || 0,
    error: rec.error || '',
  };
}

function dlList() {
  return [...dlRecords.values()]
    .sort((a, b) => b.addedAt - a.addedAt)
    .map(dlPublic);
}

/** So tai dang chay (khong tinh hang doi). */
function dlActiveCount() {
  let n = 0;
  for (const rec of dlRecords.values()) if (rec.state === 'downloading') n++;
  return n;
}

function dlPersist() {
  if (!db) return;
  try { db.saveDownloads(dlList().slice(0, DL_KEEP)); } catch { /* ignore */ }
}

function dlPush(rec) {
  dlRecords.set(rec.id, rec);
  if (dlRecords.size > DL_KEEP) {
    // bo nhung muc da ket thuc cuoi cung truoc
    for (const [id, r] of dlRecords) {
      if (dlRecords.size <= DL_KEEP) break;
      if (r.state === 'completed' || r.state === 'cancelled') dlRecords.delete(id);
    }
  }
  send('download', dlPublic(rec));
}

function dlSample(item) {
  const rec = dlRecords.get(item.__novaId);
  if (!rec) return;
  const received = item.getReceivedBytes();
  const now = Date.now();
  const dt = (now - rec.lastAt) / 1000;
  if (dt > 0) rec.speed = Math.max(0, Math.round((received - rec.received) / dt));
  rec.received = received;
  rec.total = item.getTotalBytes();
  rec.lastAt = now;
  send('download', dlPublic(rec));
}

function dlStartTimer() {
  if (dlTimer) return;
  dlTimer = setInterval(() => {
    for (const rec of dlRecords.values()) {
      if (rec.state === 'downloading' && rec.item) dlSample(rec.item);
    }
    dlPump();
  }, DL_TICK_MS);
}

/** Bat dau cac muc dang cho khi du so slot. */
function dlPump() {
  while (dlQueue.length && dlActiveCount() < dlLimit()) {
    const next = dlQueue.shift();
    try {
      dlPending.set(next.url, { filename: next.filename });
      session.defaultSession.downloadURL(next.url);
    } catch {
      dlPending.delete(next.url);
    }
  }
}

function watchDownload(item) {
  // will-download cho biet URL; dung no de lien voi yeu cau tao tu phia ta
  const wanted = dlPending.get(item.getURL()) || null;
  dlPending.delete(item.getURL());

  const id = 'dl_' + ++dlSeq;
  item.__novaId = id;

  const rec = {
    id,
    item,
    url: item.getURL(),
    filename: item.getFilename() || (wanted && wanted.filename) || 'download',
    received: 0,
    total: item.getTotalBytes(),
    speed: 0,
    state: item.isPaused() ? 'paused' : 'downloading',
    savePath: item.getSavePath(),
    mime: item.getMimeType(),
    addedAt: Date.now(),
    lastAt: Date.now(),
    doneAt: 0,
    error: '',
  };
  dlPush(rec);
  dlStartTimer();
  send('toast', 'Dang tai xuong: ' + rec.filename);

  item.on('updated', (_e, state) => {
    if (state === 'interrupted') return;
    dlSample(item);
  });

  item.once('done', (_e, state) => {
    const r = dlRecords.get(id);
    if (r) {
      r.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'failed';
      r.doneAt = Date.now();
      r.received = item.getReceivedBytes();
      r.total = item.getTotalBytes();
      r.speed = 0;
      r.error = state === 'completed' ? '' : (item.getLastError() || '');
      r.savePath = item.getSavePath();
      send('download', dlPublic(r));
      send('toast', r.state === 'completed'
        ? 'Da tai xuong xong: ' + r.filename
        : (r.state === 'cancelled' ? 'Da huy tai xuong' : 'Tai xuong that bai: ' + r.filename));
      dlPersist();
    }
    rec.item = null;
    dlPump();
  });
}

/** Bat dau tai mot danh sach URL (dung cho hang doi va danh sach nguoi dung). */
function dlStart(urls) {
  const started = [];
  for (const u of urls) {
    const url = String(u).trim();
    if (!/^https?:/i.test(url)) continue;
    if (dlPending.has(url)) continue;
    started.push(url);
    dlQueue.push({ url });
  }
  dlPump();
  return started;
}

function dlAction(id, action) {
  const rec = dlRecords.get(id);
  if (!rec) return false;
  const item = rec.item;

  switch (action) {
    case 'pause':
      if (item && rec.state === 'downloading') { item.pause(); rec.state = 'paused'; send('download', dlPublic(rec)); }
      return true;
    case 'resume':
      if (item && rec.state !== 'downloading') { item.resume(); rec.state = 'downloading'; send('download', dlPublic(rec)); }
      return true;
    case 'cancel':
      if (item) { item.cancel(); return true; }
      rec.state = 'cancelled';
      rec.doneAt = Date.now();
      send('download', dlPublic(rec));
      dlPersist();
      return true;
    case 'retry': {
      if (rec.state === 'downloading' || rec.state === 'paused') return true;
      const url = rec.url;
      const idx = [...dlRecords.keys()].indexOf(id);
      dlRecords.delete(id);
      dlPush({ ...rec, id, state: 'queued', addedAt: Date.now(), received: 0, speed: 0, item: null });
      dlStart([url]);
      void idx;
      return true;
    }
    case 'open':
      if (rec.savePath) { shell.openPath(rec.savePath); return true; }
      return false;
    case 'show':
      if (rec.savePath) { shell.showItemInFolder(rec.savePath); return true; }
      return false;
    case 'remove':
      if (rec.item) return false;
      dlRecords.delete(id);
      send('download-remove', { id });
      dlPersist();
      return true;
    default:
      return false;
  }
}

function dlClear(which, all) {
  if (all) {
    dlRecords.clear();
    if (db) db.clearDownloads(true);
    send('downloads-cleared', { all: true });
    return true;
  }
  for (const [id, rec] of [...dlRecords]) {
    if (rec.state !== 'completed' && rec.state !== 'cancelled') continue;
    dlRecords.delete(id);
    send('download-remove', { id });
  }
  if (db) db.clearDownloads(false);
  send('downloads-cleared', { all: false });
  return true;
}

/** Tai lai cac muc chua xong tu phien truoc: danh dau la "bi gian doan". */
function dlRestore() {
  if (!db) return;
  for (const d of db.getDownloads()) {
    if (!d || !d.id) continue;
    if (d.state === 'downloading' || d.state === 'queued') {
      dlRecords.set(d.id, { ...d, item: null, speed: 0, state: 'interrupted' });
    } else {
      dlRecords.set(d.id, { ...d, item: null, speed: 0 });
    }
  }
}

`;

src = src.slice(0, from) + BLOCK + src.slice(to);

// ---------------------------------------------------------------------------
// 2. hook vao will-download
// ---------------------------------------------------------------------------

const OLD_HOOK = `session.defaultSession.on('will-download', (_event, item) => {
      watchDownload(item);
    });`;
const NEW_HOOK = `session.defaultSession.on('will-download', (_event, item) => {
      watchDownload(item);
    });

    // Muc chua xong tu phien truoc dang doi trang thai, khong phai con chay
    dlRestore();`;
if (!src.includes(OLD_HOOK)) { console.error('khong tim thay hook will-download'); process.exit(1); }
src = src.replace(OLD_HOOK, NEW_HOOK);

// ---------------------------------------------------------------------------
// 3. khoi tinh lai muc "doi trang phan hoi nhanh" cu phim tat & xoa lich su
// ---------------------------------------------------------------------------

fs.writeFileSync(FILE, src, 'utf8');
console.log('da thay khoi quan ly tai ve trong main.js');
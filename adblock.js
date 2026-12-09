'use strict';

/**
 * CHAN QUANG CAO
 *
 * Dung @cliqz/adblocker-electron - cung bo ca goc bang Brave va uBlock.
 * Khong tu viet engine; cong viec kho la "nap danh sach nao, nap luc nao,
 * gan vao session nao".
 *
 * Ba dieu kien lam dung:
 *   1. Phai gan engine VAO SESSION truoc khi webview nao tai trang. Gan sau
 *      thi trang dau tien luon lot quang cao.
 *   2. Danh sach phai cache o dia may. Tai moi lan lai lai lai lai tai
 *      hang chuc MB - app khoi dong lai la cham.
 *   3. Chi dem SO QUANG CAO BI CHAN. KHONG ghi lai ten mien nao - theo
 *      dung cam ket da khai trong chinh sach bao mat.
 */

const fs = require('node:fs');
const path = require('node:path');

const CACHE_DIR = 'adblock-cache';

/** Danh sach "nhe" mac dinh: it, nhanh, chan duoc cai lop quang cao lon. */
const LIGHT_LISTS = [0, 1, 2, 3, 4];
/** Danh sach day du: cham hon, chan nhieu hon. */
const FULL_LISTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

/**
 * Thu vien doi doi chieu mot interface cache: ham read(name) tra ve noi
 * dung da cache (hoac undefined), ham write(name, noi) de luu.
 * Tu viet de kiem soat duoc thu muc va khong ban phai mo file khi AppX
 * khong cho phep ghi.
 */
function makeCacher(dir) {
  const safe = (n) => String(n).replace(/[^a-zA-Z0-9._-]/g, '_');

  return {
    async read(name) {
      try {
        return await fs.promises.readFile(path.join(dir, safe(name)), 'utf8');
      } catch {
        return undefined;
      }
    },
    async write(name, content) {
      try {
        fs.mkdirSync(dir, { recursive: true });
        await fs.promises.writeFile(path.join(dir, safe(name)), content, 'utf8');
      } catch { /* het cho thi thoi, van chay */ }
    },
  };
}

function createAdblock({ log = () => {}, userData, kiosk = false } = {}) {
  const state = {
    enabled: false,
    ready: false,
    loading: false,
    lists: 'light',
    blocked: 0,
    lastError: '',
  };

  let engine = null;
  let sess = null;

  const cacheDir = () => path.join(userData, CACHE_DIR);

  function clearCache() {
    try { fs.rmSync(cacheDir(), { recursive: true, force: true }); } catch { /* ignore */ }
  }

  /** Kiem tra du lieu co du dung khong - tranh "du an nua" khoi dong app. */
  function listsCount() {
    try { return fs.readdirSync(cacheDir()).filter((f) => f.endsWith('.engine')).length; } catch { return 0; }
  }

  async function apply(session, { lists = 'light' } = {}) {
    state.loading = true;
    state.lists = lists;
    sess = session;

    let ElectronBlocker;
    try {
      ({ ElectronBlocker } = require('@cliqz/adblocker-electron'));
    } catch (err) {
      state.loading = false;
      state.ready = false;
      state.lastError = 'thieu adblocker: ' + err.message;
      return null;
    }

    try {
      fs.mkdirSync(cacheDir(), { recursive: true });
      // Cache tu viet: interface read(name)/write(name, noi)
      const caching = makeCacher(cacheDir());

      engine = lists === 'full'
        ? await ElectronBlocker.fromPrebuiltFull(fetch, caching)
        : await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, caching);

      await engine.enableBlockingInSession(session);

      state.enabled = true;
      state.ready = true;
      state.loading = false;
      state.lastError = '';
      log('adblock: bat xong (' + lists + ')');
      return engine;
    } catch (err) {
      state.loading = false;
      state.ready = false;
      state.enabled = false;
      state.lastError = String((err && err.message) || err);
      log('adblock that bai: ' + state.lastError);
      return null;
    }
  }

  /** Tat: go engine khoi session. Phai bo, khong chi bo co. */
  async function disable() {
    if (engine && sess) {
      try { await engine.disableBlockingInSession(sess); } catch (e) { log('tat loi: ' + e.message); }
    }
    engine = null;
    state.enabled = false;
    state.ready = false;
  }

  /**
   * Dem so request bi chan.
   *
   * CHI LAY SO LUONG. Khong luu ten mien, khong luu duong dan - neu can
   * thong ke thi domain la thong tin dinh danh, cam ket trong chinh sach
   * bao mat la "khong gui gi".
   */
  function onBlockedRequest(info) {
    if (!info || !info.urls) return;
    state.blocked += info.urls.length;
    if (state.blocked > 1e9) state.blocked = 0;
  }

  function snapshot() {
    return { ...state, cached: listsCount(), kiosk };
  }

  function resetCounter() { state.blocked = 0; }

  return {
    state, apply, disable, onBlockedRequest, snapshot, resetCounter,
    clearCache, listsCount,
    get engine() { return engine; },
  };
}

module.exports = { createAdblock, LIGHT_LISTS, FULL_LISTS };
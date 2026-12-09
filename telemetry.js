'use strict';

/**
 * THONG KE SU DUNG (telemetry) - TAT MAC DINH
 *
 * Bay bat theo yeu cau cua chu so huu, nhung mac dinh phai la "TAT", va
 * day la dieu kien khong thuong luat chay duoc:
 *
 *   - store-site/privacy.html da khai voi Microsoft Store rang app KHONG
 *     thu thap gi. Bat telemetry mac dinh thi hoi do dung.
 *   - Che do kiosk / may cua hang tu dong TAT: khong co chuyen cho doanh
 *     nghiep chay thu phan mem goi dien thoai ve.
 *
 * Nhung duoc giu lai de khong thu thap:
 *   - KHONG ten, email, tai khoan
 *   - KHONG duong dan trang, tieu de, tim kiem
 *   - KHONG dia chi IP gui len (may chu nhan se thay bang mot id ngau nhien)
 *   - chi so dem: "mo app 3 lan", "dung che do doc 2 lan"
 *
 * Lich gui: toi da 1 lan/ngay, xoa khi may chu nhan.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FILE = 'telemetry.json';

/**
 * require('electron') khi chay voi Node thuan tra ve CHUOI duong dan chu
 * khong phai module - nen app se undefined. Phai an toan o moi noi dung app.
 */
function electronApp() {
  try {
    const e = require('electron');
    return e && e.app ? e.app : null;
  } catch {
    return null;
  }
}

function version() {
  const a = electronApp();
  try {
    return a && a.getVersion ? a.getVersion() : (require('../package.json').version || '0');
  } catch {
    return '0';
  }
}

function defaultFile() {
  const a = electronApp();
  try {
    return a && a.getPath ? path.join(a.getPath('userData'), FILE) : path.join(os.tmpdir(), FILE);
  } catch {
    return path.join(os.tmpdir(), FILE);
  }
}
const SEND_INTERVAL_MS = 24 * 60 * 60 * 1000;
const KEEP_DAYS = 30;

/** id ngau nhien theo may - KHONG phai tai khoan, KHONG the doi may */
function deviceId(file) {
  try {
    if (fs.existsSync(file)) {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (j.id) return j.id;
    }
  } catch { /* tao moi */ }
  const id = require('node:crypto').randomBytes(16).toString('hex');
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ id, firstSeen: Date.now() }), 'utf8');
  } catch { /* khong ghi duoc thi thoi */ }
  return id;
}

class Telemetry {
  constructor(opts = {}) {
    this.file = opts.file || defaultFile();
    this.url = opts.url || '';          // rong = chi ghi cuc bo, khong gui
    this.enabled = false;
    this.counters = {};
    this.lastSent = 0;
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.counters = j.counters || {};
        this.lastSent = j.lastSent || 0;
        if (j.id) return j.id;
      }
    } catch { /* file hong thi lam lai */ }
    return null;
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify({
        id: this.id, counters: this.counters, lastSent: this.lastSent,
      }), 'utf8');
    } catch { /* ignore */ }
  }

  /** Bat/tat. Luu y: tat thi xoa so dem da gom. */
  setEnabled(on) {
    this.enabled = !!on;
    if (!on) {
      this.counters = {};
      this.lastSent = 0;
    }
    this.save();
  }

  /**
   * Ghi mot su kien. KHONG duoc truyen duong dan hay tieu de - ham nay
   * tu chong cac khoa do, de khong sot nham.
   */
  count(name) {
    if (!this.enabled) return false;
    const k = String(name);
    if (/url|href|title|query|search|host|domain|path/i.test(k)) {
      console.error('[telemetry] tu choi khoa nghi nghi chua thong tin ca nhan: ' + k);
      return false;
    }
    this.counters[k] = (this.counters[k] || 0) + 1;
    this.save();
    return true;
  }

  /**
   * Tang so dem theo so lon, KHONG ghi dia ngay.
   *
   * Dung khi mot su kien lap lai nhieu lan tren mot trang - chan quang cao
   * co the cai tram lan tren mot page. Ghi file moi request se lam cham app
   * tren dia. Vay ham nay chi cong; save() moi ghi (goi khi thoat hoac gui).
   *
   * Van chan khoa nghi nhu count(): khoa co chua url/tieu de/ten mien thi
   * tu choi, du la tang hay cong.
   */
  bump(name, n = 1) {
    if (!this.enabled) return false;
    const k = String(name);
    if (/url|href|title|query|search|host|domain|path/i.test(k)) {
      console.error('[telemetry] tu choi khoa nghi nghi chua thong tin ca nhan: ' + k);
      return false;
    }
    this.counters[k] = (this.counters[k] || 0) + n;
    return true;
  }

  /** So lieu hien tai (xem trong DevTools hoac menu). */
  snapshot() {
    return { enabled: this.enabled, counters: { ...this.counters }, url: this.url || '(chua cau hinh)' };
  }

  /** Kiem tra co nen gui khong. */
  shouldSend() {
    if (!this.enabled || !this.url) return false;
    return Date.now() - this.lastSent > SEND_INTERVAL_MS;
  }

  /**
   * Gui len may chu. Tra ve so lieu da gui hoac null.
   * Dung fetch cua Electron (khong dung net) de tranh keo theo proxy.
   */
  async send() {
    if (!this.shouldSend()) return null;
    const payload = {
      id: this.id,
      app: 'nova-browser',
      version: version(),
      os: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      day: new Date().toISOString().slice(0, 10),
      counters: this.counters,
    };
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      this.lastSent = Date.now();
      this.counters = {};
      this.save();
      return payload;
    } catch (err) {
      // Khong gui duoc thi thu lai lan sau - KHONG lam app loi
      return null;
    }
  }

  /** Xoa moi du lieu (nhan "xoa du lieu" trong menu). */
  forget() {
    this.counters = {};
    this.lastSent = 0;
    try { fs.rmSync(this.file, { force: true }); } catch { /* ignore */ }
  }
}

function createTelemetry(opts) {
  const t = new Telemetry(opts);
  t.id = t.load() || deviceId(t.file);
  t.save();
  return t;
}

module.exports = { Telemetry, createTelemetry, SEND_INTERVAL_MS };
'use strict';

/**
 * Che do kiosk: khoa trinh duyet cho may cua hang / noi bo.
 *
 * Ba cach bat, theo thu tu uu tien giam dan:
 *
 *   1. File cau hinh  kiosk.json canh ban trinh duyet (de nhat, khong can
 *                    go lenh gi). Neu co file nay, cai dat trong file duoc
 *                    dung lam mac dinh.
 *   2. Co lenh dong   --kiosk, --kiosk=https://..., --kiosk-allow-downloads
 *   3. Bien lich chay he thong  --kiosk-autostart on|off
 *
 * Cac co "allow" tren dong lenh LUON thang hon file cau hinh: nguoi quan tri
 * can duoc sua nhanh tay khi may dang chay.
 */

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

function arg(name) {
  const prefix = `--${name}`;
  const hit = process.argv.slice(1).find((a) => a === prefix || a.startsWith(prefix + '='));
  if (!hit) return null;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : '';
}

/**
 * Co co --<name> trong dong lenh khong?
 *
 * PHAI dung ham nay thay vi "!arg(...)": khi co co thi arg tra ve chuoi
 * rong '' va !'' la TRUE - tuc la "co lenh cho phep" lai ra "khoa".
 * Ca 7 co khoa deu bi dao nguoc theo loi nay.
 */
function has(name) {
  const prefix = `--${name}`;
  return process.argv.slice(1).some((a) => a === prefix || a.startsWith(prefix + '='));
}

/**
 * app cua Electron, hoac null khi chay ngoai Electron (lenh CLI).
 * Khi require('electron') chay voi Node thuan, no tra ve CHUOI duong dan
 * chu khong phai module - nen khong duoc go app.getPath truc tiep.
 */
function electronApp() {
  try {
    const e = require('electron');
    return e && e.app ? e.app : null;
  } catch {
    return null;
  }
}

/** Thu muc chua file kiosk.json: canh ban trinh duyet, roi den thu muc du lieu. */
function configPaths() {
  const out = [];
  const a = electronApp();
  const exe = a && a.getPath ? a.getPath('exe') : process.execPath;
  if (exe) out.push(path.join(path.dirname(exe), 'kiosk.json'));
  try {
    if (a) out.push(path.join(a.getPath('userData'), 'kiosk.json'));
  } catch { /* ignore */ }
  return out;
}

function readConfig() {
  for (const p of configPaths()) {
    try {
      if (!fs.existsSync(p)) continue;
      const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
      return { cfg: raw, file: p };
    } catch (err) {
      console.error('[kiosk] doc ' + p + ' that bai: ' + err.message);
    }
  }
  return { cfg: {}, file: null };
}

function listHosts(list) {
  return (list || [])
    .map((s) => String(s).trim().toLowerCase())
    .filter(Boolean);
}

/** Cau hinh kiosk cho app: doc, chi doc, khoa UI. */
function applyKioskMode() {
  // KIOSK_CFG: duong dan file config da duoc nhung vao build (build-kiosk.js).
  // Neu co thi doc luon, KHONG can doi so --kiosk=file.json.
  const envCfg = process.env.KIOSK_CFG;
  let cfg = {};
  let file = '';
  if (envCfg && fs.existsSync(envCfg)) {
    try {
      cfg = JSON.parse(fs.readFileSync(envCfg, 'utf8'));
      file = envCfg;
    } catch { /* bo qua, doc theo cach cu */ }
  }

  const enabled = has('kiosk') || has('kiosk-autostart') || !!envCfg;
  if (!enabled) return null;

  if (!file) {
    const r = readConfig();
    cfg = r.cfg;
    file = r.file;
  }

  const homepages = (() => {
    const fromArg = String(arg('kiosk') || '').split(/[,;|]/).map((s) => s.trim()).filter(Boolean);
    if (fromArg.length) return fromArg;
    if (Array.isArray(cfg.homepages)) return cfg.homepages.map((s) => String(s).trim()).filter(Boolean);
    return [];
  })();

  const out = {
    enabled: true,
    configFile: file,
    homepages,
    // Danh sach mien de duyet. Rong = cho phep moi trang.
    allowed: listHosts(cfg.allowed),
    // dia chi may chu thong ke (xem tools/elk/README.md)
    telemetryUrl: typeof cfg.telemetryUrl === 'string' ? cfg.telemetryUrl : '',
    // Sau bao phut khong ai cham vao, dua ve trang chu
    idleResetMinutes: Number(cfg.idleResetMinutes) > 0 ? Number(cfg.idleResetMinutes) : 0,
    blockNewTab: !has('kiosk-allow-tabs') && cfg.allowNewTab !== true,
    blockOmnibox: !has('kiosk-allow-omnibox') && cfg.allowOmnibox !== true,
    blockBookmarks: !has('kiosk-allow-bookmarks') && cfg.allowBookmarks !== true,
    blockHistory: !has('kiosk-allow-history') && cfg.allowHistory !== true,
    blockDownloads: !has('kiosk-allow-downloads') && cfg.allowDownloads !== true,
    blockReader: !has('kiosk-allow-reader') && cfg.allowReader !== true,
    blockMenu: !has('kiosk-allow-menu') && cfg.allowMenu !== true,
    // May quay: cho phep cai tien ich thi het tin cay, nen mac dinh chan.
    blockExtensions: !has('kiosk-allow-extensions') && cfg.allowExtensions !== true,
  };

  const a = electronApp();
  if (a) a.setPath('userData', a.getPath('userData') + '-kiosk');
  if (out.homepages.length) {
    app.commandLine.appendSwitch('kiosk-home', out.homepages[0]);
  }
  return out;
}

/** Trang co nam trong danh sach cho phep khong? */
function isAllowed(cfg, url) {
  if (!cfg || !cfg.allowed || !cfg.allowed.length) return true;
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!/^https?:/i.test(url)) return true; // trang noi bo cua Nova
  // cho phep ca ten domain cha: corp.com cho phep a.corp.com
  return cfg.allowed.some((d) => host === d || host.endsWith('.' + d));
}

/** Tu dong chay khi Windows khoi dong (khoa HKCU, khong can quyen admin). */
function setAutoStart(on) {
  const a = electronApp();
  const exe = a && a.getPath ? a.getPath('exe') : process.execPath;
  if (!exe) return false;
  const { spawnSync } = require('node:child_process');
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  const value = '"' + exe + '" --kiosk';
  const ps = on
    ? `New-ItemProperty -Path '${key}' -Name 'NovaBrowser' -Value '${value}' -PropertyType String -Force | Out-Null`
    : `Remove-ItemProperty -Path '${key}' -Name 'NovaBrowser' -ErrorAction SilentlyContinue`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' });
  return r.status === 0;
}

function isAutoStart() {
  const { spawnSync } = require('node:child_process');
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `(Get-ItemProperty -Path '${key}' -Name 'NovaBrowser' -ErrorAction SilentlyContinue).NovaBrowser`],
  { encoding: 'utf8' });
  return !!(r.stdout || '').trim();
}

module.exports = {
  applyKioskMode, isAllowed, setAutoStart, isAutoStart,
  kioskEnabled: has('kiosk'), homepages: listHosts(arg('kiosk') ? arg('kiosk').split(/[,;|]/) : []),
};

if (require.main === module) {
  const autostart = arg('kiosk-autostart');

  if (autostart !== null) {
    const on = /^(on|1|true|yes)$/i.test(autostart);
    const ok = setAutoStart(on);
    console.log((on ? 'BAT' : 'TAT') + ' tu dong chay khi Windows khoi dong: ' + (ok ? 'OK' : 'that bai'));
    process.exit(ok ? 0 : 1);
  }

  const { cfg, file } = readConfig();
  const active = applyKioskMode();

  console.log('Che do kiosk: ' + (active ? 'BAT' : 'TAT (chua bat lenh gi)'));
  console.log('File cau hinh: ' + (file || 'khong co'));
  if (cfg.allowed && cfg.allowed.length) {
    console.log('\nChI duoc phep cac mien sau (trang khac bi dua ve trang chu):');
    for (const d of cfg.allowed) console.log('  - ' + d);
  } else if (cfg.allowed) {
    console.log('\nDanh sach mien: rong -> cho phep moi trang');
  }
  console.log('\nTrang khoi dong:');
  for (const h of (active ? active.homepages : [])) console.log('  - ' + h);
  if (active && active.idleResetMinutes) {
    console.log('\nTu ve trang chu sau ' + active.idleResetMinutes + ' phut khong ai dung');
  }
  console.log('\nCac co khoa (mac dinh deu khoa):');
  console.log('  --kiosk-allow-tabs       cho phep mo tab moi');
  console.log('  --kiosk-allow-omnibox    cho phep go dia chi');
  console.log('  --kiosk-allow-bookmarks  cho phep danh dau');
  console.log('  --kiosk-allow-history    cho phep xem lich su');
  console.log('  --kiosk-allow-downloads  cho phep tai xuong');
  console.log('  --kiosk-allow-reader     cho phep che do doc');
  console.log('  --kiosk-allow-menu       cho phep menu he thong');
  console.log('\nTu dong chay voi Windows:');
  console.log('  --kiosk-autostart on     bat   (ghi khoa HKCU, khong can quyen admin)');
  console.log('  --kiosk-autostart off    tat');
  console.log('  Trang thai hien tai: ' + (isAutoStart() ? 'DANG BAT' : 'dang tat'));
}
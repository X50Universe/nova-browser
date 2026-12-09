'use strict';

/**
 * Ghep phan CAP NHAT TU DONG (OTA) vao main.js.
 * Lam bang script de khong phai dua file chinh qua lai.
 */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'main.js');
let src = fs.readFileSync(FILE, 'utf8');

if (src.includes('function startAutoUpdater(')) {
  console.log('phan OTA da co roi');
  process.exit(0);
}

// --- 1. khoi cap nhat tu dong, dat ngay truoc quan ly tai ve ---------------

const ANCHOR = '/**\n * QUAN LY TAI VE';
const BLOCK = `/**
 * CAP NHAT TU DONG (OTA)
 *
 * Cai 50 may quay thi khong the moi may mot. App tu hoi tai ban moi,
 * tu cap nhat khi thoat.
 *
 * CHI CHAY O BAN DA DONG GOI. Chay \`npm start\` thi khong co file
 * app-update.yml nen autoUpdater nem loi ngay - nen phai kiem app.isPackaged.
 */

const UPDATE_STATE = { status: 'idle', version: '', percent: 0, error: '' };

function setUpdateState(patch) {
  Object.assign(UPDATE_STATE, patch);
  send('update-status', { ...UPDATE_STATE });
}

function autoUpdateAllowed() {
  try {
    return !app.isPackaged || db.getSettings().autoUpdate !== false;
  } catch {
    return false;
  }
}

async function startAutoUpdater() {
  if (!app.isPackaged) {
    setUpdateState({ status: 'dev', error: 'ban chay \\'npm start\\' - ban nay khong tu cap nhat' });
    return;
  }
  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (err) {
    setUpdateState({ status: 'error', error: 'thieu electron-updater: ' + err.message });
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => setUpdateState({ status: 'checking', error: '' }));
  autoUpdater.on('update-available', (i) => setUpdateState({ status: 'downloading', version: i.version }));
  autoUpdater.on('update-not-available', (i) => setUpdateState({ status: 'current', version: i && i.version }));
  autoUpdater.on('download-progress', (p) =>
    setUpdateState({ status: 'downloading', percent: Math.round(p.percent), version: p.version }));
  autoUpdater.on('update-downloaded', (i) => {
    setUpdateState({ status: 'ready', version: i.version });
    send('toast', 'Da tai ban cap nhat ' + i.version + ' - thoat app de cai');
  });
  autoUpdater.on('error', (err) => {
    const msg = String((err && err.message) || err);
    setUpdateState({ status: 'error', error: msg });
    debugLog('autoUpdater loi:', msg);
  });

  if (autoUpdateAllowed()) {
    try { await autoUpdater.checkForUpdates(); } catch { /* loi da qua event */ }
  }
}

function installUpdateNow() {
  if (!app.isPackaged) {
    send('toast', 'Ban dang chay \`npm start\`, khong the tu cai');
    return false;
  }
  try {
    const { autoUpdater } = require('electron-updater');
    setUpdateState({ status: 'installing' });
    autoUpdater.quitAndInstall();
    return true;
  } catch (err) {
    setUpdateState({ status: 'error', error: err.message });
    return false;
  }
}

` + ANCHOR;

if (!src.includes(ANCHOR)) {
  console.error('khong tim thay neo "QUAN LY TAI VE"');
  process.exit(1);
}
src = src.replace(ANCHOR, BLOCK);

// --- 2. IPC -----------------------------------------------------------------

const IPC_ANCHOR = "  ipcMain.handle('download:action',";
const IPC_BLOCK = `  // ---- cap nhat tu dong ----
  ipcMain.handle('update:check', async () => {
    await startAutoUpdater();
    return { ...UPDATE_STATE };
  });
  ipcMain.handle('update:install', () => installUpdateNow());
  ipcMain.handle('update:state', () => ({ ...UPDATE_STATE }));

`;
if (!src.includes(IPC_ANCHOR)) {
  console.error('khong tim thay neo IPC');
  process.exit(1);
}
src = src.replace(IPC_ANCHOR, IPC_BLOCK + IPC_ANCHOR);

// --- 3. bat chay luc mo app -----------------------------------------------

const BOOT_ANCHOR = 'if (KIOSK) debugLog(';
const BOOT = `startAutoUpdater();
  if (KIOSK) debugLog(`;
if (!src.includes(BOOT_ANCHOR)) {
  console.error('khong tim thay neo khoi dong');
  process.exit(1);
}
src = src.replace(BOOT_ANCHOR, BOOT);

fs.writeFileSync(FILE, src, 'utf8');
console.log('da them phan cap nhat tu dong vao main.js');
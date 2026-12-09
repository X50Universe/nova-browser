'use strict';

/**
 * Lam chan quang cao "thay duoc": hien so da chan trong menu, cho chon bo
 * danh sach, va cho dem lai.
 * Khong co cai nay thi nguoi dung khong biet con dang hoat dong hay khong.
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
let fail = 0;

function patch(rel, pairs) {
  const file = path.join(root, rel);
  let src = fs.readFileSync(file, 'utf8');
  for (const [a, b] of pairs) {
    if (src.includes(b)) continue;
    if (!src.includes(a)) { console.error(rel + ': thieu\n   ' + a.split('\n')[0]); fail++; continue; }
    src = src.replace(a, b);
  }
  fs.writeFileSync(file, src, 'utf8');
}

// 1. preload them ham doi bo danh sach + gan nhanh
patch('preload.js', [[
  `  adblockClearCache: () => ipcRenderer.invoke('adblock:clearcache'),`,
  `  adblockClearCache: () => ipcRenderer.invoke('adblock:clearcache'),\n  adblockLists: (which) => ipcRenderer.invoke('adblock:lists', which),\n  onAdblockState: (cb) => ipcRenderer.on('adblock-state', (_e, s) => cb(s)),`,
]]);

// 2. IPC doi bo danh sach + gui thay doi cho renderer
patch('main.js', [[
  `  ipcMain.handle('adblock:reset', () => { ADB.resetCounter(); return ADB.snapshot(); });`,
  `  ipcMain.handle('adblock:reset', () => { ADB.resetCounter(); broadcast(); return ADB.snapshot(); });
  ipcMain.handle('adblock:lists', async (_e, which) => {
    const next = which === 'full' ? 'full' : 'light';
    db.setSettings({ adBlockLists: next });
    await ADB.apply(session.defaultSession, { lists: next });
    send('adblock-state', ADB.snapshot());
    return ADB.snapshot();
  });`,
]]);

// 3. renderer: theo doi trang thai
patch('renderer/app.js', [[
  `bridge.onUpdateStatus(`,
  `bridge.onAdblockState((s) => {
  adblockState = s;
  renderAdblockMenu();
});

bridge.onUpdateStatus(`,
]]);
patch('renderer/app.js', [[
  `  adblock: async () => {
    closeMenu();
    const s = await bridge.adblockToggle();
    if (s.enabled) {
      toast(s.ready
        ? \`Da bat chan quang cao\${s.blocked ? ' (' + s.blocked + ' da chan)' : ''}\`
        : 'Khong bat duoc: ' + s.lastError);
    } else {
      toast('Da tat chan quang cao');
    }
  },`,
  `  adblock: async () => {
    closeMenu();
    const s = await bridge.adblockToggle();
    adblockState = s;
    renderAdblockMenu();
    if (s.enabled) {
      toast(s.ready
        ? \`Da bat chan quang cao\${s.blocked ? ' (' + s.blocked + ' da chan)' : ''}\`
        : 'Khong bat duoc: ' + s.lastError);
    } else {
      toast('Da tat chan quang cao');
    }
  },
  adblockFull: async () => {
    closeMenu();
    const s = await bridge.adblockLists(state.settings.adBlockLists === 'full' ? 'light' : 'full');
    adblockState = s;
    renderAdblockMenu();
    toast(s.lists === 'full' ? 'Dung bo danh sach day du' : 'Dung bo danh sach nhe');
  },
  adblockReset: async () => {
    closeMenu();
    const s = await bridge.adblockReset();
    adblockState = s;
    renderAdblockMenu();
    toast('Da dat lai bo dem');
  },`,
]]);

if (fail) { console.error('LOI: ' + fail + ' cho'); process.exit(1); }
console.log('OK - da them hien thi chan quang cao');
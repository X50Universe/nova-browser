'use strict';

/** Noi telemetry vao app: khoi tao, dem su kien, cong tac menu, tu tat o kiosk. */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
let fail = 0;

function patch(rel, pairs) {
  const file = path.join(root, rel);
  let src = fs.readFileSync(file, 'utf8');
  for (const [a, b] of pairs) {
    if (src.includes(b)) continue;
    if (!src.includes(a)) {
      console.error(rel + ': thieu khoi\n   ' + a.split('\n')[0]);
      fail++;
      continue;
    }
    src = src.replace(a, b);
  }
  fs.writeFileSync(file, src, 'utf8');
}

// --- store: mac dinh TAT -------------------------------------------------
patch('store.js', [[
  `    statusBar: false,`,
  `    telemetry: false,          // thong ke su dung - MAC DINH TAT\n    statusBar: false,`,
]]);

// --- main: khoi tao + dem su kien ---------------------------------------
patch('main.js', [
  [`const optimize = require('./optimize');`,
   `const optimize = require('./optimize');\nconst { createTelemetry } = require('./telemetry');`],

  [`let sleepTimer = null;`,
   `let sleepTimer = null;\n\n/** Thong ke su dung. Mac dinh TAT - xem telemetry.js. */\nconst TLM = createTelemetry({\n  // rong = chi dem cuc bo, khong gui di dau. Dien may chu vao day.\n  url: '',\n});\n\n// Kiosk / may cua hang: tu tat. Doanh nghiep khong mua thu phan mem goi dien thoai.\nif (KIOSK) TLM.setEnabled(false);\n\nTLM.setEnabled(!KIOSK && db && db.getSettings().telemetry === true);\nTLM.count('app.start');\nsetInterval(() => { TLM.send(); }, 60 * 60 * 1000);`],
]);

// --- preload: API --------------------------------------------------------
patch('preload.js', [[
  `  activity: () => ipcRenderer.send('activity'),`,
  `  activity: () => ipcRenderer.send('activity'),\n  telemetrySet: (on) => ipcRenderer.invoke('telemetry:set', !!on),\n  telemetryState: () => ipcRenderer.invoke('telemetry:state'),\n  telemetryForget: () => ipcRenderer.invoke('telemetry:forget'),`,
]]);

// --- main: IPC -----------------------------------------------------------
patch('main.js', [[
  `  // ---- cap nhat tu dong ----`,
  `  // ---- thong ke su dung ----
  ipcMain.handle('telemetry:set', (_e, on) => {
    TLM.setEnabled(!!on);
    if (db) db.setSettings({ telemetry: !!on });
    broadcast();
    return TLM.snapshot();
  });
  ipcMain.handle('telemetry:state', () => TLM.snapshot());
  ipcMain.handle('telemetry:forget', () => { TLM.forget(); return TLM.snapshot(); });

  // ---- cap nhat tu dong ----`,
]]);

// --- menu ----------------------------------------------------------------
patch('renderer/index.html', [[
  `<button class="mi" data-act="statusbar">`,
  `<button class="mi" data-act="telemetry"><svg viewBox="0 0 24 24"><path d="M3 3v18h18V3H3zm8 14H5v-4h6v4zm0-6H5V7h6v4zm8 6h-6v-2h6v2zm0-4h-6v-4h6v4zm0-6h-6V5h6v2z"/></svg>Gửi thống kê sử dụng</button>\n    <button class="mi" data-act="statusbar">`,
]]);

patch('renderer/app.js', [[
  `  statusbar: () => {`,
  `  telemetry: async () => {\n    closeMenu();\n    const next = state.settings.telemetry !== true;\n    await bridge.telemetrySet(next);\n    toast(next\n      ? 'Đã bật thống kê (không gửi tên, đường dẫn hay tìm kiếm)'\n      : 'Đã tắt thống kê');\n  },\n  statusbar: () => {`,
]]);

if (fail) { console.error('LOI: ' + fail + ' cho'); process.exit(1); }
console.log('OK - da noi telemetry vao app');
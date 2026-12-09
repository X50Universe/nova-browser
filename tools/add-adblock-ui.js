'use strict';

/** Noi adblock.js vao main.js + menu + IPC. */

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

// 1. tai require
patch('main.js', [[
  `const { createTelemetry } = require('./telemetry');`,
  `const { createTelemetry } = require('./telemetry');\nconst { createAdblock } = require('./adblock');`,
]]);

// 2. khoi tao - phai TAO TRUOC khi gan session, nhung BAT sau khi app ready
patch('main.js', [[
  `TLM.count('app.start');`,
  `TLM.count('app.start');

/** Chan quang cao. Mac dinh BAT o khu vuc ca nhan. */
const ADB = createAdblock({
  log: debugLog,
  userData: () => app.getPath('userData'),
  kiosk: !!KIOSK,
});`,
]]);

// 3. bien settings
patch('store.js', [[
  `    telemetry: false,`,
  `    adBlock: true,            // chan quang cao
    telemetry: false,`,
]]);

// 4. gan engine vao session ngay khi app ready - TRUOC khi bat cua so
patch('main.js', [[
  `    optimize.tuneSession(session.defaultSession);`,
  `    optimize.tuneSession(session.defaultSession);

    // Chan quang cao phai san sang TRUOC webview dau tien tai trang,
    // neu khong trang do luon lot quang cao.
    const wantAdb = db.getSettings().adBlock !== false;
    if (wantAdb) {
      ADB.apply(session.defaultSession, {
        lists: db.getSettings().adBlockLists === 'full' ? 'full' : 'light',
      }).then(() => {
        broadcast();
        send('toast', ADB.state.ready
          ? 'Da bat chan quang cao'
          : 'Khong bat duoc chan quang cao: ' + ADB.state.lastError);
      });
    }`,
]]);

// 5. dem so bi chan
patch('main.js', [[
  `    optimize.tuneSession(session.defaultSession);
`,
  `    optimize.tuneSession(session.defaultSession);

    session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
      ADB.onBlockedRequest(details);
      cb({ cancel: false });
    });
`,
]]);

// 6. IPC
patch('main.js', [[
  `  // ---- thong ke su dung ----`,
  `  // ---- chan quang cao ----
  ipcMain.handle('adblock:state', () => ADB.snapshot());
  ipcMain.handle('adblock:toggle', async (_e, on) => {
    const next = on !== undefined ? !!on : !ADB.state.enabled;
    if (next) {
      await ADB.apply(session.defaultSession, {
        lists: db.getSettings().adBlockLists === 'full' ? 'full' : 'light',
      });
    } else {
      await ADB.disable();
    }
    db.setSettings({ adBlock: next });
    broadcast();
    return ADB.snapshot();
  });
  ipcMain.handle('adblock:reset', () => { ADB.resetCounter(); return ADB.snapshot(); });
  ipcMain.handle('adblock:clearcache', () => { ADB.clearCache(); return ADB.snapshot(); });

  // ---- thong ke su dung ----`,
]]);

// 7. preload
patch('preload.js', [[
  `  telemetrySet: (on) => ipcRenderer.invoke('telemetry:set', !!on),`,
  `  adblockState: () => ipcRenderer.invoke('adblock:state'),\n  adblockToggle: (on) => ipcRenderer.invoke('adblock:toggle', on),\n  adblockReset: () => ipcRenderer.invoke('adblock:reset'),\n  adblockClearCache: () => ipcRenderer.invoke('adblock:clearcache'),\n  telemetrySet: (on) => ipcRenderer.invoke('telemetry:set', !!on),`,
]]);

// 8. menu
patch('renderer/index.html', [[
  `<button class="mi" data-act="telemetry">`,
  `<button class="mi" data-act="adblock"><svg viewBox="0 0 24 24"><path d="M12 1 3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/></svg>Chặn quảng cáo</button>\n    <button class="mi" data-act="telemetry">`,
]]);

patch('renderer/app.js', [[
  `  telemetry: async () => {`,
  `  adblock: async () => {\n    closeMenu();\n    const s = await bridge.adblockToggle();\n    if (s.enabled) {\n      toast(s.ready\n        ? \`Da bat chan quang cao\${s.blocked ? ' (' + s.blocked + ' da chan)' : ''}\`\n        : 'Khong bat duoc: ' + s.lastError);\n    } else {\n      toast('Da tat chan quang cao');\n    }\n  },\n  telemetry: async () => {`,
]]);

if (fail) { console.error('LOI: ' + fail + ' cho'); process.exit(1); }
console.log('OK - da noi chan quang cao');
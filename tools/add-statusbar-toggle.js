'use strict';

/**
 * Them cong tac bat/tat thanh trang thai.
 * Mac dinh AN - no an mot dai ngang nhu lai, trong khi dia chi va ten trang
 * da co san o thanh cong cu.
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
let done = 0;
let fail = 0;

function patch(rel, pairs) {
  const file = path.join(root, rel);
  let src = fs.readFileSync(file, 'utf8');
  for (const [a, b] of pairs) {
    if (src.includes(b)) { done++; continue; } // da co roi
    if (!src.includes(a)) {
      console.error(rel + ': khong tim thay khoi can sua\n   ' + a.split('\n')[0]);
      fail++;
      continue;
    }
    src = src.replace(a, b);
    done++;
  }
  fs.writeFileSync(file, src, 'utf8');
}

// 1. mac dinh trong store
patch('store.js', [[
  `    tabsPosition: 'bottom',`,
  `    statusBar: false,      // thanh trang thai cuoi man hinh (mac dinh an de lay dien tich)\n    tabsPosition: 'bottom',`,
]]);

// 2. an bang CSS
patch('renderer/styles.css', [[
  `/* ---------------- keo xuống để tải lại ---------------- */`,
  `/* ---------------- an thanh trang thai ---------------- */\n\nbody.no-status #statusbar { display: none; }\n\n/* ---------------- keo xuống để tải lại ---------------- */`,
]]);

// 3. dong bo class theo cai dat
patch('renderer/app.js', [[
  `document.body.classList.toggle('no-pull', state.settings.pullRefresh === false);`,
  `document.body.classList.toggle('no-pull', state.settings.pullRefresh === false);\n  document.body.classList.toggle('no-status', state.settings.statusBar === false);`,
]]);

// 4. muc menu
patch('renderer/index.html', [[
  `<button class="mi" data-act="update">`,
  `<button class="mi" data-act="statusbar"><svg viewBox="0 0 24 24"><path d="M20 15H4v2h16v-2zm0-4H4v2h16v-2zM4 9h16V7H4v2zm0-4v2h16V5H4z"/></svg>Hiện thanh trạng thái</button>\n    <button class="mi" data-act="update">`,
]]);

// 5. hanh dong menu
patch('renderer/app.js', [[
  `  bgdl: () => {`,
  `  statusbar: () => {\n    closeMenu();\n    const next = state.settings.statusBar === false;\n    bridge.setSettings({ statusBar: next });\n    toast(next ? 'Đã hiện thanh trạng thái' : 'Đã ẩn thanh trạng thái');\n  },\n  bgdl: () => {`,
]]);

console.log((fail ? 'LOI ' + fail + ' cho' : 'OK') + ' - da sua ' + done + ' cho');
process.exit(fail ? 1 : 0);
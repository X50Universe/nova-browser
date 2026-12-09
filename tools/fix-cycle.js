'use strict';

/** Tach hanh vi quay vong (Ctrl+Tab) va dung lai (vuot tay). */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'main.js');
let src = fs.readFileSync(FILE, 'utf8');

const OLD_FN = `function cycleTab(dir) {
  const keys = [...tabs.keys()];
  if (keys.length < 2) return;
  const index = keys.indexOf(activeId);
  setActive(keys[(index + dir + keys.length) % keys.length]);
}`;

const NEW_FN = `/**
 * Chuyen tab ke tiep / truoc.
 * wrap = true  -> Ctrl+Tab, quay vong (giong Chrome)
 * wrap = false -> vuot tay, dung o dau/cuoi (giong trinh duyet dien thoai)
 */
function cycleTab(dir, wrap = true) {
  const keys = [...tabs.keys()];
  if (keys.length < 2) return;
  const index = keys.indexOf(activeId);
  if (index < 0) return;
  const next = index + dir;
  if (!wrap && (next < 0 || next >= keys.length)) return;
  setActive(keys[(next + keys.length) % keys.length]);
}`;

if (src.includes(NEW_FN)) { console.log('da co roi'); process.exit(0); }
if (!src.includes(OLD_FN)) { console.error('khong tim thay cycleTab'); process.exit(1); }
src = src.replace(OLD_FN, NEW_FN);

// vuot tay khong quay vong
const OLD_CMD = `    if (cmd === 'tab:next') cycleTab(1);
    else if (cmd === 'tab:prev') cycleTab(-1);`;
const NEW_CMD = `    if (cmd === 'tab:next') cycleTab(1, false);
    else if (cmd === 'tab:prev') cycleTab(-1, false);`;
if (!src.includes(OLD_CMD)) { console.error('khong tim thay xu ly lenh'); process.exit(1); }
src = src.replace(OLD_CMD, NEW_CMD);

fs.writeFileSync(FILE, src, 'utf8');
console.log('da tach vuot tay (khong quay vong) khoi Ctrl+Tab (quay vong)');
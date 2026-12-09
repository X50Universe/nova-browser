'use strict';

/** Ham ve lai hai muc menu chan quang cao de nguoi dung thay doi thay. */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'renderer', 'app.js');
let src = fs.readFileSync(FILE, 'utf8');

// 1. bien trang thai
const A1 = `const DL_ICON = {`;
if (!src.includes('let adblockState')) {
  if (!src.includes(A1)) { console.error('thieu neo DL_ICON'); process.exit(1); }
  src = src.replace(A1, `/** Trang thai chan quang cao, cap nhat tu main. */\nlet adblockState = { enabled: false, ready: false, blocked: 0, lists: 'light' };\n\nconst DL_ICON = {`);
}

// 2. ham ve lai
const A2 = `function dayLabel(ts) {`;
if (!src.includes('function renderAdblockMenu()')) {
  if (!src.includes(A2)) { console.error('thieu neo dayLabel'); process.exit(1); }
  src = src.replace(A2, `/**
 * Ve lai hai muc menu chan quang cao.
 * Muc nao dang chay phai hien ro con bao nhieu cai da chan - neu khong,
 * nguoi dung khong biet no dang hoat dong hay khong.
 */
function renderAdblockMenu() {
  const toggle = document.querySelector('.mi[data-act="adblock"]');
  if (toggle) {
    const n = adblockState.blocked || 0;
    const phan = adblockState.enabled
      ? (adblockState.ready
        ? 'Chặn quảng cáo — đã chặn ' + n
        : 'Chặn quảng cáo — đang lỗi')
      : 'Chặn quảng cáo (tắt)';
    toggle.lastChild.textContent = ' ' + phan;
  }
  const full = document.querySelector('.mi[data-act="adblockFull"]');
  if (full) {
    full.lastChild.textContent = adblockState.lists === 'full'
      ? ' Danh sách chặn: đầy đủ'
      : ' Danh sách chặn: nhẹ';
  }
  const rst = document.querySelector('.mi[data-act="adblockReset"]');
  if (rst) rst.lastChild.textContent = ' Đặt lại bộ đếm đã chặn';
}

function dayLabel(ts) {`);
}

fs.writeFileSync(FILE, src, 'utf8');
console.log('OK - da them ham ve lai menu chan quang cao');
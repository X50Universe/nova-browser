'use strict';

/** Them hai muc menu cho danh sach chan va dat lai bo dem. */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'renderer', 'index.html');
let src = fs.readFileSync(FILE, 'utf8');

const ANCHOR = `<button class="mi" data-act="telemetry">`;

const NEW = `<button class="mi" data-act="adblockFull"><svg viewBox="0 0 24 24"><path d="M3 5h18v2H3V5zm0 6h18v2H3v-2zm0 6h18v2H3v-2z"/></svg>Danh sách chặn: nhẹ</button>
    <button class="mi" data-act="adblockReset"><svg viewBox="0 0 24 24"><path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/></svg>Đặt lại bộ đếm đã chặn</button>
    <button class="mi" data-act="telemetry">`;

if (src.includes('data-act="adblockFull"')) { console.log('da co roi'); process.exit(0); }
if (!src.includes(ANCHOR)) { console.error('khong tim thay neo'); process.exit(1); }
fs.writeFileSync(FILE, src.replace(ANCHOR, NEW), 'utf8');
console.log('da them 2 muc menu');
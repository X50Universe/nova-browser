'use strict';

/**
 * Cho phep dat dia chi may chu thong ke ma khong sua code:
 *   1. bien moi truong NOVA_TELEMETRY_URL
 *   2. file kiosk.json  { "telemetryUrl": "http://may-chu:9600" }
 * App doc theo thu tu tren; khong co gi thi chi dem cuc bo, khong gui.
 *
 * Luu y: URL KHONG tu bat telemetry. Nguoi dung van phai bat trong menu.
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

patch('main.js', [[
  `const TLM = createTelemetry({
  // rong = chi dem cuc bo, khong gui di dau. Dien may chu vao day.
  url: '',
});`,
  `const TLM = createTelemetry({
  url: telemetryUrl(),
});

/**
 * Dia chi may chu thu thap. Thu tu: bien moi truong -> kiosk.json -> khong gui.
 * Doc o day vi kiosk.js da doc file cau hinh san.
 */
function telemetryUrl() {
  const fromEnv = process.env.NOVA_TELEMETRY_URL;
  if (fromEnv) return fromEnv;
  if (KIOSK && KIOSK.telemetryUrl) return KIOSK.telemetryUrl;
  return '';
}`,
]]);

// kiosk.js: nap telemetryUrl tu file cau hinh
patch('kiosk.js', [[
  `    allowed: listHosts(cfg.allowed),`,
  `    allowed: listHosts(cfg.allowed),
    // dia chi may chu thong ke (xem tools/elk/README.md)
    telemetryUrl: typeof cfg.telemetryUrl === 'string' ? cfg.telemetryUrl : '',`,
]]);

if (fail) { console.error('LOI: ' + fail); process.exit(1); }
console.log('OK - da them cach dat dia chi may chu thong ke');
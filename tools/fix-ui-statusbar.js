'use strict';

/**
 * Test "bam ngoai menu thi menu tu tat" dang bam vao #status - ma thanh trang
 * thai da bi an mac dinh, nen Playwright khong tim thay phan tuong. Do lai bang
 * o dia chi, luon xuat hien.
 */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'tools', 'test-ui.js');
let src = fs.readFileSync(FILE, 'utf8');

const OLD = `await page.locator('#status').click();          // bam ra ngoai vung menu`;
const NEW = `await page.locator('#omnibox').click();         // bam ra ngoai vung menu`;

if (src.includes(NEW)) { console.log('da sua roi'); process.exit(0); }
if (!src.includes(OLD)) { console.error('khong tim thay dong can sua'); process.exit(1); }
fs.writeFileSync(FILE, src.replace(OLD, NEW), 'utf8');
console.log('da doi cho bam-ra-ngoai-menu sang o dia chi');
'use strict';

/**
 * Kiem tra day du kenh IPC theo 3 chieu:
 *   1. app.js goi bridge.X()  -> preload phai expose X
 *   2. preload invoke('x')    -> main phai co ipcMain.handle('x')
 *   3. preload on('y')       -> main phai co send('y')
 *
 * Chay: node tools/check-ipc.js
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

// phan api trong preload: cac dong "ten: (...) =>" hoac "ten(" trong object api
const apiBlock = preload.slice(preload.indexOf('const api = {'));
const exposed = new Set([...apiBlock.matchAll(/^\s{2}([a-zA-Z_]\w*)\s*[(:]/gm)].map((m) => m[1]));

// app.js dung gi
const used = new Set([...app.matchAll(/\bbridge\.([a-zA-Z_]\w*)\s*\(/g)].map((m) => m[1]));

const invokes = new Set([...preload.matchAll(/invoke\(\s*'([^']+)'/g)].map((m) => m[1]));
const handled = new Set([...main.matchAll(/ipcMain\.handle\(\s*'([^']+)'/g)].map((m) => m[1]));
const listens = new Set([...preload.matchAll(/ipcRenderer\.on\(\s*'([^']+)'/g)].map((m) => m[1]));
const sent = new Set([...main.matchAll(/\bsend\(\s*'([^']+)'/g)].map((m) => m[1]));

const noApi = [...used].filter((k) => !exposed.has(k)).sort();
const noHandler = [...invokes].filter((k) => !handled.has(k)).sort();
const noSender = [...listens].filter((k) => !sent.has(k)).sort();

console.log(`bridge dung trong app.js: ${used.size} | preload expose: ${exposed.size}`);
console.log(`invoke: ${invokes.size} | handle: ${handled.size} | on: ${listens.size} | send: ${sent.size}`);

let bad = 0;

if (noApi.length) {
  bad++;
  console.log(`\n[1] app.js goi bridge.X() nhung preload KHONG expose (${noApi.length}):`);
  for (const k of noApi) console.log('  - bridge.' + k + '()   -> them vao api trong preload.js');
}

if (noHandler.length) {
  bad++;
  console.log(`\n[2] preload invoke() goi handler khong ton tai (${noHandler.length}):`);
  for (const k of noHandler) console.log('  - ' + k);
}

if (noSender.length) {
  bad++;
  console.log(`\n[3] preload listen() kien main khong phat (${noSender.length}):`);
  for (const k of noSender) console.log('  - ' + k);
}

if (!bad) {
  console.log('\nOK - moi kenh IPC deu khop hai ben.');
  process.exit(0);
}
console.log('\nSua cac muc tren roi chay lai: node tools/check-ipc.js');
process.exit(1);
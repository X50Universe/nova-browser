'use strict';

/** Mo Nova voi MCP control API. Port doc tu NOVA_MCP_PORT hoac .env.example default. */
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const root = path.join(__dirname, '..');
const electron = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');

if (!process.env.NOVA_MCP_PORT) process.env.NOVA_MCP_PORT = '17331';
if (!process.env.NOVA_MCP_URL) {
  process.env.NOVA_MCP_URL = 'http://127.0.0.1:' + process.env.NOVA_MCP_PORT;
}

if (!fs.existsSync(electron)) {
  console.error('Khong thay electron.exe — chay npm install truoc');
  process.exit(1);
}

console.log('Nova MCP API: http://127.0.0.1:' + process.env.NOVA_MCP_PORT);
const childEnv = Object.assign({}, process.env);
// Khong ke thua ELECTRON_RUN_AS_NODE — neu co thi app that khong mo duoc.
delete childEnv.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, ['.'], {
  cwd: root,
  env: childEnv,
  stdio: 'inherit',
  windowsHide: false,
});
child.on('exit', (code) => process.exit(code == null ? 0 : code));

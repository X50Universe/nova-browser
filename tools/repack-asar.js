'use strict';

/** Dong goi lai dist/win-unpacked/resources/app.asar tu source hien tai. */
const asar = require('@electron/asar');
const path = require('node:path');
const fs = require('node:fs');

const os = require('node:os');
const root = path.join(__dirname, '..');
const tmp = path.join(os.tmpdir(), 'nova-asar-src-' + process.pid);
const out = path.join(root, 'dist', 'win-unpacked', 'resources', 'app.asar');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* ignore */ }
fs.mkdirSync(tmp, { recursive: true });

const FILES = [
  'main.js', 'preload.js', 'package.json', 'store.js', 'reader.js', 'importer.js',
  'kiosk.js', 'optimize.js', 'adblock.js', 'telemetry.js', 'gesture.js', 'trading.js', 'wallet.js',
  'mcp-control.js', 'plugins.js',
];
for (const f of FILES) {
  const s = path.join(root, f);
  if (fs.existsSync(s)) fs.copyFileSync(s, path.join(tmp, f));
}
fs.cpSync(path.join(root, 'renderer'), path.join(tmp, 'renderer'), { recursive: true });
if (fs.existsSync(path.join(root, 'plugins', 'catalog.json'))) {
  fs.mkdirSync(path.join(tmp, 'plugins'), { recursive: true });
  fs.copyFileSync(path.join(root, 'plugins', 'catalog.json'), path.join(tmp, 'plugins', 'catalog.json'));
}
if (fs.existsSync(path.join(root, 'build', 'icon.png'))) {
  fs.mkdirSync(path.join(tmp, 'build'), { recursive: true });
  fs.copyFileSync(path.join(root, 'build', 'icon.png'), path.join(tmp, 'build', 'icon.png'));
}

const skipTop = new Set([
  'electron', 'electron-builder', 'playwright-core', 'app-builder-lib',
  'app-builder-bin', 'builder-util', 'builder-util-runtime', 'electron-publish',
  'electron-builder-squirrel-windows', 'dmg-builder', '7zip-bin',
]);
const nmRoot = path.join(root, 'node_modules');
const nmOut = path.join(tmp, 'node_modules');
fs.mkdirSync(nmOut, { recursive: true });

function copyPkg(name, seen = new Set()) {
  if (!name || name.startsWith('.') || seen.has(name)) return;
  const top = name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0];
  if (skipTop.has(top)) return;
  seen.add(name);
  const src = path.join(nmRoot, name);
  if (!fs.existsSync(src)) return;
  const dest = path.join(nmOut, name);
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.cpSync(src, dest, {
      recursive: true,
      filter: (p) => {
        const base = path.basename(p);
        if (['test', 'tests', '__tests__', 'docs', '.github', 'example', 'examples'].includes(base)) return false;
        if (base.endsWith('.map')) return false;
        return true;
      },
    });
  }
  let pjson;
  try { pjson = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8')); }
  catch { return; }
  for (const dep of Object.keys(pjson.dependencies || {})) copyPkg(dep, seen);
}

for (const dep of Object.keys(pkg.dependencies || {})) copyPkg(dep);

asar.createPackage(tmp, out).then(() => {
  const st = fs.statSync(out);
  const list = asar.listPackage(out);
  console.log('packed bytes', st.size);
  console.log('entries', list.length);
  console.log('has node_modules', list.some((x) => x.includes('node_modules')));
  fs.rmSync(tmp, { recursive: true, force: true });
}).catch((e) => {
  console.error(e);
  process.exit(1);
});

'use strict';

/**
 * Nova Plugins — tinh nang ngoai core tai kem, khong nhồi mono.
 *
 * - Catalog: NOVA_PLUGIN_CATALOG_URL (remote) hoac plugins/catalog.json (kem app)
 * - Cai vao userData/plugins/<id>/
 * - type "extension" → Chrome MV2/MV3 qua session.extensions
 * - type "feature" → require(main) + activate(api)
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const https = require('node:https');
const http = require('node:http');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execFileAsync = promisify(execFile);

/** Tinh nang nam trong core — khong bao gio yeu cau plugin. */
const CORE_FEATURES = new Set([
  'tabs', 'bookmarks', 'history', 'downloads', 'adblock',
  'reader', 'find', 'zoom', 'session', 'newtab',
]);

function createPluginManager(opts) {
  const {
    userData,
    appRoot,
    log = () => {},
    getSession,
    onChromeExtensionLoaded,
    onFeatureActivated,
  } = opts;

  const rootDir = path.join(userData, 'plugins');
  const statePath = path.join(rootDir, 'installed.json');
  /** @type {Map<string, object>} */
  const loaded = new Map();
  let catalogCache = null;
  let catalogAt = 0;

  function ensureRoot() {
    fs.mkdirSync(rootDir, { recursive: true });
  }

  function readInstalled() {
    ensureRoot();
    try {
      const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function writeInstalled(list) {
    ensureRoot();
    fs.writeFileSync(statePath, JSON.stringify(list, null, 2), 'utf8');
  }

  function pluginDir(id) {
    return path.join(rootDir, String(id).replace(/[^\w.-]+/g, '_'));
  }

  function catalogUrl() {
    return (process.env.NOVA_PLUGIN_CATALOG_URL || '').trim();
  }

  function bundledCatalogPath() {
    return path.join(appRoot, 'plugins', 'catalog.json');
  }

  function fetchText(url, redirects = 0) {
    return new Promise((resolve, reject) => {
      if (redirects > 5) return reject(new Error('qua nhieu redirect'));
      const lib = url.startsWith('https') ? https : http;
      const req = lib.get(url, { timeout: 30000 }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(fetchText(res.headers.location, redirects + 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error('HTTP ' + res.statusCode));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      });
      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    });
  }

  function downloadFile(url, dest, redirects = 0) {
    return new Promise((resolve, reject) => {
      if (redirects > 5) return reject(new Error('qua nhieu redirect'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const lib = url.startsWith('https') ? https : http;
      const req = lib.get(url, { timeout: 120000 }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(downloadFile(res.headers.location, dest, redirects + 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error('HTTP ' + res.statusCode));
        }
        const out = fs.createWriteStream(dest);
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve(dest)));
        out.on('error', reject);
      });
      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    });
  }

  async function loadCatalog(force) {
    const now = Date.now();
    if (!force && catalogCache && now - catalogAt < 60_000) return catalogCache;

    const remote = catalogUrl();
    let raw;
    if (remote) {
      try {
        raw = await fetchText(remote);
      } catch (err) {
        log('plugins catalog remote fail', String(err));
      }
    }
    if (!raw) {
      const local = bundledCatalogPath();
      if (!fs.existsSync(local)) {
        catalogCache = { version: 1, plugins: [] };
        catalogAt = now;
        return catalogCache;
      }
      raw = fs.readFileSync(local, 'utf8');
    }
    try {
      const data = JSON.parse(raw);
      catalogCache = {
        version: data.version || 1,
        plugins: Array.isArray(data.plugins) ? data.plugins : [],
      };
    } catch {
      catalogCache = { version: 1, plugins: [] };
    }
    catalogAt = now;
    return catalogCache;
  }

  function readManifest(dir) {
    const p = path.join(dir, 'nova-plugin.json');
    const chrome = path.join(dir, 'manifest.json');
    if (fs.existsSync(p)) {
      return { kind: 'nova', ...JSON.parse(fs.readFileSync(p, 'utf8')) };
    }
    if (fs.existsSync(chrome)) {
      const m = JSON.parse(fs.readFileSync(chrome, 'utf8'));
      return {
        kind: 'extension',
        id: m.name || path.basename(dir),
        name: m.name || path.basename(dir),
        version: m.version || '0',
        type: 'extension',
      };
    }
    return null;
  }

  async function unzip(zipPath, dest) {
    fs.mkdirSync(dest, { recursive: true });
    if (process.platform === 'win32') {
      const ps = `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`;
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        windowsHide: true,
        timeout: 120000,
      });
      return;
    }
    await execFileAsync('unzip', ['-o', zipPath, '-d', dest], { timeout: 120000 });
  }

  function flattenExtract(dest) {
    // zip thuong co 1 thu muc goc — neu chi co 1 child folder, dung no
    const kids = fs.readdirSync(dest).filter((n) => n !== '__MACOSX');
    if (kids.length === 1) {
      const only = path.join(dest, kids[0]);
      if (fs.statSync(only).isDirectory()) return only;
    }
    return dest;
  }

  function sha256File(file) {
    const h = crypto.createHash('sha256');
    h.update(fs.readFileSync(file));
    return h.digest('hex');
  }

  async function activateDir(id, dir, meta) {
    const type = (meta && meta.type) || (meta && meta.kind === 'extension' ? 'extension' : 'feature');
    if (type === 'extension') {
      const ses = getSession && getSession();
      if (!ses || !ses.extensions) throw new Error('khong co session extensions');
      const ext = await ses.extensions.loadExtension(dir);
      loaded.set(id, { id, type: 'extension', dir, extId: ext.id, meta });
      if (onChromeExtensionLoaded) onChromeExtensionLoaded(ext);
      return loaded.get(id);
    }
    const mainFile = path.join(dir, (meta && meta.main) || 'main.js');
    if (!fs.existsSync(mainFile)) throw new Error('thieu main.js');
    // Xoa cache de reload sau khi cai lai
    try { delete require.cache[require.resolve(mainFile)]; } catch { /* ignore */ }
    const mod = require(mainFile);
    if (typeof mod.activate === 'function') {
      const hostApi = typeof opts.buildHostApi === 'function'
        ? opts.buildHostApi({ id, dir, meta })
        : { id, dir, log };
      await mod.activate({ id, dir, log, ...hostApi });
    }
    loaded.set(id, { id, type: 'feature', dir, mod, meta });
    if (onFeatureActivated) onFeatureActivated(loaded.get(id));
    return loaded.get(id);
  }

  async function installFromCatalog(pluginId) {
    const cat = await loadCatalog(true);
    const entry = (cat.plugins || []).find((p) => p.id === pluginId);
    if (!entry) throw new Error('khong co plugin trong catalog: ' + pluginId);
    // Plugin kem app (localPath) — khong can downloadUrl
    if (!entry.downloadUrl && entry.localPath) {
      const src = path.isAbsolute(entry.localPath)
        ? entry.localPath
        : path.join(appRoot, entry.localPath);
      if (!fs.existsSync(src)) throw new Error('localPath khong ton tai: ' + src);
      return installLocalDir(src);
    }
    if (!entry.downloadUrl) throw new Error('plugin chua co downloadUrl (cau hinh catalog)');

    ensureRoot();
    const dest = pluginDir(pluginId);
    const tmpZip = path.join(rootDir, pluginId + '.zip');
    const tmpExtract = path.join(rootDir, '_extract_' + pluginId);

    try {
      await downloadFile(entry.downloadUrl, tmpZip);
      if (entry.sha256) {
        const got = sha256File(tmpZip);
        if (got.toLowerCase() !== String(entry.sha256).toLowerCase()) {
          throw new Error('sha256 khong khop');
        }
      }
      fs.rmSync(tmpExtract, { recursive: true, force: true });
      await unzip(tmpZip, tmpExtract);
      const src = flattenExtract(tmpExtract);
      fs.rmSync(dest, { recursive: true, force: true });
      fs.cpSync(src, dest, { recursive: true });

      const meta = readManifest(dest) || {
        id: entry.id,
        name: entry.name,
        version: entry.version,
        type: entry.type || 'extension',
        main: entry.main,
      };
      fs.writeFileSync(
        path.join(dest, 'nova-plugin.json'),
        JSON.stringify({
          id: entry.id,
          name: entry.name || meta.name,
          version: entry.version || meta.version,
          type: entry.type || meta.type || 'extension',
          main: entry.main || meta.main || 'main.js',
          description: entry.description || '',
        }, null, 2),
        'utf8',
      );

      const list = readInstalled().filter((x) => x.id !== pluginId);
      list.push({
        id: entry.id,
        name: entry.name,
        version: entry.version,
        type: entry.type || 'extension',
        dir: dest,
        installedAt: Date.now(),
      });
      writeInstalled(list);
      await activateDir(entry.id, dest, entry);
      return { ok: true, id: entry.id };
    } finally {
      try { fs.rmSync(tmpZip, { force: true }); } catch { /* ignore */ }
      try { fs.rmSync(tmpExtract, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }

  async function installLocalDir(dir) {
    const meta = readManifest(dir);
    if (!meta) throw new Error('thu muc khong co nova-plugin.json / manifest.json');
    const id = meta.id || path.basename(dir);
    const dest = pluginDir(id);
    ensureRoot();
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(dir, dest, { recursive: true });
    if (!fs.existsSync(path.join(dest, 'nova-plugin.json'))) {
      fs.writeFileSync(path.join(dest, 'nova-plugin.json'), JSON.stringify({
        id,
        name: meta.name || id,
        version: meta.version || '0',
        type: meta.type || (meta.kind === 'extension' ? 'extension' : 'feature'),
        main: meta.main || 'main.js',
      }, null, 2));
    }
    const list = readInstalled().filter((x) => x.id !== id);
    list.push({
      id,
      name: meta.name || id,
      version: meta.version || '0',
      type: meta.type || 'extension',
      dir: dest,
      installedAt: Date.now(),
    });
    writeInstalled(list);
    await activateDir(id, dest, meta);
    return { ok: true, id };
  }

  async function uninstall(id) {
    const item = loaded.get(id);
    if (item && item.type === 'feature' && item.mod && typeof item.mod.deactivate === 'function') {
      try { await item.mod.deactivate(); } catch { /* ignore */ }
    }
    if (item && item.type === 'extension' && item.extId) {
      try {
        const ses = getSession && getSession();
        if (ses && ses.extensions) ses.extensions.removeExtension(item.extId);
      } catch { /* ignore */ }
    }
    loaded.delete(id);
    const dir = pluginDir(id);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    writeInstalled(readInstalled().filter((x) => x.id !== id));
    return { ok: true };
  }

  async function loadInstalled() {
    const list = readInstalled();
    const out = [];
    for (const item of list) {
      const dir = item.dir && fs.existsSync(item.dir) ? item.dir : pluginDir(item.id);
      if (!fs.existsSync(dir)) continue;
      try {
        const meta = readManifest(dir) || item;
        await activateDir(item.id, dir, meta);
        out.push(item.id);
      } catch (err) {
        log('plugin load fail', item.id, String(err));
      }
    }
    return out;
  }

  function listInstalled() {
    return readInstalled().map((p) => ({
      ...p,
      loaded: loaded.has(p.id),
      core: false,
    }));
  }

  async function listCatalog() {
    const cat = await loadCatalog(false);
    const installed = new Set(readInstalled().map((p) => p.id));
    return (cat.plugins || []).map((p) => ({
      ...p,
      installed: installed.has(p.id) || loaded.has(p.id),
      core: CORE_FEATURES.has(p.id),
    }));
  }

  /** Goi khi UI/menu can tinh nang — neu thieu, tra needPlugin de UI goi cai. */
  async function requireFeature(featureId) {
    if (CORE_FEATURES.has(featureId)) return { ok: true, core: true };
    if (loaded.has(featureId)) return { ok: true, plugin: loaded.get(featureId) };
    const inst = readInstalled().find((p) => p.id === featureId);
    if (inst) {
      try {
        const dir = inst.dir && fs.existsSync(inst.dir) ? inst.dir : pluginDir(featureId);
        await activateDir(featureId, dir, readManifest(dir) || inst);
        return { ok: true, plugin: loaded.get(featureId) };
      } catch (err) {
        return { ok: false, error: String(err), needPlugin: featureId };
      }
    }
    const cat = await loadCatalog(false);
    const entry = (cat.plugins || []).find((p) => p.id === featureId || (p.provides || []).includes(featureId));
    return {
      ok: false,
      needPlugin: featureId,
      catalog: entry || null,
      message: entry
        ? `Can cai plugin "${entry.name || entry.id}"`
        : `Tinh nang "${featureId}" khong co trong core — can plugin`,
    };
  }

  return {
    CORE_FEATURES,
    loadCatalog,
    listCatalog,
    listInstalled,
    installFromCatalog,
    installLocalDir,
    uninstall,
    loadInstalled,
    requireFeature,
    isLoaded: (id) => loaded.has(id),
    rootDir,
  };
}

module.exports = { createPluginManager, CORE_FEATURES };

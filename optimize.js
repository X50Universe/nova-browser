'use strict';

/**
 * Lop toi uu dung luong cho Electron.
 *
 * Luu y: cac co `process-per-site` va `renderer-process-limit` chi doc duoc
 * khi khoi dong tien trinh nen phai dat TRUOC khi app.ready. Neu khong muon
 * dung thi tat co trong FLAGS ben duoi.
 */

const FLAGS = {
  // Gom tien trinh theo site: nhieu trang cung domain se dung chung 1 tien trinh.
  // Do doi nay: mat mot muc cach ly giua cac iframe khac origin tren cung trang.
  processPerSite: true,
  // Gioi han so tien trinh renderer toan app (mac dinh Chromium ~32).
  rendererProcessLimit: 8,
  // Gioi han heap moi renderer + cho phep goi window.gc() de giai phong RAM.
  jsFlags: '--max-old-space-size=384 --expose-gc',
  // Gioi han cache dia Chromium (64MB)
  diskCacheBytes: 64 * 1024 * 1024,
};

const DISABLED_FEATURES = [
  'Translate',                    // khong can dich trang
  'BackForwardCache',             // giu cache trang trong bo nho
  'MediaRouter',                  // cast trinh duyet sang TV
  'OptimizationHints',
  'AcceptCHFrame',                // client hints: it request thua
  'InterestFeedContentSuggestions',
  'CalculateNativeWinOcclusion',  // it su kien nen tang background
  'DialMediaRouteProvider',
  'AutofillServerCommunication',
  'CertificateTransparencyComponentUpdater',
];

function applyFlags() {
  const { app } = require('electron');
  const line = app.commandLine;

  line.appendSwitch('disable-background-networking'); // tat component updater, variations...
  line.appendSwitch('disable-breakpad');              // khong gui crash report
  line.appendSwitch('disable-component-update');
  line.appendSwitch('disable-domain-reliability');
  line.appendSwitch('disable-sync');
  line.appendSwitch('no-pings');
  line.appendSwitch('metrics-recording-only');
  line.appendSwitch('no-default-browser-check');
  line.appendSwitch('disk-cache-size', String(FLAGS.diskCacheBytes));
  line.appendSwitch('renderer-process-limit', String(FLAGS.rendererProcessLimit));
  line.appendSwitch('js-flags', FLAGS.jsFlags);
  line.appendSwitch('disable-features', DISABLED_FEATURES.join(','));
  if (FLAGS.processPerSite) line.appendSwitch('process-per-site');
}

/** goi API khong ton tai o phien ban nao cung khong lam vo ung dung */
function safe(target, method, ...args) {
  if (typeof target[method] !== 'function') return false;
  try {
    target[method](...args);
    return true;
  } catch {
    return false;
  }
}

/** Giam cache dia, tat spellcheck, chan quyen: it tiet trinh nen hon. */
function tuneSession(ses) {
  safe(ses, 'setCacheSize', FLAGS.diskCacheBytes);
  safe(ses, 'setSpellCheckerEnabled', false);
  safe(ses, 'setPermissionRequestHandler', (_wc, _permission, cb) => cb(false));
  safe(ses, 'setPermissionCheckHandler', () => false);
  safe(ses, 'setDevicePermissionHandler', () => false);
}

/** Ep V8 don rac ngay khi render bi nen. */
function collectGarbage(webContents) {
  return webContents
    .executeJavaScript('try { if (window.gc) { window.gc(); } } catch (e) {}')
    .catch(() => {});
}

module.exports = { applyFlags, tuneSession, collectGarbage, FLAGS };
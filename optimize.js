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
  processPerSite: true,
  // Gioi han renderer — qua thap de thrash khi nhieu tab
  rendererProcessLimit: 12,
  // Khong --expose-gc: gc() thu cong de gay spike CPU
  jsFlags: '--max-old-space-size=512',
  // Cache dia lon hon -> it doc mang / it hitch
  diskCacheBytes: 128 * 1024 * 1024,
};

const DISABLED_FEATURES = [
  'Translate',
  'BackForwardCache',
  'MediaRouter',
  'OptimizationHints',
  'AcceptCHFrame',
  'InterestFeedContentSuggestions',
  // Windows + webview: occlusion sai -> cuon/keo bi "bop" FPS thap
  'CalculateNativeWinOcclusion',
  'DialMediaRouteProvider',
  'AutofillServerCommunication',
  'CertificateTransparencyComponentUpdater',
];

function applyFlags() {
  const { app } = require('electron');
  const line = app.commandLine;

  line.appendSwitch('disable-background-networking');
  line.appendSwitch('disable-breakpad');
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
  // Ep GPU — KHONG dung disable-direct-composition (de day ve CPU, PDF/cuon nang)
  line.appendSwitch('ignore-gpu-blocklist');
  line.appendSwitch('enable-gpu-rasterization');
  line.appendSwitch('enable-features', 'CanvasOopRasterization');
  // KHONG bat enable-zero-copy tren AMD iGPU (jank)
  if (process.platform === 'win32') {
    line.appendSwitch('use-angle', 'd3d11');
  }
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
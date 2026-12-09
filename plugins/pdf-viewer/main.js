'use strict';

/**
 * Nova plugin: PDF Viewer
 * - Bat Chromium PDF plugin trong webview
 * - Link/application/pdf: mo trong tab thay vi ep download
 * - Mo tep PDF cuc bo qua api.openPdfFile
 */

let unsub = null;

function isPdfItem(item) {
  const mime = String(item.getMimeType && item.getMimeType() || '').toLowerCase();
  const name = String(item.getFilename && item.getFilename() || '').toLowerCase();
  const url = String(item.getURL && item.getURL() || '');
  if (mime.includes('pdf')) return true;
  if (name.endsWith('.pdf')) return true;
  if (/\.pdf([?#]|$)/i.test(url)) return true;
  return false;
}

function activate(api) {
  if (api.enablePdfInWebviews) api.enablePdfInWebviews(true);

  if (typeof api.onWillDownload === 'function') {
    unsub = api.onWillDownload((item) => {
      if (!isPdfItem(item)) return false;
      const url = item.getURL();
      // blob:/data: khong mo duoc bang navigate — de tai ve binh thuong
      if (!url || /^(blob:|data:)/i.test(url)) return false;
      try { item.cancel(); } catch { /* ignore */ }
      if (api.openTab) api.openTab(url);
      if (api.toast) api.toast('Mo PDF trong tab');
      return true;
    });
  }

  if (api.log) api.log('pdf-viewer activated');
}

function deactivate() {
  if (typeof unsub === 'function') {
    try { unsub(); } catch { /* ignore */ }
    unsub = null;
  }
}

module.exports = { activate, deactivate, isPdfItem };

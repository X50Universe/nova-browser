'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/** Khoi tao trinh duyet, chi expose API toi thieu can thiet. */
const api = {
  getState: () => ipcRenderer.invoke('state:get'),

  newTab: (url) => ipcRenderer.invoke('tab:new', { url }),
  reopenClosed: () => ipcRenderer.invoke('tab:reopen'),
  activity: () => ipcRenderer.send('activity'),
  adblockState: () => ipcRenderer.invoke('adblock:state'),
  adblockToggle: (on) => ipcRenderer.invoke('adblock:toggle', on),
  adblockReset: () => ipcRenderer.invoke('adblock:reset'),
  adblockClearCache: () => ipcRenderer.invoke('adblock:clearcache'),
  adblockLists: (which) => ipcRenderer.invoke('adblock:lists', which),
  onAdblockState: (cb) => ipcRenderer.on('adblock-state', (_e, s) => cb(s)),
  telemetrySet: (on) => ipcRenderer.invoke('telemetry:set', !!on),
  telemetryState: () => ipcRenderer.invoke('telemetry:state'),
  telemetryForget: () => ipcRenderer.invoke('telemetry:forget'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  updateState: () => ipcRenderer.invoke('update:state'),
  onUpdateStatus: (cb) => ipcRenderer.on('update-status', (_e, s) => cb(s)),
  newIncognitoTab: () => ipcRenderer.invoke('tab:new-incognito'),
  pinTab: (id, pinned) => ipcRenderer.invoke('tab:pin', { id, pinned }),
  closeTab: (id) => ipcRenderer.invoke('tab:close', id),
  activateTab: (id) => ipcRenderer.invoke('tab:activate', id),
  sleepTab: (id) => ipcRenderer.invoke('tab:sleep', id),
  tabPreview: (id) => ipcRenderer.invoke('tab:preview', id),
  /** renderer bao webContents id sau khi <webview> dom-ready. */
  tabReady: (id, wcId) => ipcRenderer.invoke('tab:ready', { id, wcId }),

  go: (id, input, opts) => ipcRenderer.invoke('nav:go', {
    id,
    input,
    fromAddressBar: !!(opts && opts.fromAddressBar),
  }),
  back: (id) => ipcRenderer.invoke('nav:back', id),
  forward: (id) => ipcRenderer.invoke('nav:forward', id),
  listExtensions: () => ipcRenderer.invoke('ext:list'),
  loadExtension: () => ipcRenderer.invoke('ext:load'),
  removeExtension: (id) => ipcRenderer.invoke('ext:remove', id),

  pluginCatalog: () => ipcRenderer.invoke('plugin:catalog'),
  pluginList: () => ipcRenderer.invoke('plugin:list'),
  pluginInstall: (id) => ipcRenderer.invoke('plugin:install', id),
  pluginInstallLocal: () => ipcRenderer.invoke('plugin:install-local'),
  pluginUninstall: (id) => ipcRenderer.invoke('plugin:uninstall', id),
  pluginRequire: (featureId) => ipcRenderer.invoke('plugin:require', featureId),
  flushTelemetry: () => ipcRenderer.invoke('telemetry:flush'),
  home: (id) => ipcRenderer.invoke('nav:home', id),

  toggleReader: (id) => ipcRenderer.invoke('reader:toggle', id),
  viewSource: (id) => ipcRenderer.invoke('page:view-source', id),
  pageDevTools: (id) => ipcRenderer.invoke('page:devtools', id),
  pageInspect: (id, x, y) => ipcRenderer.invoke('page:inspect', { id, x, y }),
  getSource: (id) => ipcRenderer.invoke('source:get', id),

  toggleBookmark: (id) => ipcRenderer.invoke('bookmark:toggle', id),
  listBookmarks: () => ipcRenderer.invoke('bookmark:list'),
  removeBookmark: (url) => ipcRenderer.invoke('bookmark:remove', url),

  searchHistory: (query, limit) => ipcRenderer.invoke('history:search', { query, limit }),
  listHistory: (limit) => ipcRenderer.invoke('history:list', limit),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  removeHistory: (url) => ipcRenderer.invoke('history:remove', url),

  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  collectGarbage: () => ipcRenderer.invoke('perf:gc'),

  scanImport: () => ipcRenderer.invoke('import:scan'),
  runImport: (opts) => ipcRenderer.invoke('import:run', opts),
  revealData: (which) => ipcRenderer.invoke('import:reveal', which),

  downloadAction: (id, action) => ipcRenderer.invoke('download:action', { id, action }),
  listDownloads: () => ipcRenderer.invoke('download:list'),
  clearDownloads: (all) => ipcRenderer.invoke('download:clear', { all }),
  startDownloads: (urls) => ipcRenderer.invoke('download:start', { urls }),

  find: (id, text, forward) => ipcRenderer.invoke('find', { id, text, forward }),
  endFind: (id) => ipcRenderer.invoke('find:done', id),

  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  version: () => ipcRenderer.invoke('version:get'),

  // su kien tu main process
  onTabsUpdate: (cb) => ipcRenderer.on('tabs:update', (_e, state) => cb(state)),
  onToast: (cb) => ipcRenderer.on('toast', (_e, msg) => cb(msg)),
  onRebindTabs: (cb) => ipcRenderer.on('rebind-tabs', () => cb()),
  onDownload: (cb) => ipcRenderer.on('download', (_e, info) => cb(info)),
  onDownloadRemove: (cb) => ipcRenderer.on('download-remove', (_e, info) => cb(info)),
  onDownloadsCleared: (cb) => ipcRenderer.on('downloads-cleared', (_e, info) => cb(info)),
  onOpenInternal: (cb) => ipcRenderer.on('open-internal', (_e, info) => cb(info)),
  onStatus: (cb) => ipcRenderer.on('status', (_e, url) => cb(url)),
  onFocusUrl: (cb) => ipcRenderer.on('focus-url', () => cb()),
  onFocusFind: (cb) => ipcRenderer.on('focus-find', () => cb()),
  onToggleBookmarks: (cb) => ipcRenderer.on('toggle-bookmarks', () => cb()),
  onOpenImport: (cb) => ipcRenderer.on('open-import', () => cb()),
  onTheme: (cb) => ipcRenderer.on('theme', (_e, dark) => cb(!!dark)),
  onUiAction: (cb) => ipcRenderer.on('ui:action', (_e, payload) => cb(payload)),
};

contextBridge.exposeInMainWorld('api', api);
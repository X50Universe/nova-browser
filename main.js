'use strict';

const { app, BrowserWindow, ipcMain, Menu, session, dialog, shell, webContents, nativeTheme, nativeImage, Tray, Notification, clipboard } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { Store } = require('./store');
const reader = require('./reader');
const importer = require('./importer');
const kiosk = require('./kiosk');
const optimize = require('./optimize');
const { createTelemetry } = require('./telemetry');
const { createAdblock } = require('./adblock');
const { createTrading } = require('./trading');
const trading = createTrading({});
const { createWallet } = require('./wallet');
const wallet = createWallet({});
const { startMcpControl } = require('./mcp-control');
const { createPluginManager } = require('./plugins');

// phai dat truoc app.ready
optimize.applyFlags();
const KIOSK = kiosk.applyKioskMode();

/** Plugin manager — tao sau khi co userData (app.ready). */
let PLUGINS = null;

/** Ghi log loi ra file de doc lai duoc khi app chay im lang. */
function debugLog(...parts) {
  try {
    const line = new Date().toISOString() + ' ' + parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ') + '\n';
    fs.appendFileSync(path.join(app.getPath('temp'), 'nova-debug.log'), line);
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
// loi ngam: bay loi ra cho nguoi dung thay vi bo qua
// ---------------------------------------------------------------------------

const seenErrors = new Map();
let lastErrorToast = 0;

function errText(err) {
  if (!err) return 'loi khong ro';
  if (typeof err === 'string') return err;
  return err.message || String(err);
}

/** Cat ngan thong diep - thong bao qua dong la che khong doc. */
function short(s) {
  return s.length > 90 ? s.slice(0, 88) + '...' : s;
}

function reportError(where, err) {
  const msg = errText(err);
  const full = (err && err.stack) ? err.stack : msg;
  debugLog('LOI [' + where + ']', full);

  const now = Date.now();
  const key = where + '|' + msg;
  const last = seenErrors.get(key) || 0;
  if (now - last < 5000) return;      // cung loi lap lai -> im
  seenErrors.set(key, now);
  if (now - lastErrorToast < 3000) return;  // loi khac nhau lien tiep -> nghi
  lastErrorToast = now;
  send('toast', short(msg));
}

process.on('unhandledRejection', (reason) => reportError('promise', reason));
process.on('uncaughtException', (err) => reportError('main', err));

const IS_MAC = process.platform === 'darwin';
const HOME_PAGE = 'about:blank';

const ENGINES = {
  google: 'https://www.google.com/search?q=',
  bing: 'https://www.bing.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  brave: 'https://search.brave.com/search?q=',
};

/** @type {BrowserWindow|null} */
let win = null;
/** @type {Db|null} */
let db = null;
/** @type {Map<string, any>} */
const tabs = new Map();
const closedStack = [];
let activeId = null;
/** Tab active truoc do — Back tu trang feature (view-source, …) quay ve day. */
let previousActiveId = null;
let seq = 0;
let restoring = false;
let sleepTimer = null;

/** Thong ke su dung. Mac dinh TAT - xem telemetry.js. */
const TLM = createTelemetry({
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
}

// Kiosk / may cua hang: tu tat. Doanh nghiep khong mua thu phan mem goi dien thoai.
if (KIOSK) TLM.setEnabled(false);

TLM.setEnabled(!KIOSK && db && db.getSettings().telemetry === true);
TLM.count('app.start');

// BOT TRADE (ngan han). Mac dinh tat; bat qua env + key qua env.
debugLog('trading:status', JSON.stringify(trading.status()));
// VI BLOCKCHAIN (vi the). Mac dinh tat.
debugLog('wallet:status', JSON.stringify(wallet.status()));

/** Chan quang cao. Mac dinh BAT o khu vuc ca nhan. */
const ADB = createAdblock({
  log: debugLog,
  userData: app.getPath('userData'),   // phai la CHUOI, khong phai ham
  kiosk: !!KIOSK,
});
setInterval(() => { TLM.send(); }, 60 * 60 * 1000);

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

/** Trang noi bo cua Nova: duoc ve boi chinh giao dien, khong tai qua webview. */
const INTERNAL_PAGES = {
  'nova://history': { title: 'Lịch sử' },
  'nova://downloads': { title: 'Tải về' },
  'nova://extensions': { title: 'Tiện ích' },
  'nova://view-source': { title: 'Mã nguồn' },
};

/** Gioi han do dai ma nguon giu trong RAM (tranh trang rat lon). */
const SOURCE_MAX = 5 * 1024 * 1024;

/**
 * Partition cua webview thuong. PHẢI trùng với renderer/app.js (WVPART).
 * Sai mot ky tu o day la moi webview im lang khong chay tien ich nao.
 * Partition 'nova-incognito' co chu dich KHONG nap - an danh phai tach biet.
 */
const WEBVIEW_PARTITION = 'persist:nova';

/** Session thuc su chay cac trang cua nguoi dung. */
function tabSession() {
  return session.fromPartition(WEBVIEW_PARTITION);
}

/**
 * Thong tin gon cua mot tien ich, gui sang renderer.
 * manifest co the null voi tien ich hong - renderer phai chiu duoc.
 */
function extInfo(e) {
  const m = e && e.manifest ? e.manifest : {};
  return {
    id: e.id,
    name: m.name || e.id,
    version: m.version || '',
    desc: m.description || '',
    path: e.path,
    url: e.url,
    mv: m.manifest_version || 2,
    hostPerms: Array.isArray(m.host_permissions) ? m.host_permissions : [],
  };
}

/**
 * Nap lai cac tien ich da ghi nho. Loi tung thu muc deu nem ra thong bao
 * chu khong lam sap app - thu muc bi xoa/chuyen sau khi nap lai la chuyen
 * binh thuong.
 */
async function loadExtensions() {
  const out = [];
  if (KIOSK && KIOSK.blockExtensions) {
    if (db && db.listExtensionDirs().length) {
      send('toast', 'Che do kiosk: bo qua ' + db.listExtensionDirs().length + ' tien ich da luu');
    }
    return out;
  }
  const dirs = db ? db.listExtensionDirs() : [];
  for (const dir of dirs) {
    try {
      out.push(extInfo(await tabSession().extensions.loadExtension(dir)));
    } catch (err) {
      send('toast', 'Khong nap duoc "' + path.basename(dir) + '"');
    }
  }
  if (out.length) send('toast', 'Da nap ' + out.length + ' tien ich');
  return out;
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function wcOf(tab) {
  if (!tab || !tab.wcId) return null;
  try {
    const wc = webContents.fromId(tab.wcId);
    return wc && !wc.isDestroyed() ? wc : null;
  } catch {
    return null;
  }
}

/** Tab feature/system: co the Back ve tab truoc neu khong co navStack. */
function canBackFromFeature(tab) {
  if (!tab || !tab.internal) return false;
  if (tab.navStack && tab.navStack.length) return true;
  if (tab.returnToId && tabs.has(tab.returnToId)) return true;
  if (tab.sourceOf) return true;
  if (previousActiveId && previousActiveId !== tab.id && tabs.has(previousActiveId)) return true;
  return tabs.size > 1;
}

function isEmptyNavUrl(url) {
  if (!url) return true;
  if (url === HOME_PAGE || /^about:/i.test(url)) return true;
  return false;
}

/** URL entry truoc do trong webview history (neu co). */
function previousHistoryUrl(wc) {
  try {
    const h = wc && wc.navigationHistory;
    if (!h || !h.canGoBack()) return null;
    if (typeof h.getActiveIndex === 'function' && typeof h.getEntryAtIndex === 'function') {
      const idx = h.getActiveIndex();
      if (idx > 0) {
        const e = h.getEntryAtIndex(idx - 1);
        return e && e.url ? e.url : null;
      }
    }
  } catch { /* ignore */ }
  return null;
}

/** Xoa history webview sau khi mo tu thanh dia chi — tranh Back ve about:blank (loading). */
function sealAddressBarRoot(tab) {
  if (!tab || !tab.fromAddressBar || tab.allowInPageBack) return;
  const wc = wcOf(tab);
  if (!wc) return;
  try {
    if (typeof wc.clearHistory === 'function') wc.clearHistory();
    else if (wc.navigationHistory && typeof wc.navigationHistory.clear === 'function') {
      wc.navigationHistory.clear();
    }
  } catch { /* ignore */ }
  try { syncNav(tab); } catch { /* ignore */ }
}

/**
 * Tab o "trang goc" mo bang thanh dia chi / tu trang moi (tabs duoi):
 * chua click link trong trang -> Back dong tab (khong goBack ve blank).
 */
function canCloseAddressBarRoot(tab) {
  if (!tab || !tab.fromAddressBar || tab.internal || tab.isStart || tab.asleep) return false;
  if (tab.allowInPageBack) return false;
  if (tab.navStack && tab.navStack.length) return false;
  return true;
}

function preferBrowserTabId(excludeId) {
  // Tab ben trai tren thanh tab (tabs-bottom)
  const keys = [...tabs.keys()];
  const idx = keys.indexOf(excludeId);
  if (idx > 0) {
    for (let i = idx - 1; i >= 0; i--) {
      const t = tabs.get(keys[i]);
      if (t && !t.internal) return keys[i];
    }
  }
  if (previousActiveId && previousActiveId !== excludeId) {
    const prev = tabs.get(previousActiveId);
    if (prev && !prev.internal) return previousActiveId;
  }
  const browser = [...tabs.values()].find((t) => t.id !== excludeId && !t.internal && !t.isStart)
    || [...tabs.values()].find((t) => t.id !== excludeId && !t.internal);
  return browser ? browser.id : null;
}

/** Dong tab (feature hoac goc thanh dia chi), ve tab ben trai / tab trinh duyet. */
function closeToBrowserTab(tab) {
  if (!tab) return false;
  const prefer = preferBrowserTabId(tab.id);
  closeTab(tab.id, { activateId: prefer || undefined });
  return true;
}

function publicTab(tab) {
  return {
    id: tab.id,
    url: tab.url,
    server: tab.server,
    title: tab.title,
    favicon: tab.favicon,
    loading: tab.loading,
    canGoBack: tab.canGoBack
      || !!(tab.navStack && tab.navStack.length)
      || canBackFromFeature(tab)
      || canCloseAddressBarRoot(tab),
    canGoForward: tab.canGoForward,
    reader: tab.reader,
    isStart: tab.isStart,
    internal: tab.internal || null,
    pinned: !!tab.pinned,
    incognito: !!tab.incognito,
    asleep: tab.asleep,
    restoring: tab.restoring,
    sourceOf: tab.sourceOf || null,
    fromAddressBar: !!tab.fromAddressBar,
  };
}

let broadcastTimer = null;
let sessionSaveTimer = null;

/**
 * Gui trang thai tab xuong UI.
 * Debounce: tranh render lai hang chuc lan luc trang load (title/favicon/nav).
 * saveSession tach rieng — khong ghi dia moi lan broadcast (nguyen nhan lag).
 */
function broadcast(opts = {}) {
  if (!db) return;
  const flush = () => {
    broadcastTimer = null;
    send('tabs:update', {
      tabs: [...tabs.values()].map(publicTab),
      activeId,
      settings: db.getSettings(),
    });
  };
  if (opts.immediate) {
    if (broadcastTimer) clearTimeout(broadcastTimer);
    flush();
  } else if (!broadcastTimer) {
    broadcastTimer = setTimeout(flush, 48);
  }
  if (opts.saveSession === false) return;
  if (sessionSaveTimer) return;
  sessionSaveTimer = setTimeout(() => {
    sessionSaveTimer = null;
    try { saveSession(); } catch { /* ignore */ }
  }, 2000);
}

function syncNav(tab) {
  const wc = wcOf(tab);
  if (!wc) return;
  try {
    tab.canGoBack = wc.navigationHistory.canGoBack();
    tab.canGoForward = wc.navigationHistory.canGoForward();
  } catch {
    tab.canGoBack = false;
    tab.canGoForward = false;
  }
}

/**
 * Hoi chinh trang lay server name that (location.origin + duong dan).
 * Tin cay hon viec doan tu chuoi URL: doc duoc ca truong hop redirect,
 * frame, hay trang dung javascript de doi giao dien.
 * Debounce + bo qua frame con — tranh storm executeJavaScript (nguyen nhan lag).
 */
function syncServer(tab) {
  if (tab._serverSyncTimer) clearTimeout(tab._serverSyncTimer);
  tab._serverSyncTimer = setTimeout(() => {
    tab._serverSyncTimer = null;
    const wc = wcOf(tab);
    if (!wc) return;
    wc.executeJavaScript(
      'location.origin === "null" ? String(location.href) : location.origin + location.pathname'
    ).then((value) => {
      if (typeof value !== 'string' || !value) return;
      if (tab.server === value) return;
      tab.server = value;
      broadcast({ saveSession: false });
    }).catch(() => { /* trang chua san sang, bo qua */ });
  }, 120);
}

function inputToUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return db.getSettings().homepage || HOME_PAGE;
  // trang noi bo cua Nova: "nova://history", "nova:/history", "nova history"
  const nova = raw.toLowerCase().replace(/^nova[:/\s]+/, 'nova://').match(/^nova:\/\/([a-z0-9-]*)$/);
  if (nova) {
    const key = `nova://${nova[1]}`;
    return INTERNAL_PAGES[key] ? key : HOME_PAGE;
  }
  if (/^(https?|file|about|devtools|data|chrome):/i.test(raw)) return raw;
  if (/^(localhost|127\.0\.0\.1|\[?::1\]?)(:\d+)?(\/.*)?$/i.test(raw)) return 'http://' + raw;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/.test(raw)) return 'https://' + raw;
  const engine = ENGINES[db.getSettings().searchEngine] || ENGINES.bing;
  return engine + encodeURIComponent(raw);
}

function saveSession() {
  if (!db || restoring) return;
  const list = [...tabs.values()].filter((t) => t.url && t.url !== HOME_PAGE);
  const active = tabs.get(activeId);
  const activeIndex = list.findIndex((t) => t.id === activeId);
  db.setSession({
    tabs: list.map((t) => ({ url: t.url, title: t.title })),
    activeId, // giu de tuong thich ban cu; restore uu tien activeIndex/activeUrl
    activeIndex: activeIndex >= 0 ? activeIndex : 0,
    activeUrl: active && active.url !== HOME_PAGE ? active.url : null,
  });
}

// ---------------------------------------------------------------------------
// tabs
// ---------------------------------------------------------------------------

function createTab(options = {}) {
  const id = 'tab_' + ++seq;
  let url = options.url || HOME_PAGE;
  if (KIOSK) {
    // luon bat dau tai trang duoc phep dau tien
    url = (options.url && KIOSK.homepages.includes(options.url)) ? options.url
      : (options.url ? HOME_PAGE : (KIOSK.homepages[0] || HOME_PAGE));
  }
  const internal = INTERNAL_PAGES[url] ? url : null;
  const tab = {
    id,
    wcId: null,
    url,
    kioskHome: KIOSK && KIOSK.homepages[0] ? KIOSK.homepages[0] : null,
    internal,
    title: internal ? INTERNAL_PAGES[internal].title : (options.title || 'Trang moi'),
    pinned: !!options.pinned,
    incognito: !!options.incognito,
    favicon: null,
    loading: false,
    canGoBack: false,
    canGoForward: false,
    reader: false,
    isStart: url === HOME_PAGE,
    asleep: false,
    restoring: false,
    navStack: [],
    preview: null,
    lastActive: Date.now(),
    fromAddressBar: false,
    allowInPageBack: false,
    programmaticNav: false,
  };
  tabs.set(id, tab);
  if (options.active !== false) placeAfterActive(id);
  reorderTabs();

  if (options.active !== false) setActive(id);
  broadcast();
  return tab;
}

/**
 * Tab moi chen ngay sau tab dang mo (nhu Chrome/Edge).
 * Neu tab dang mo dang ghim, tab moi khong ghim se chen sau nhom ghim,
 * vi nhom ghim luon phai nam o dau.
 */
function placeAfterActive(id) {
  const list = [...tabs.values()];
  if (list.length < 2) return;

  const at = list.findIndex((t) => t.id === id);
  const fresh = list[at];
  if (!fresh) return;

  let idx = list.findIndex((t) => t.id === activeId);
  if (idx < 0 || idx === at) return;
  if (at < idx) idx -= 1; // thu gon sau khi tach tab moi ra

  if (!fresh.pinned) {
    while (idx + 1 < list.length && list[idx + 1].pinned) idx += 1;
  }

  list.splice(idx + 1, 0, ...list.splice(at, 1));
  tabs.clear();
  for (const t of list) tabs.set(t.id, t);
}

/** Tab ghim luon nam truoc. */
function reorderTabs() {
  const list = [...tabs.values()];
  list.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const map = new Map();
  for (const t of list) map.set(t.id, t);
  tabs.clear();
  for (const [k, v] of map) tabs.set(k, v);
}

function pinTab(id, pinned) {
  const tab = tabs.get(id);
  if (!tab) return false;
  tab.pinned = !!pinned;
  reorderTabs();
  broadcast();
  return tab.pinned;
}

/**
 * Renderer da tao <webview> xong -> gan webContents va theo doi su kien.
 * Day la noi duy nhat main process biet webContents cua trang.
 */
function attachWebContents(tab, wcId) {
  if (tab.wcId === wcId) return; // dom-ready lai nhieu lan, chi gan 1 lan
  const wc = webContents.fromId(wcId);
  if (!wc || wc.isDestroyed()) return;
  tab.wcId = wcId;
  debugLog('tab', tab.id, 'attach wc', wcId);

  try {
    // Chi throttle tab khong active — tab dang xem phai full FPS
    if (typeof wc.setBackgroundThrottling === 'function') {
      wc.setBackgroundThrottling(tab.id !== activeId);
    }
  } catch { /* ignore */ }

  // Ctrl+R / Ctrl+Shift+R khi focus trong webview (menu accelerator khong bat duoc)
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (!(input.control || input.meta) || input.alt) return;
    if (String(input.key || '').toLowerCase() !== 'r') return;
    event.preventDefault();
    try {
      if (input.shift) wc.reloadIgnoringCache();
      else wc.reload();
    } catch { /* ignore */ }
  });

  // Hot path: chi cap nhat UI, khong ghi session (debounce chung 2s / stop-loading)
  const paint = () => broadcast({ saveSession: false });

  wc.on('did-start-loading', () => { tab.loading = true; paint(); });
  wc.on('did-stop-loading', () => {
    tab.loading = false;
    tab.restoring = false;
    tab.programmaticNav = false;
    sealAddressBarRoot(tab); // history=0 o goc — Back se dong tab, khong -1 ve blank
    syncNav(tab);
    syncServer(tab);
    broadcast(); // cho phep saveSession (debounced)
  });
  wc.on('did-finish-loading', () => {
    tab.restoring = false;
    tab.programmaticNav = false;
    sealAddressBarRoot(tab);
    syncNav(tab);
    syncServer(tab);
    paint();
  });
  // Chi main frame — iframe xong load khong can sync status bar
  wc.on('did-frame-finish-load', (_e, _http, _url, isMainFrame) => {
    if (isMainFrame) syncServer(tab);
  });

  /**
   * Ghi lich su cua tab.
   *
   * Khong chi goi trong did-navigate. Webview bao dom-ready (tuc la "tab
   * ready") TRUOC khi trang tai xong, nen listener nhieu khi gan:
   * did-navigate cua lan dieu huong DAU TIEN da no roi, khong ai nghe -
   * muc do "mo tab moi roi vao trang" bi mat luon, ke ca goi y o dia chi.
   * May cuc bo tai nhanh hon ca lan, sai so o dung khi sua tieu de.
   */
  const recordVisit = () => {
    if (tab.incognito) return;
    const url = tab.url;
    if (!/^(https?|file):/i.test(url || '')) return;
    const now = Date.now();
    // cung trang, cung tieu de, trong 5 giay -> bo qua. Khong co chac nhan
    // thi did-navigate + page-title-updated se ghi 2 lan, va "di lui" se
    // lam bay len lai muc vua xem.
    if (tab.lastVisitUrl === url && now - (tab.lastVisitAt || 0) < 5000
        && tab.lastVisitTitle === tab.title) return;
    tab.lastVisitUrl = url;
    tab.lastVisitAt = now;
    tab.lastVisitTitle = tab.title;
    db.addHistory(url, tab.title);
  };

  wc.on('page-title-updated', (_e, title) => {
    tab.title = title && title.trim() ? title.trim().slice(0, 120) : tab.url;
    recordVisit();
    paint();
  });
  wc.on('page-favicon-updated', (_e, icons) => {
    const icon = Array.isArray(icons) && icons.find((i) => typeof i === 'string' && i.startsWith('data:') && i.length < 300000);
    tab.favicon = icon || null;
    paint();
  });

  const onNavigate = (_e, url) => {
    // Back bi lot ve about:blank (history ao) -> dong tab, khong de trang moi + spinner
    if (isEmptyNavUrl(url) && tab.fromAddressBar && !tab.allowInPageBack && !tab.isStart) {
      tab.loading = false;
      closeToBrowserTab(tab);
      return;
    }
    tab.url = url;
    tab.isStart = url === HOME_PAGE;
    tab.reader = false;
    if (url === HOME_PAGE) {
      tab.title = 'Trang moi';
      tab.loading = false;
      tab.fromAddressBar = false;
      tab.allowInPageBack = false;
    }
    recordVisit();
    send('status', '');
    syncNav(tab);
    paint();
  };
  wc.on('did-navigate', onNavigate);
  wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
    if (!isMainFrame) return;
    // Khong set allowInPageBack: Google pushState se lam Back goBack ve blank + spinner
    onNavigate(null, url);
  });
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    tab.loading = false;
    tab.restoring = false;
    tab.programmaticNav = false;
    tab.url = url;
    paint();
    send('toast', `Khong tai duoc ${url} — ${desc}`);
  });

  // Debounce: hover/link trong PDF/trang nang khong spam IPC moi frame
  let statusUrlTimer = null;
  wc.on('update-target-url', (_e, url) => {
    if (statusUrlTimer) clearTimeout(statusUrlTimer);
    statusUrlTimer = setTimeout(() => {
      statusUrlTimer = null;
      send('status', url || '');
    }, 80);
  });
  wc.on('render-process-gone', (_e, details) => send('toast', `Tab ${tab.title} bi dong (${details.reason})`));
  wc.on('will-navigate', (event, url) => {
    if (!/^(https?|file|about):/i.test(url)) return event.preventDefault();
    // Chi click link that (khac origin/path goc) — khong tinh redirect sau loadURL
    if (tab.fromAddressBar && !tab.programmaticNav && !isEmptyNavUrl(url)) {
      try {
        const cur = tab.url && new URL(tab.url);
        const next = new URL(url);
        if (!cur || cur.origin !== next.origin || cur.pathname !== next.pathname) {
          tab.allowInPageBack = true;
        }
      } catch {
        tab.allowInPageBack = true;
      }
    }
    // Danh sach trang cho phep (kiosk.json -> "allowed").
    // Chan o TANG DIEU HUONG: o o dia chi chi chan nguoi go tay, con bam
    // link trong trang, nut quay lai hay redirect deu lot qua.
    if (KIOSK && !kiosk.isAllowed(KIOSK, url)) {
      event.preventDefault();
      goKioskHome(tab);
      return;
    }
    if (KIOSK && KIOSK.blockOmnibox && /^https?:/i.test(url)) {
      // cho phep quyet trang goc va duong dan noi bo cua no, chan trang khac
      const home = (tab.kioskHome || KIOSK.homepages[0] || '').replace(/\/$/, '');
      const sameSite = home && (url === home || url.startsWith(home + '/'));
      if (!sameSite) event.preventDefault();
    }
  });
  /**
   * target=_blank / window.open (Bing SERP, Google OAuth…):
   * - URL http(s) that → tab moi
   * - about:blank / rong → cho phep cua so an, doi URL that roi doi sang tab
   *   (deny + createTab(blank) se mat redirect → click "Google Sheets" khong di)
   */
  wc.setWindowOpenHandler(({ url }) => {
    if (KIOSK && KIOSK.blockNewTab) return { action: 'deny' };
    if (url && KIOSK && !kiosk.isAllowed(KIOSK, url)) return { action: 'deny' };
    if (url && /^(https?:|file:)/i.test(url)) {
      createTab({ url, active: true });
      return { action: 'deny' };
    }
    if (!url || /^about:blank/i.test(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          show: false,
          width: 0,
          height: 0,
          paintWhenInitiallyHidden: false,
        },
      };
    }
    return { action: 'deny' };
  });

  wc.on('did-create-window', (child) => {
    const adopt = (nextUrl) => {
      if (!nextUrl || !/^(https?:|file:)/i.test(nextUrl)) return false;
      if (KIOSK && !kiosk.isAllowed(KIOSK, nextUrl)) {
        try { child.close(); } catch { /* ignore */ }
        return true;
      }
      createTab({ url: nextUrl, active: true });
      try { child.close(); } catch { /* ignore */ }
      return true;
    };
    const childWc = child.webContents;
    childWc.on('will-navigate', (e, nextUrl) => {
      if (adopt(nextUrl)) e.preventDefault();
    });
    childWc.on('did-navigate', (_e, nextUrl) => { adopt(nextUrl); });
    childWc.on('did-finish-load', () => {
      try { adopt(childWc.getURL()); } catch { /* ignore */ }
    });
    setTimeout(() => {
      try {
        if (!child.isDestroyed()) child.close();
      } catch { /* ignore */ }
    }, 15000);
  });

  // Menu chuot phai tren trang: xem ma nguon + kiem tra phan tu
  wc.on('context-menu', (_e, params) => {
    if (KIOSK) return;
    const items = [];
    if (params.isEditable) {
      items.push(
        { role: 'undo', label: 'Hoan tac' },
        { role: 'redo', label: 'Lam lai' },
        { type: 'separator' },
        { role: 'cut', label: 'Cat' },
        { role: 'copy', label: 'Sao chep' },
        { role: 'paste', label: 'Dan' },
        { type: 'separator' },
      );
    } else if (params.selectionText) {
      items.push({ role: 'copy', label: 'Sao chep' }, { type: 'separator' });
    }
    if (params.linkURL) {
      items.push(
        { label: 'Mo link trong tab moi', click: () => createTab({ url: params.linkURL, active: true }) },
        { label: 'Sao chep dia chi link', click: () => clipboard.writeText(params.linkURL) },
        { type: 'separator' },
      );
    }
    if (params.srcURL && params.mediaType === 'image') {
      items.push(
        { label: 'Mo anh trong tab moi', click: () => createTab({ url: params.srcURL, active: true }) },
        { label: 'Sao chep dia chi anh', click: () => clipboard.writeText(params.srcURL) },
        { type: 'separator' },
      );
    }
    items.push(
      { label: 'Lui', enabled: wc.canGoBack(), click: () => wc.goBack() },
      { label: 'Tien', enabled: wc.canGoForward(), click: () => wc.goForward() },
      { label: 'Tai lai', click: () => wc.reload() },
      { type: 'separator' },
      { label: 'Xem ma nguon trang', accelerator: 'CmdOrCtrl+U', click: () => { viewSource(tab.id); } },
      { label: 'Kiem tra', click: () => inspectPageElement(tab.id, params.x, params.y) },
      { label: 'Developer Tools', accelerator: 'F12', click: () => togglePageDevTools(tab.id) },
    );
    Menu.buildFromTemplate(items).popup({ window: win });
  });

  // Trang dat tieu de TRONG KHI phan tich HTML, tuc la truoc dom-ready.
  // Neu listener chua kip gan, su kien da bay -> hoi lai trang thai hien tai.
  syncNow(wc, tab);
  // Cua so "lan dieu huong dau bi bo sot": doc lai xem trang gi da tai
  recordVisit();

  // Cu chi cham phai chay o TRONG trang (xem gesture.js). Main doc ket qua
  // qua kenh console-message - vi mot ly do bien: <webview> chuyen su kien
  // cham sang tien trinh cua trang, host khong nghe duoc.
  injectTouchGesture(wc, tab);
}

const GESTURE_SRC = fs.readFileSync(path.join(__dirname, 'gesture.js'), 'utf8');

function injectTouchGesture(wc, tab) {
  const run = () => {
    wc.executeJavaScript(GESTURE_SRC, true)
      .catch((err) => debugLog('inject gesture that bai:', String((err && err.message) || err)));
  };
  wc.on('dom-ready', run);
  wc.on('did-finish-load', () => {
    TLM.count('page.load');
    run();
  });
  // Trang tai rat nhanh (may chu cuc bo) co the da "dom-ready" xong TRUOC
  // khi ta kip gan listener - cung loai race lam tab mat tieu de. Phai chay
  // luon mot lan ngay bay gio. gesture.js tu chong inject trung (__novaTouch).
  run();
  wc.on('console-message', (...args) => {
    // Electron doi chu ky qua cac phien ban: ban cu truyen
    // (event, level, message, ...), ban moi truyen doi tuong co .message.
    const message = typeof args[0] === 'string' ? args[2] : (args[0] && args[0].message);
    if (typeof message !== 'string' || !message.startsWith('__NOVA__:')) return;
    const cmd = message.slice('__NOVA__:'.length);
    if (cmd === 'tab:next') cycleTab(1, false);
    else if (cmd === 'tab:prev') cycleTab(-1, false);
    else if (cmd === 'reload') {
      const t = tabs.get(tab.id);
      if (t && !t.internal && !t.asleep) wc.reload();
    }
  });
}

function syncNow(wc, tab) {
  const url = wc.getURL();
  if (url && url !== tab.url) {
    tab.url = url;
    tab.isStart = url === HOME_PAGE;
    if (url === HOME_PAGE) tab.title = 'Trang moi';
  }
  const title = wc.getTitle();
  if (title && title.trim()) tab.title = title.trim().slice(0, 120);
  syncNav(tab);
  syncServer(tab);
  broadcast({ saveSession: false });
}

function setActive(id) {
  const tab = tabs.get(id);
  if (!tab || !win) return;
  // Tab dang active (va khong ngu): khong broadcast lai.
  // Neu broadcast, renderTabs() thay DOM ngay trong luc mousedown nut X
  // -> su kien click khong bao gio toi, khong dong duoc tab.
  if (activeId === id && !tab.asleep) {
    tab.lastActive = Date.now();
    return;
  }
  if (activeId && activeId !== id) previousActiveId = activeId;
  activeId = id;
  tab.lastActive = Date.now();
  // bam vao tab dang ngu -> phai boi day no
  if (tab.asleep) wakeTab(tab);
  for (const t of tabs.values()) {
    const wc = wcOf(t);
    if (!wc || wc.isDestroyed()) continue;
    try {
      if (typeof wc.setBackgroundThrottling === 'function') {
        wc.setBackgroundThrottling(t.id !== activeId);
      }
    } catch { /* ignore */ }
  }
  broadcast();
}

/** Tinh lai tab da ngu: renderer se tao webview moi tu dia chi cu. */
function wakeTab(tab) {
  tab.asleep = false;
  tab.restoring = true;
  tab.loading = true;
  tab.wcId = null;
  // gui yeu cau dieu huong TRUOC, de renderer chua co webview (bo qua),
  // sau do state moi den va tao webview voi san url
  send('ui:action', { id: tab.id, url: tab.url, action: 'navigate' });
  broadcast();
}

function closeTab(id, opts = {}) {
  const tab = tabs.get(id);
  if (!tab) return;

  const keys = [...tabs.keys()];
  const position = keys.indexOf(id);
  const fallbackId = (opts.activateId && opts.activateId !== id && tabs.has(opts.activateId))
    ? opts.activateId
    : (keys[position + 1] || keys[position - 1] || null);

  // Chi ghi nho khi con tab khac, neu day la tab cuoi thi app thoat
  // va phien lam viec duoc khoi phuc san khi mo lai.
  if (tabs.size > 1 && tab.url) {
    // Tab xem ma nguon: mo lai ve trang goc (khong giu HTML trong stack).
    const reopenUrl = (tab.internal === 'nova://view-source' && tab.sourceOf)
      ? tab.sourceOf
      : tab.url;
    closedStack.push({
      url: reopenUrl,
      title: tab.title,
      pinned: tab.pinned,
      incognito: tab.incognito,
      position,
    });
    if (closedStack.length > 10) closedStack.shift();
  }

  // Khong goi wc.close() tren guest webview: de dang treo IPC (nhat la khi
  // DevTools dang mo). Chi tat DevTools; renderer se huy <webview> khi
  // broadcast xoa tab khoi state.
  const wc = wcOf(tab);
  tab.wcId = null;
  if (wc) {
    try { if (!wc.isDestroyed() && wc.isDevToolsOpened()) wc.closeDevTools(); } catch { /* ignore */ }
  }
  delete tab.sourceHtml;
  delete tab.sourceOf;
  delete tab.returnToId;
  tabs.delete(id);
  if (previousActiveId === id) previousActiveId = null;

  if (activeId === id) {
    activeId = null;
    if (fallbackId && tabs.has(fallbackId)) setActive(fallbackId);
    else createTab({ active: true });
  } else {
    broadcast();
  }
}

/** Giai phong RAM: chup anh man hinh roi huy webContents cua tab khong dung. */
async function sleepTab(id, quiet) {
  const tab = tabs.get(id);
  if (!tab || tab.asleep || tab.isStart || tabs.size < 2) return false;
  const wc = wcOf(tab);
  if (!wc) return false;

  try {
    const image = await wc.capturePage();
    tab.preview = image && !image.isEmpty() ? image.toDataURL() : null;
  } catch {
    tab.preview = null;
  }

  tab.asleep = true;
  tab.reader = false;
  tab.loading = false;
  tab.canGoBack = false;
  tab.canGoForward = false;
  tab.wcId = null;
  wc.close();

  broadcast();
  if (!quiet) send('toast', `Da ngu tab "${tab.title}" de giai phong RAM`);
  return true;
}

/**
 * @param {string} id
 * @param {string} rawInput
 * @param {{ fromAddressBar?: boolean }} [opts]
 *   fromAddressBar: Enter tu thanh dia chi / o trang moi — danh dau "trang goc".
 *   Tabs o duoi: Back o goc (het history) se dong tab nhu feature.
 */
function navigate(id, rawInput, opts = {}) {
  const tab = tabs.get(id) || tabs.get(activeId);
  if (!tab) return;
  const url = inputToUrl(rawInput);
  if (!url) return;

  if (KIOSK && KIOSK.blockOmnibox) {
    // khong cho ngoai mang ra ngoai danh sach trang, tranh loi tro ve trang loi
    const allowed = KIOSK.homepages.some((h) => url === h || url.startsWith(h.replace(/\/$/, '') + '/'));
    if (!allowed && /^https?:/i.test(url)) return;
  }

  // Tu trang moi (o tim / tile) cung la "goc" — Back dong tab nhu Enter thanh dia chi
  const asAddressRoot = !!(opts.fromAddressBar || tab.isStart)
    && !INTERNAL_PAGES[url] && url !== HOME_PAGE;

  if (asAddressRoot) {
    tab.fromAddressBar = true;
    tab.allowInPageBack = false;
    tab.programmaticNav = true;
    tab.navStack = [];
  } else if (opts.fromAddressBar) {
    tab.fromAddressBar = true;
    tab.allowInPageBack = false;
    tab.programmaticNav = true;
    tab.navStack = [];
  } else {
    // nho trang cu de nút Back lui duoc khi trang khong co lich su rieng
    if (tab.url && tab.url !== url) {
      if (!tab.navStack) tab.navStack = [];
      tab.navStack.push(tab.url);
      if (tab.navStack.length > 30) tab.navStack.shift();
    }
    tab.programmaticNav = true;
  }
  if (KIOSK) tab.kioskHome = url;

  tab.url = url;
  tab.internal = INTERNAL_PAGES[url] ? url : null;
  tab.isStart = url === HOME_PAGE;
  tab.reader = false;
  tab.asleep = false;
  tab.restoring = !tab.internal;
  tab.loading = !tab.internal;
  if (tab.isStart) {
    tab.fromAddressBar = false;
    tab.allowInPageBack = false;
  }
  if (tab.internal) {
    tab.title = INTERNAL_PAGES[tab.internal].title;
    tab.favicon = null;
    // nova://* khong phai goc thanh dia chi
    if (!opts.fromAddressBar) tab.fromAddressBar = false;
  }
  // roi trang xem ma nguon -> giai phong RAM
  if (url !== 'nova://view-source') {
    delete tab.sourceHtml;
    delete tab.sourceOf;
  }

  send('ui:action', { id: tab.id, url, action: 'navigate' });
  broadcast();
}

function toggleReader(id) {
  const tab = tabs.get(id) || tabs.get(activeId);
  if (!tab || tab.isStart) return false;
  const wc = wcOf(tab);
  if (!wc) return false;
  reader.toggle(wc, !tab.reader).then(() => {
    tab.reader = !tab.reader;
    broadcast();
    send('toast', tab.reader ? 'Da bat che do doc' : 'Da thoat che do doc');
  });
  return true;
}

/** Lay ma nguon trang: uu tien tai lai qua session (nguon goc), fallback DOM hien tai. */
async function fetchPageSource(tab) {
  const wc = wcOf(tab);
  const url = tab && tab.url;
  if (!wc || !url || !/^(https?|file):/i.test(url)) return null;

  try {
    const ses = wc.session;
    if (ses && typeof ses.fetch === 'function') {
      const res = await ses.fetch(url);
      if (res && res.ok) {
        const text = await res.text();
        if (typeof text === 'string') return text;
      }
    }
  } catch (err) {
    debugLog('fetchPageSource net', String((err && err.message) || err));
  }

  try {
    return await wc.executeJavaScript(
      '(function(){try{return new XMLSerializer().serializeToString(document)}catch(e){return document.documentElement.outerHTML}})()',
      true,
    );
  } catch (err) {
    debugLog('fetchPageSource dom', String((err && err.message) || err));
    return null;
  }
}

/**
 * Xem ma nguon TRONG CUNG TAB (khong mo tab moi).
 * Back -> tra lai dung trang dang xem (sourceOf).
 */
async function viewSource(id) {
  const tab = tabs.get(id) || tabs.get(activeId);
  if (!tab || tab.isStart || tab.internal || tab.asleep) {
    send('toast', 'Khong co ma nguon de xem');
    return null;
  }
  send('toast', 'Dang lay ma nguon…');
  const html = await fetchPageSource(tab);
  if (html == null) {
    send('toast', 'Khong lay duoc ma nguon');
    return null;
  }
  const capped = html.length > SOURCE_MAX
    ? html.slice(0, SOURCE_MAX) + '\n<!-- truncated -->'
    : html;

  const pageUrl = tab.url;
  // Giu URL goc de Back quay lai (khong mo tab moi)
  if (!tab.navStack) tab.navStack = [];
  tab.navStack.push(pageUrl);
  if (tab.navStack.length > 30) tab.navStack.shift();

  tab.sourceHtml = capped;
  tab.sourceOf = pageUrl;
  tab.url = 'nova://view-source';
  tab.internal = 'nova://view-source';
  tab.isStart = false;
  tab.reader = false;
  tab.asleep = false;
  tab.restoring = false;
  tab.loading = false;
  tab.wcId = null; // renderer se drop webview, hien trang noi bo
  tab.title = 'view-source:' + pageUrl;
  tab.favicon = null;

  send('ui:action', { id: tab.id, url: 'nova://view-source', action: 'navigate' });
  broadcast();
  return tab.id;
}

/** Tab trinh duyet (khong phai nova:// feature). */
function isBrowserTab(t) {
  return !!t && !t.internal;
}

/**
 * Back tren trang feature/system:
 * - view-source (cung tab): tra lai sourceOf / navStack -> dung trang dang xem
 * - feature mo tab rieng: dong tab system, ve tab trinh duyet
 */
function backFromFeature(tab) {
  if (!tab || !tab.internal) return false;

  // Uu tien: quay lai trang web trong CUNG tab (view-source / extensions tai cho)
  const backUrl = (tab.internal === 'nova://view-source' && tab.sourceOf)
    ? tab.sourceOf
    : (tab.navStack && tab.navStack.length ? tab.navStack.pop() : null);

  if (backUrl && !INTERNAL_PAGES[backUrl]) {
    // pop sourceOf khoi navStack neu trung (tranh Back 2 lan)
    if (tab.navStack && tab.navStack.length && tab.navStack[tab.navStack.length - 1] === backUrl) {
      tab.navStack.pop();
    }
    delete tab.sourceHtml;
    delete tab.sourceOf;
    delete tab.returnToId;
    tab.url = backUrl;
    tab.internal = null;
    tab.isStart = backUrl === HOME_PAGE;
    tab.restoring = true;
    tab.loading = true;
    tab.title = prettyHostTitle(backUrl);
    send('ui:action', { id: tab.id, url: backUrl, action: 'navigate' });
    broadcast();
    return true;
  }

  if (backUrl && INTERNAL_PAGES[backUrl]) {
    tab.url = backUrl;
    tab.internal = backUrl;
    tab.isStart = false;
    tab.restoring = false;
    tab.loading = false;
    tab.title = INTERNAL_PAGES[backUrl].title;
    delete tab.sourceHtml;
    delete tab.sourceOf;
    delete tab.returnToId;
    send('ui:action', { id: tab.id, url: backUrl, action: 'navigate' });
    broadcast();
    return true;
  }

  // Feature mo bang tab rieng: dong tab, ve tab trinh duyet
  if (tab.returnToId && tabs.has(tab.returnToId) && isBrowserTab(tabs.get(tab.returnToId))) {
    closeTab(tab.id, { activateId: tab.returnToId });
    return true;
  }
  return closeToBrowserTab(tab);
}

function prettyHostTitle(url) {
  try {
    const u = new URL(url);
    return u.hostname || url;
  } catch {
    return url || 'Trang moi';
  }
}

/** Mo / dong DevTools cua trang trong webview (khong phai cua giao dien). */
function togglePageDevTools(id) {
  const tab = tabs.get(id) || tabs.get(activeId);
  const wc = wcOf(tab);
  if (!wc) {
    send('toast', 'Khong mo DevTools cho tab nay');
    return false;
  }
  if (wc.isDevToolsOpened()) wc.closeDevTools();
  else wc.openDevTools({ mode: 'bottom' });
  return true;
}

/** Mo DevTools va inspect tai toa do trong trang. */
function inspectPageElement(id, x, y) {
  const tab = tabs.get(id) || tabs.get(activeId);
  const wc = wcOf(tab);
  if (!wc) return false;
  const px = Math.round(Number(x) || 0);
  const py = Math.round(Number(y) || 0);
  wc.inspectElement(px, py);
  if (!wc.isDevToolsOpened()) wc.openDevTools({ mode: 'bottom' });
  return true;
}

/** Ngủ tab khong hoat dong khi cua so khong duoc focus. */
function startAutoSleep() {
  clearInterval(sleepTimer);
  sleepTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !db) return;
    const settings = db.getSettings();
    if (!settings.sleepTabs || win.isFocused() || tabs.size < 2) return;
    const deadline = Date.now() - Math.max(1, settings.sleepAfterMin || 10) * 60000;
    for (const tab of tabs.values()) {
      if (tab.id === activeId || tab.asleep || tab.isStart || tab.loading) continue;
      if ((tab.lastActive || 0) < deadline) sleepTab(tab.id, true);
    }
  }, 60000);
}

function collectAllGarbage() {
  for (const tab of tabs.values()) {
    const wc = wcOf(tab);
    if (wc && tab.id !== activeId) optimize.collectGarbage(wc);
  }
  send('toast', 'Da giai phong bo dem cho cac tab nen');
}

// ---------------------------------------------------------------------------
// tai ve
// ---------------------------------------------------------------------------

/**
 * TAI NEN: dong cua so nhung app van chay de phien tai ve chay tiep.
 *
 * Mac dinh trinh duyet Windows la thoat luon. O day, neu con muc dang tai,
 * app lui ve tray va bao nguoi dung khi xong. Tat qua cai dat
 * "keepDownloadingOnClose".
 */

/** @type {Tray|null} */
let tray = null;

function trayImage() {
  const p = path.join(__dirname, 'build', 'icon.png');
  try {
    if (fs.existsSync(p)) return nativeImage.createFromPath(p).resize({ width: 16, height: 16 });
  } catch { /* ignore */ }
  return nativeImage.createEmpty();
}

function showTray() {
  if (tray) return;
  try {
    tray = new Tray(trayImage());
    tray.setToolTip('Nova Browser');
    refreshTray();
    tray.on('click', openWindowFromTray);
  } catch (err) {
    debugLog('khong tao duoc tray:', err.message);
    tray = null;
  }
}

function hideTray() {
  if (!tray) return;
  try { tray.destroy(); } catch { /* ignore */ }
  tray = null;
}

function refreshTray() {
  if (!tray) return;
  const n = dlActiveCount();
  const dang = dlList().filter((d) => d.state === 'downloading').slice(0, 5);
  tray.setToolTip(n ? 'Nova Browser - dang tai ' + n + ' muc' : 'Nova Browser');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: n ? 'Dang tai ' + n + ' muc' : 'Khong co tai ve nao dang chay', enabled: false },
    ...dang.map((d) => ({ label: '  ' + d.filename, enabled: false })),
    { type: 'separator' },
    { label: 'Mo Nova Browser', click: openWindowFromTray },
    { label: 'Xem tai ve', click: openDownloadsFromTray },
    { type: 'separator' },
    { label: 'Thoat', click: () => app.quit() },
  ]));
}

function openWindowFromTray() {
  hideTray();
  const list = BrowserWindow.getAllWindows();
  if (!list.length) createWindow();
  else {
    const w = list[0];
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
  }
}

function openDownloadsFromTray() {
  openWindowFromTray();
  setTimeout(() => send('open-internal', { url: 'nova://downloads' }), 600);
}

/** Dua ve trang chu cua kiosk (dung khi bi chan hoac het gio). */
function goKioskHome(tab) {
  if (!tab) return;
  const home = tab.kioskHome || (KIOSK && KIOSK.homepages[0]) || HOME_PAGE;
  if (tab.url === home) return;
  debugLog('kiosk: dua ve trang chu', home);
  navigate(tab.id, home);
}

/**
 * Tu ve trang chu khi khong ai dung may.
 *
 * May quầy chay ca ngay: khach cua hang truoc do cham dung gi o man hinh.
 * Sau gio quy dinh, dua ve trang chu cho no khong loang.
 */
let lastActivity = Date.now();
let idleTimer = null;

function startIdleReset() {
  if (idleTimer || !KIOSK || !KIOSK.idleResetMinutes) return;
  const gio = KIOSK.idleResetMinutes * 60000;
  idleTimer = setInterval(() => {
    if (Date.now() - lastActivity < gio) return;
    debugLog('kiosk: het gio, dua ve trang chu');
    const t = tabs.get(activeId);
    if (t) goKioskHome(t);
    lastActivity = Date.now(); // dem lai mot vong, tranh vong lap lien tuc
  }, 30000);
}

/**
 * CAP NHAT TU DONG (OTA)
 *
 * Cai 50 may quay thi khong the moi may mot. App tu hoi tai ban moi,
 * tu cap nhat khi thoat.
 *
 * CHI CHAY O BAN DA DONG GOI. Chay `npm start` thi khong co file
 * app-update.yml nen autoUpdater nem loi ngay - nen phai kiem app.isPackaged.
 */

const UPDATE_STATE = { status: 'idle', version: '', percent: 0, error: '' };

function setUpdateState(patch) {
  Object.assign(UPDATE_STATE, patch);
  send('update-status', { ...UPDATE_STATE });
}

function autoUpdateAllowed() {
  try {
    return !app.isPackaged || db.getSettings().autoUpdate !== false;
  } catch {
    return false;
  }
}

async function startAutoUpdater() {
  if (!app.isPackaged) {
    setUpdateState({ status: 'dev', error: 'ban chay \'npm start\' - ban nay khong tu cap nhat' });
    return;
  }
  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (err) {
    setUpdateState({ status: 'error', error: 'thieu electron-updater: ' + err.message });
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => setUpdateState({ status: 'checking', error: '' }));
  autoUpdater.on('update-available', (i) => setUpdateState({ status: 'downloading', version: i.version }));
  autoUpdater.on('update-not-available', (i) => setUpdateState({ status: 'current', version: i && i.version }));
  autoUpdater.on('download-progress', (p) =>
    setUpdateState({ status: 'downloading', percent: Math.round(p.percent), version: p.version }));
  autoUpdater.on('update-downloaded', (i) => {
    setUpdateState({ status: 'ready', version: i.version });
    send('toast', 'Da tai ban cap nhat ' + i.version + ' - thoat app de cai');
  });
  autoUpdater.on('error', (err) => {
    const msg = String((err && err.message) || err);
    setUpdateState({ status: 'error', error: msg });
    debugLog('autoUpdater loi:', msg);
  });

  if (autoUpdateAllowed()) {
    try { await autoUpdater.checkForUpdates(); } catch { /* loi da qua event */ }
  }
}

function installUpdateNow() {
  if (!app.isPackaged) {
    send('toast', 'Ban dang chay `npm start`, khong the tu cai');
    return false;
  }
  try {
    const { autoUpdater } = require('electron-updater');
    setUpdateState({ status: 'installing' });
    autoUpdater.quitAndInstall();
    return true;
  } catch (err) {
    setUpdateState({ status: 'error', error: err.message });
    return false;
  }
}

/**
 * QUAN LY TAI VE
 *
 * Mot ban sao "chi dung IDM": Electron/Chromium tai mot ket noi duy nhat, khong
 * chia duoc file ra nhieu phan. Phien ban nay lam dung cai gi lam duoc:
 *   - giu lich su tai ve (200 muc moi nhat) trong nova-store.json
 *   - do toc do thuc te bang cach mau byte theo thoi gian
 *   - tam dung / tiep tuc / huy / thu lai / xoa
 *   - hang doi: dan danh sach URL, gioi han so tai song song
 */

const DL_ACTIVE_MAX = 5;        // so tai chay dong thoi toi da
const DL_KEEP = 200;            // so muc giu trong lich su
const DL_TICK_MS = 700;         // chu ky do toc do

/** id -> ban ghi (co item neu dang chay) */
const dlRecords = new Map();
/** URL -> id, dung de lien ket yeu cau tao voi muc se sinh ra tu no */
const dlPending = new Map();
let dlSeq = 0;
let dlTimer = null;
/** hang doi: cac URL cho den khi nao co cho trong */
const dlQueue = [];

function dlLimit() {
  const n = db && db.getSettings ? db.getSettings().maxDownloads : 0;
  return Number.isFinite(n) && n > 0 ? Math.min(20, Math.max(1, Math.round(n))) : DL_ACTIVE_MAX;
}

function dlPublic(rec) {
  return {
    id: rec.id,
    url: rec.url,
    filename: rec.filename,
    received: rec.received,
    total: rec.total,
    speed: rec.speed || 0,
    state: rec.state,
    savePath: rec.savePath,
    mime: rec.mime || '',
    kind: rec.kind || '',
    addedAt: rec.addedAt,
    doneAt: rec.doneAt || 0,
    error: rec.error || '',
  };
}

function dlList() {
  return [...dlRecords.values()]
    .sort((a, b) => b.addedAt - a.addedAt)
    .map(dlPublic);
}

/** So tai dang chay (khong tinh hang doi). */
function dlActiveCount() {
  let n = 0;
  for (const rec of dlRecords.values()) if (rec.state === 'downloading') n++;
  return n;
}

function dlPersist() {
  if (!db) return;
  try { db.saveDownloads(dlList().slice(0, DL_KEEP)); } catch { /* ignore */ }
}

function dlPush(rec) {
  dlRecords.set(rec.id, rec);
  if (dlRecords.size > DL_KEEP) {
    // bo nhung muc da ket thuc cuoi cung truoc
    for (const [id, r] of dlRecords) {
      if (dlRecords.size <= DL_KEEP) break;
      if (r.state === 'completed' || r.state === 'cancelled') dlRecords.delete(id);
    }
  }
  send('download', dlPublic(rec));
}

function dlSample(item) {
  const rec = dlRecords.get(item.__novaId);
  if (!rec) return;
  const received = item.getReceivedBytes();
  const now = Date.now();
  const dt = (now - rec.lastAt) / 1000;
  if (dt > 0) rec.speed = Math.max(0, Math.round((received - rec.received) / dt));
  rec.received = received;
  rec.total = item.getTotalBytes();
  rec.lastAt = now;
  send('download', dlPublic(rec));
}

function dlStartTimer() {
  if (dlTimer) return;
  dlTimer = setInterval(() => {
    for (const rec of dlRecords.values()) {
      if (rec.state === 'downloading' && rec.item) dlSample(rec.item);
    }
    dlPump();
  }, DL_TICK_MS);
}

/** Bat dau cac muc dang cho khi du so slot. */
function dlPump() {
  while (dlQueue.length && dlActiveCount() < dlLimit()) {
    const next = dlQueue.shift();
    try {
      dlPending.set(next.url, { filename: next.filename });
      session.defaultSession.downloadURL(next.url);
    } catch {
      dlPending.delete(next.url);
    }
  }
}

function watchDownload(item) {
  // Kiosk: chan ca khi nguoi dung bam link tai ve trong trang.
  // Chi khoa o dlStart() la CHUA DU - duong vao chinh la bam link.
  if (KIOSK && KIOSK.blockDownloads) {
    try { item.cancel(); } catch { /* ignore */ }
    send('toast', 'Che do kiosk: khong tai xuong duoc');
    debugLog('kiosk: da chan tai xuong', item.getURL());
    return;
  }

  // Plugin (vd PDF Viewer) co the nuot download → mo trong tab
  for (const fn of downloadInterceptors.slice()) {
    try {
      if (fn(item)) return;
    } catch (err) {
      debugLog('download interceptor', String(err));
    }
  }

  // will-download cho biet URL; dung no de lien voi yeu cau tao tu phia ta
  const wanted = dlPending.get(item.getURL()) || null;
  dlPending.delete(item.getURL());

  const id = 'dl_' + ++dlSeq;
  item.__novaId = id;

  // PHAI CHI DINH NOI LUU. Neu de trong, getSavePath() tra ve chuoi rong,
  // Chromium nhan du byte nhung khong bao gio phat 'done' voi trang thai
  // 'completed' - muc ket thuc bi treo oi 'downloading' mai.
  try {
    if (!item.getSavePath()) {
      const dir = session.defaultSession.getPredefinedDownloadPath
        ? session.defaultSession.getPredefinedDownloadPath()
        : app.getPath('downloads') || app.getPath('home');
      const raw = item.getFilename() || 'download';
      let full = path.join(dir, raw);
      let i = 1;
      while (fs.existsSync(full)) {
        const ext = path.extname(raw);
        full = path.join(dir, `${path.basename(raw, ext)} (${i++})${ext}`);
      }
      item.setSavePath(full);
    }
  } catch (err) {
    debugLog('dl setSavePath that bai:', err.message);
  }

  const kind = (() => {
    const e = String(item.getFilename() || (wanted && wanted.filename) || '').split('.').pop().toLowerCase();
    if (['xlsx', 'xls', 'xlsm', 'ods', 'csv', 'tsv', 'xlsb', 'xltx', 'numbers'].includes(e)) return 'spreadsheet';
    const m = String(item.getMimeType() || '').toLowerCase();
    if (m.includes('spreadsheet') || m.includes('excel') || m.includes('sheet') || m === 'text/csv') return 'spreadsheet';
    if (['doc', 'docx', 'odt', 'rtf', 'word'].includes(e)) {
      const mw = m;
      if (mw.includes('msword') || mw.includes('officedocument') || mw.includes('word') || mw.includes('mspowerpoint') === false && mw.includes('word')) return 'document';
      if (['doc', 'docx', 'odt', 'rtf', 'word'].includes(e)) return 'document';
    }
    return '';
  })();

  const rec = {
    id,
    item,
    url: item.getURL(),
    filename: item.getFilename() || (wanted && wanted.filename) || 'download',
    received: 0,
    total: item.getTotalBytes(),
    speed: 0,
    state: item.isPaused() ? 'paused' : 'downloading',
    savePath: item.getSavePath(),
    mime: item.getMimeType(),
    kind,
    addedAt: Date.now(),
    lastAt: Date.now(),
    doneAt: 0,
    error: '',
  };
  dlPush(rec);
  dlStartTimer();
  refreshTray();
  send('toast', 'Dang tai xuong: ' + rec.filename);

  item.on('updated', (_e, state) => {
    if (state === 'interrupted') return;
    if (process.env.NOVA_DBG_DL) {
      debugLog('dl upd', id, state, item.getReceivedBytes() + '/' + item.getTotalBytes(),
        'save=' + item.getSavePath());
    }
    dlSample(item);
  });

  item.once('done', (_e, state) => {
    if (process.env.NOVA_DBG_DL) debugLog('dl done', id, state, item.getFilename());
    const r = dlRecords.get(id);
    if (r) {
      r.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'failed';
      r.doneAt = Date.now();
      r.received = item.getReceivedBytes();
      r.total = item.getTotalBytes();
      r.speed = 0;
      r.error = state === 'completed' ? '' : (item.getLastError() || '');
      r.savePath = item.getSavePath();
      send('download', dlPublic(r));
      send('toast', r.state === 'completed'
        ? 'Da tai xuong xong: ' + r.filename
        : (r.state === 'cancelled' ? 'Da huy tai xuong' : 'Tai xuong that bai: ' + r.filename));
      dlPersist();
    }
    rec.item = null;
    refreshTray();
    // Het muc dang chay trong khi app dang nup trong tray: bao nguoi dung
    if (tray && dlActiveCount() === 0) {
      const xong = r && r.state === 'completed';
      if (Notification.isSupported()) {
        try {
          new Notification({
            title: 'Nova Browser',
            body: xong ? 'Da tai xong: ' + r.filename : 'Tai ve da ket thuc',
            icon: trayImage(),
          }).show();
        } catch { /* ignore */ }
      }
    }
    dlPump();
  });
}

/** Bat dau tai mot danh sach URL (dung cho hang doi va danh sach nguoi dung). */
function dlStart(urls) {
  if (KIOSK && KIOSK.blockDownloads) {
    send('toast', 'Che do kiosk: khong tai xuong duoc');
    return [];
  }
  const started = [];
  for (const u of urls) {
    const url = String(u).trim();
    if (!/^https?:/i.test(url)) continue;
    if (dlPending.has(url)) continue;
    started.push(url);
    dlQueue.push({ url });
  }
  dlPump();
  return started;
}

function dlAction(id, action) {
  const rec = dlRecords.get(id);
  if (!rec) return false;
  const item = rec.item;

  switch (action) {
    case 'pause':
      if (item && rec.state === 'downloading') { item.pause(); rec.state = 'paused'; send('download', dlPublic(rec)); }
      return true;
    case 'resume':
      if (item && rec.state !== 'downloading') { item.resume(); rec.state = 'downloading'; send('download', dlPublic(rec)); }
      return true;
    case 'cancel':
      if (item) { item.cancel(); return true; }
      rec.state = 'cancelled';
      rec.doneAt = Date.now();
      send('download', dlPublic(rec));
      dlPersist();
      return true;
    case 'retry': {
      if (rec.state === 'downloading' || rec.state === 'paused') return true;
      const url = rec.url;
      const idx = [...dlRecords.keys()].indexOf(id);
      dlRecords.delete(id);
      dlPush({ ...rec, id, state: 'queued', addedAt: Date.now(), received: 0, speed: 0, item: null });
      dlStart([url]);
      void idx;
      return true;
    }
    case 'open':
      if (rec.savePath) { shell.openPath(rec.savePath); return true; }
      return false;
    case 'show':
      if (rec.savePath) { shell.showItemInFolder(rec.savePath); return true; }
      return false;
    case 'remove':
      if (rec.item) return false;
      dlRecords.delete(id);
      send('download-remove', { id });
      dlPersist();
      return true;
    default:
      return false;
  }
}

function dlClear(which, all) {
  if (all) {
    dlRecords.clear();
    if (db) db.clearDownloads(true);
    send('downloads-cleared', { all: true });
    return true;
  }
  for (const [id, rec] of [...dlRecords]) {
    if (rec.state !== 'completed' && rec.state !== 'cancelled') continue;
    dlRecords.delete(id);
    send('download-remove', { id });
  }
  if (db) db.clearDownloads(false);
  send('downloads-cleared', { all: false });
  return true;
}

/** Tai lai cac muc chua xong tu phien truoc: danh dau la "bi gian doan". */
function dlRestore() {
  if (!db) return;
  for (const d of db.getDownloads()) {
    if (!d || !d.id) continue;
    if (d.state === 'downloading' || d.state === 'queued') {
      dlRecords.set(d.id, { ...d, item: null, speed: 0, state: 'interrupted' });
    } else {
      dlRecords.set(d.id, { ...d, item: null, speed: 0 });
    }
  }
}

// ---------------------------------------------------------------------------
// window
// ---------------------------------------------------------------------------

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 520,
    minHeight: 360,
    show: false,
    backgroundColor: '#12141a',
    title: 'Nova Browser',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // false: UI + webview khong bi Chromium giam FPS khi keo/cuon (occlusion sai)
      backgroundThrottling: false,
      webviewTag: true, // bat webview de trang web ve chung lop DOM voi giao dien
    },
  });

  // --- che do kiosk: an taskbar, bo menu, chan phim tat ---
  if (KIOSK) {
    win.kiosk = true;
    win.setMenuBarVisibility(false);
    // setWindowMenu() da bi go khoi Electron 44. Loi nay nem ra giua
    // createWindow, khien 'ready-to-show' khong duoc gan -> cua so khong
    // bao gio hien, che do kiosk chet ngay khi khoi dong.
    if (typeof win.removeMenu === 'function') win.removeMenu();
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (KIOSK.blockMenu && (input.key === 'F5' || input.control)) event.preventDefault();
    });
  }

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // bat moi loi cua giao dien
  win.webContents.on('console-message', (...args) => {
    const e = args[0];
    if (e && typeof e === 'object' && 'message' in e) {
      debugLog('UI:', e.level, e.message, e.sourceId + ':' + e.lineNumber);
    } else {
      debugLog('UI:', args.slice(1).join(' '));
    }
  });
  win.webContents.on('preload-error', (_e, file, error) => debugLog('PRELOAD LOI:', file, String(error)));
  win.webContents.on('did-fail-load', (_e, code, desc, url) => debugLog('UI LOI TAI:', code, desc, url));
  // webview tu cho phep nhieu theo doi -> khoa lai
  win.webContents.on('will-attach-webview', (event, prefs) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.plugins = true; // PDF viewer Chromium
  });

  win.once('ready-to-show', () => {
    debugLog('window shown');
    win.show();
    restoreSession();
    setTimeout(() => debugLog('tabs:', [...tabs.keys()].join(','), '| active:', String(activeId)), 1200);
  });

  win.on('close', () => {
    hideTray();
    saveSession();
    if (db) db.flush();
  });
  win.on('closed', () => { win = null; });

  win.webContents.on('did-finish-load', () => {
    send('focus-url');
    // chot chan: neu renderer bo loi dom-ready, main yeu cau gan lai
    setTimeout(() => send('rebind-tabs'), 1500);
    setTimeout(() => send('rebind-tabs'), 5000);
  });
}

function restoreSession() {
  restoring = true;
  try {
    const saved = db.getSession();
    const restoredIds = [];

    if (db.getSettings().restoreSession && Array.isArray(saved.tabs) && !KIOSK) {
      for (const item of saved.tabs.slice(0, 12)) {
        if (!item || !item.url) continue;
        restoredIds.push(createTab({ url: item.url, active: false }).id);
      }
    }

    createTab({ url: db.getSettings().homepage || HOME_PAGE, active: true });

    if (!restoredIds.length) return;

    // Id tab cap moi moi lan mo app — dung index/url, khong dung activeId cu.
    let wanted = restoredIds[0];
    if (typeof saved.activeIndex === 'number'
        && saved.activeIndex >= 0
        && saved.activeIndex < restoredIds.length) {
      wanted = restoredIds[saved.activeIndex];
    } else if (typeof saved.activeUrl === 'string') {
      const byUrl = restoredIds.find((id) => {
        const t = tabs.get(id);
        return t && t.url === saved.activeUrl;
      });
      if (byUrl) wanted = byUrl;
    }
    setActive(wanted);
    send('toast', `Da khoi phuc ${restoredIds.length} tab`);
  } finally {
    restoring = false;
    broadcast();
  }
}

// ---------------------------------------------------------------------------
// menu
// ---------------------------------------------------------------------------

function act(action) {
  send('ui:action', { action });
}

function buildMenu() {
  const template = [
    ...(IS_MAC ? [{ role: 'appMenu' }] : []),
    {
      label: 'Tep',
      submenu: [
        { label: 'Tab moi', accelerator: 'CmdOrCtrl+T', click: () => createTab({ active: true }) },
        { label: 'Tab an danh moi', accelerator: 'CmdOrCtrl+Shift+N', click: () => createTab({ active: true, incognito: true }) },
        { label: 'Ghim / bo ghim tab', accelerator: 'CmdOrCtrl+Shift+P', click: () => { const t = tabs.get(activeId); if (t) pinTab(t.id, !t.pinned); } },
        { label: 'Mo tep...', accelerator: 'CmdOrCtrl+O', click: openFileDialog },
        { label: 'Dong tab', accelerator: 'CmdOrCtrl+W', click: () => closeTab(activeId) },
        { label: 'Khoi phuc tab da dong', accelerator: 'CmdOrCtrl+Shift+T', click: reopenClosedTab },
        { type: 'separator' },
        IS_MAC ? { role: 'close' } : { role: 'quit', label: 'Thoat' },
      ],
    },
    {
      label: 'Chinh sua',
      submenu: [
        { label: 'Vao thanh dia chi', accelerator: 'CmdOrCtrl+L', click: () => send('focus-url') },
        { label: 'Tim trong trang', accelerator: 'CmdOrCtrl+F', click: () => send('focus-find') },
        { type: 'separator' },
        { role: 'undo', label: 'Hoan tac' },
        { role: 'redo', label: 'Lam lai' },
        { type: 'separator' },
        { role: 'cut', label: 'Cat' },
        { role: 'copy', label: 'Sao chep' },
        { role: 'paste', label: 'Danh' },
        { role: 'selectAll', label: 'Chon tat ca' },
      ],
    },
    {
      label: 'Yeu thich',
      submenu: [
        {
          label: 'Danh dau trang nay',
          accelerator: 'CmdOrCtrl+D',
          click: () => {
            const t = tabs.get(activeId);
            if (!t) return;
            const added = db.toggleBookmark(t.url, t.title);
            send('toast', added ? 'Da them vao yeu thich' : 'Da bo khoi yeu thich');
            broadcast();
          },
        },
        { label: 'Hien thi yeu thich', accelerator: 'CmdOrCtrl+Shift+B', click: () => send('toggle-bookmarks') },
        { label: 'Tai ve', accelerator: 'CmdOrCtrl+Shift+J', click: () => {
          const t = tabs.get(activeId);
          if (t) send('ui:action', { id: t.id, url: 'nova://downloads', action: 'navigate' });
          else createTab({ url: 'nova://downloads', active: true });
        } },
        { label: 'Nhap tu Edge/Chrome...', click: () => send('open-import') },
        { label: 'Xoa lich su', click: () => { db.clearHistory(); send('toast', 'Da xoa lich su'); broadcast(); } },
      ],
    },
    {
      label: 'Dieu huong',
      submenu: [
        { label: 'Lui', accelerator: 'Alt+Left', click: () => act('back') },
        { label: 'Tien', accelerator: 'Alt+Right', click: () => act('forward') },
        { label: 'Tab truoc', accelerator: 'Ctrl+Shift+Tab', click: () => cycleTab(-1) },
        { label: 'Tab sau', accelerator: 'Ctrl+Tab', click: () => cycleTab(1) },
        { label: 'Tai lai', accelerator: 'CmdOrCtrl+R', click: () => act('reload') },
        { label: 'Tai lai', accelerator: 'F5', visible: false, click: () => act('reload') },
        { label: 'Dung tai lai', click: () => act('stop') },
        { label: 'Tai lai manh', accelerator: 'CmdOrCtrl+Shift+R', click: () => act('hardReload') },
      ],
    },
    {
      label: 'Hieu nang',
      submenu: [
        {
          label: 'Tu ngu tab khong dung',
          type: 'checkbox',
          checked: !!db.getSettings().sleepTabs,
          click: (item) => {
            db.setSettings({ sleepTabs: item.checked });
            send('toast', item.checked ? 'Da bat tu ngu tab' : 'Da tat tu ngu tab');
          },
        },
        { label: 'Ngau tab hien tai', accelerator: 'CmdOrCtrl+Shift+S', click: () => sleepTab(activeId) },
        { label: 'Boi day tat ca tab', accelerator: 'CmdOrCtrl+Shift+U', click: () => { for (const t of [...tabs.values()]) if (t.id !== activeId) sleepTab(t.id, true); send('toast', 'Da nghi toan bo tab nen'); } },
        { type: 'separator' },
        { label: 'Giai phong bo dem', click: collectAllGarbage },
        { label: 'Xoa cache dem', click: () => { session.defaultSession.clearCache(); send('toast', 'Da xoa cache dem'); } },
        { type: 'separator' },
        { label: 'So tien trinh dang chay', click: showProcessStats },
      ],
    },
    {
      label: 'Xem',
      submenu: [
        { label: 'Che do doc', accelerator: 'CmdOrCtrl+Shift+D', click: () => toggleReader(activeId) },
        { label: 'Xem ma nguon trang', accelerator: 'CmdOrCtrl+U', click: () => { viewSource(activeId); } },
        { type: 'separator' },
        { role: 'zoomIn', label: 'Phong to' },
        { role: 'zoomOut', label: 'Thu nho' },
        { role: 'resetZoom', label: 'Khoi phuc zoom' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Toan man hinh' },
        { label: 'Developer Tools (trang)', accelerator: 'F12', click: () => togglePageDevTools(activeId) },
        { label: 'Developer Tools (trang)', accelerator: 'CmdOrCtrl+Shift+I', visible: false, click: () => togglePageDevTools(activeId) },
        { label: 'Developer Tools (giao dien)', accelerator: 'CmdOrCtrl+Alt+Shift+I', click: () => {
          if (win && !win.isDestroyed()) win.webContents.toggleDevTools();
        } },
      ],
    },
    {
      label: 'Cua so',
      submenu: [
        { role: 'minimize', label: 'Thu nho' },
        { role: 'zoom', label: 'Phong to' },
        { type: 'separator' },
        { label: 'Dong cua so', accelerator: 'CmdOrCtrl+Shift+W', click: () => win && win.close() },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function showProcessStats() {
  let total = 0;
  const lines = [];
  for (const tab of tabs.values()) {
    const wc = wcOf(tab);
    if (!wc) continue;
    try {
      const info = await wc.getProcessMemoryInfo();
      total += info.private || 0;
      lines.push(`${tab.title.slice(0, 28)} — ${Math.round((info.private || 0) / 1048576)} MB${tab.asleep ? ' (da ngu)' : ''}`);
    } catch { /* ignore */ }
  }
  dialog.showMessageBox(win, {
    type: 'info',
    title: 'Hieu nang',
    message: `Tong RAM cac tab: ~${Math.round(total / 1048576)} MB`,
    detail: [`So tab: ${tabs.size}`, `Trong do da ngu: ${[...tabs.values()].filter((t) => t.asleep).length}`, '', ...lines].join('\n'),
    buttons: ['Dong'],
  });
}

/**
 * Chuyen tab ke tiep / truoc.
 * wrap = true  -> Ctrl+Tab, quay vong (giong Chrome)
 * wrap = false -> vuot tay, dung o dau/cuoi (giong trinh duyet dien thoai)
 */
function cycleTab(dir, wrap = true) {
  const keys = [...tabs.keys()];
  if (keys.length < 2) return;
  const index = keys.indexOf(activeId);
  if (index < 0) return;
  const next = index + dir;
  if (!wrap && (next < 0 || next >= keys.length)) return;
  setActive(keys[(next + keys.length) % keys.length]);
}

function reopenClosedTab() {
  const last = closedStack.pop();
  if (!last) return createTab({ active: true });
  const tab = createTab({
    url: last.url,
    title: last.title,
    pinned: !!last.pinned,
    incognito: !!last.incognito,
    active: true,
  });
  // Tra ve dung cho, chu khong no nhay xuong cuoi danh sach
  if (Number.isInteger(last.position)) moveTabTo(tab.id, last.position);
  return tab;
}

/** Chuyen tab toi vi tri thu nhat, sau do sap xep lai nhom tab ghim. */
function moveTabTo(id, index) {
  const list = [...tabs.values()];
  const at = list.findIndex((t) => t.id === id);
  if (at < 0) return;
  const [moved] = list.splice(at, 1);
  list.splice(Math.max(0, Math.min(index, list.length)), 0, moved);
  tabs.clear();
  for (const t of list) tabs.set(t.id, t);
  reorderTabs();
}

async function openFileDialog() {
  const res = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [
      { name: 'PDF', extensions: ['pdf'] },
      { name: 'Trang web', extensions: ['html', 'htm', 'mhtml'] },
      { name: 'Tat ca', extensions: ['*'] },
    ],
  });
  if (res.canceled || !res.filePaths.length) return;
  createTab({ url: 'file:///' + res.filePaths[0].replace(/\\/g, '/'), active: true });
}

/** Plugin PDF / khac dang ky xu ly will-download (return true = da xu ly). */
const downloadInterceptors = [];
let pdfPluginEnabled = false;

function pluginHostApi() {
  return {
    openTab: (url) => {
      if (!url) return null;
      return createTab({ url, active: true }).id;
    },
    toast: (msg) => send('toast', String(msg || '')),
    getSession: () => tabSession(),
    enablePdfInWebviews: (on) => {
      pdfPluginEnabled = on !== false;
      if (db) db.setSettings({ pdfViewer: pdfPluginEnabled });
      broadcast();
      send('toast', pdfPluginEnabled ? 'PDF Viewer: mo PDF trong tab' : 'PDF Viewer tat');
    },
    onWillDownload: (fn) => {
      if (typeof fn !== 'function') return () => {};
      downloadInterceptors.push(fn);
      return () => {
        const i = downloadInterceptors.indexOf(fn);
        if (i >= 0) downloadInterceptors.splice(i, 1);
      };
    },
    openPdfFile: async () => {
      const res = await dialog.showOpenDialog(win, {
        properties: ['openFile'],
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (res.canceled || !res.filePaths.length) return null;
      const url = 'file:///' + res.filePaths[0].replace(/\\/g, '/');
      createTab({ url, active: true });
      return url;
    },
  };
}

// ---------------------------------------------------------------------------
// ipc
// ---------------------------------------------------------------------------

function registerIpc() {
  ipcMain.handle('state:get', () => ({
    tabs: [...tabs.values()].map(publicTab),
    activeId,
    settings: db.getSettings(),
    bookmarks: db.listBookmarks(),
    dark: nativeTheme.shouldUseDarkColors,
    kiosk: KIOSK,
  }));

  ipcMain.handle('tab:ready', (_e, { id, wcId } = {}) => {
    const tab = tabs.get(id);
    if (tab) attachWebContents(tab, wcId);
  });

  ipcMain.handle('tab:new', (_e, { url } = {}) => {
    TLM.count('tab.open');
    if (KIOSK && KIOSK.blockNewTab && !url) return null;
    return createTab({ url, active: true }).id;
  });
  ipcMain.handle('tab:close', (_e, id) => closeTab(id || activeId));
  ipcMain.handle('tab:reopen', () => reopenClosedTab().id);
  ipcMain.handle('tab:activate', (_e, id) => setActive(id));
  ipcMain.handle('tab:pin', (_e, { id, pinned } = {}) => pinTab(id || activeId, pinned));
  ipcMain.handle('tab:new-incognito', () => {
    TLM.count('tab.open.incognito');
    return createTab({ active: true, incognito: true }).id;
  });
  ipcMain.handle('tab:sleep', (_e, id) => sleepTab(id || activeId));
  ipcMain.handle('tab:preview', (_e, id) => {
    const tab = tabs.get(id);
    return tab ? tab.preview : null;
  });

  ipcMain.handle('nav:go', (_e, { id, input, fromAddressBar } = {}) =>
    navigate(id || activeId, input, { fromAddressBar: !!fromAddressBar }));
  ipcMain.handle('nav:home', (_e, id) => navigate(id || activeId, ''));

  /**
   * Lui (tabs duoi):
   * 1) history trang trong webview
   * 2) feature/system (view-source…) -> ve trang / dong tab
   * 3) trang goc mo tu thanh dia chi (het history) -> dong tab nhu feature
   * 4) navStack noi bo
   */
  ipcMain.handle('nav:back', (_e, id) => {
    const tab = tabs.get(id || activeId);
    if (!tab) return false;
    if (tab.internal) return backFromFeature(tab);
    // Goc thanh dia chi / trang moi: dong tab (khong hist.goBack)
    if (canCloseAddressBarRoot(tab)) return closeToBrowserTab(tab);

    const wc = wcOf(tab);
    const hist = wc && wc.navigationHistory;
    if (hist && hist.canGoBack()) {
      const prevUrl = previousHistoryUrl(wc);
      // Khong bao gio goBack ve blank/about — spinner vo han + UI trang moi
      if (prevUrl != null && (isEmptyNavUrl(prevUrl) || !/^(https?:|file:)/i.test(prevUrl))) {
        return closeToBrowserTab(tab);
      }
      if (tab.fromAddressBar && !tab.allowInPageBack) {
        return closeToBrowserTab(tab);
      }
      // prevUrl null (API): van goBack duoc neu da click link trong trang
      hist.goBack();
      return true;
    }
    // Het history that su
    if (tab.fromAddressBar) return closeToBrowserTab(tab);
    if (!tab.navStack || !tab.navStack.length) return false;
    const prev = tab.navStack.pop();
    if (isEmptyNavUrl(prev)) return closeToBrowserTab(tab);
    tab.url = prev;
    tab.internal = INTERNAL_PAGES[prev] ? prev : null;
    tab.isStart = prev === HOME_PAGE;
    tab.restoring = !tab.internal;
    tab.loading = !tab.internal;
    if (tab.internal) tab.title = INTERNAL_PAGES[tab.internal].title;
    send('ui:action', { id: tab.id, url: prev, action: 'navigate' });
    broadcast();
    return true;
  });

  ipcMain.handle('ext:list', () =>
    tabSession().extensions.getAllExtensions().map(extInfo));

  ipcMain.handle('ext:load', async () => {
    if (KIOSK && KIOSK.blockExtensions) {
      return { ok: false, error: 'Che do kiosk: khong nap duoc tien ich' };
    }
    const r = await dialog.showOpenDialog(win, {
      title: 'Chon thu muc tien ich (da giai nen)',
      properties: ['openDirectory'],
      buttonLabel: 'Nap tien ich',
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    const dir = r.filePaths[0];
    if (!fs.existsSync(path.join(dir, 'manifest.json'))) {
      return { ok: false, error: 'Thu muc nay khong co manifest.json' };
    }
    try {
      const e = await tabSession().extensions.loadExtension(dir);
      db.addExtensionDir(dir);
      send('toast', 'Da nap "' + extInfo(e).name + '"');
      return { ok: true, ext: extInfo(e) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('ext:remove', (_e, id) => {
    if (KIOSK && KIOSK.blockExtensions) return false;
    const e = tabSession().extensions.getExtension(id);
    if (!e) return false;
    tabSession().extensions.removeExtension(e.id);
    if (e.path) db.removeExtensionDir(e.path);
    return true;
  });

  // --- Nova plugins (tinh nang tai kem, khong mono) ---
  ipcMain.handle('plugin:catalog', async () => {
    if (!PLUGINS) return [];
    return PLUGINS.listCatalog();
  });
  ipcMain.handle('plugin:list', () => (PLUGINS ? PLUGINS.listInstalled() : []));
  ipcMain.handle('plugin:install', async (_e, id) => {
    if (!PLUGINS) return { ok: false, error: 'plugin manager chua san' };
    if (KIOSK && KIOSK.blockExtensions) return { ok: false, error: 'Che do kiosk' };
    try {
      const r = await PLUGINS.installFromCatalog(id);
      send('toast', 'Da cai plugin "' + id + '"');
      return r;
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
  ipcMain.handle('plugin:install-local', async () => {
    if (!PLUGINS) return { ok: false, error: 'plugin manager chua san' };
    if (KIOSK && KIOSK.blockExtensions) return { ok: false, error: 'Che do kiosk' };
    const r = await dialog.showOpenDialog(win, {
      title: 'Chon thu muc plugin Nova (co nova-plugin.json hoac manifest.json)',
      properties: ['openDirectory'],
      buttonLabel: 'Cai plugin',
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    try {
      const out = await PLUGINS.installLocalDir(r.filePaths[0]);
      send('toast', 'Da cai plugin "' + out.id + '"');
      return out;
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
  ipcMain.handle('plugin:uninstall', async (_e, id) => {
    if (!PLUGINS) return { ok: false };
    try {
      await PLUGINS.uninstall(id);
      send('toast', 'Da go plugin "' + id + '"');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
  ipcMain.handle('plugin:require', async (_e, featureId) => {
    if (!PLUGINS) return { ok: false, error: 'plugin manager chua san' };
    return PLUGINS.requireFeature(featureId);
  });

  ipcMain.handle('nav:forward', (_e, id) => {
    const tab = tabs.get(id || activeId);
    if (!tab) return false;
    const wc = wcOf(tab);
    const hist = wc && wc.navigationHistory;
    if (hist && hist.canGoForward()) {
      hist.goForward();
      return true;
    }
    return false;
  });

  ipcMain.handle('reader:toggle', (_e, id) => {
    TLM.count('reader.toggle');
    if (KIOSK && KIOSK.blockReader) {
      send('toast', 'Che do kiosk: khong dung duoc che do doc');
      return false;
    }
    return toggleReader(id || activeId);
  });
  ipcMain.handle('page:view-source', (_e, id) => {
    if (KIOSK) { send('toast', 'Che do kiosk: khong xem ma nguon'); return null; }
    return viewSource(id || activeId);
  });
  ipcMain.handle('page:devtools', (_e, id) => {
    if (KIOSK) return false;
    return togglePageDevTools(id || activeId);
  });
  ipcMain.handle('page:inspect', (_e, { id, x, y } = {}) => {
    if (KIOSK) return false;
    return inspectPageElement(id || activeId, x, y);
  });
  ipcMain.handle('source:get', (_e, id) => {
    const tab = tabs.get(id || activeId);
    if (!tab || !tab.sourceHtml) return null;
    return { url: tab.sourceOf || '', html: tab.sourceHtml };
  });

  ipcMain.handle('bookmark:toggle', (_e, id) => {
    const t = tabs.get(id || activeId);
    if (!t) return false;
    if (KIOSK && KIOSK.blockBookmarks) {
      send('toast', 'Che do kiosk: khong danh dau duoc');
      return false;
    }
    const added = db.toggleBookmark(t.url, t.title);
    send('toast', added ? 'Da them vao yeu thich' : 'Da bo khoi yeu thich');
    broadcast();
    return added;
  });
  ipcMain.handle('bookmark:list', () => (KIOSK && KIOSK.blockBookmarks ? [] : db.listBookmarks()));
  ipcMain.handle('bookmark:remove', (_e, url) => {
    if (KIOSK && KIOSK.blockBookmarks) return [];
    const found = db.data.bookmarks.find((b) => b.url === url);
    if (found) db.toggleBookmark(found.url, found.title);
    broadcast();
    return db.listBookmarks();
  });

  ipcMain.handle('history:search', (_e, { query, limit } = {}) =>
    (KIOSK && KIOSK.blockHistory ? [] : db.searchHistory(query, limit)));
  ipcMain.handle('history:list', (_e, limit) => (KIOSK && KIOSK.blockHistory ? [] : db.listHistory(limit)));
  ipcMain.handle('history:clear', () => {
    if (KIOSK && KIOSK.blockHistory) return [];
    db.clearHistory();
    broadcast();
    return [];
  });
  ipcMain.handle('history:remove', (_e, url) => {
    if (KIOSK && KIOSK.blockHistory) return [];
    db.removeHistory(url);
    broadcast();
    return db.listHistory(500);
  });

  ipcMain.handle('settings:set', (_e, patch) => {
    db.setSettings(patch);
    if (patch && patch.theme) {
      nativeTheme.themeSource = patch.theme;
      send('theme', nativeTheme.shouldUseDarkColors);
    }
    broadcast();
    return db.getSettings();
  });

  ipcMain.handle('perf:gc', () => { collectAllGarbage(); return true; });

  // ---- tai ve ----
  // ---- chan quang cao ----
  ipcMain.handle('adblock:state', () => ADB.snapshot());
  ipcMain.handle('adblock:toggle', async (_e, on) => {
    const next = on !== undefined ? !!on : !ADB.state.enabled;
    if (next) {
      await ADB.apply(session.defaultSession, {
        lists: db.getSettings().adBlockLists === 'full' ? 'full' : 'light',
      });
    } else {
      await ADB.disable();
    }
    db.setSettings({ adBlock: next });
    broadcast();
    return ADB.snapshot();
  });
  ipcMain.handle('adblock:reset', () => { ADB.resetCounter(); broadcast(); return ADB.snapshot(); });
  ipcMain.handle('adblock:lists', async (_e, which) => {
    const next = which === 'full' ? 'full' : 'light';
    db.setSettings({ adBlockLists: next });
    await ADB.apply(session.defaultSession, { lists: next });
    send('adblock-state', ADB.snapshot());
    return ADB.snapshot();
  });
  ipcMain.handle('adblock:clearcache', () => { ADB.clearCache(); return ADB.snapshot(); });

  // ---- thong ke su dung ----
  ipcMain.handle('telemetry:set', (_e, on) => {
    TLM.setEnabled(!!on);
    if (on && !TLM.url) {
      send('toast', 'Đã bật thống kê, nhưng chưa cấu hình máy chủ nào nên chưa gửi gì');
    }
    if (db) db.setSettings({ telemetry: !!on });
    broadcast();
    return TLM.snapshot();
  });
  // Bat len ma chua co noi de gui: app phai noi ro, khong duoc im.
  // Truoc day truong hop nay chi tra ve mot snapshot binh thuong, nguoi
  // dung tưởng dang bat telemetry trong khi thu ra khong gui duoc gi.
  ipcMain.handle('telemetry:state', () => ({ ...TLM.snapshot(), canSend: !!TLM.url }));
  // Gui ngay, bo qua han 24 gio. Khong co cai nay thi duong truyen du lieu
  // chi chay khi may da mo tu hom truoc - tu nghiem duoc bao gio.
  ipcMain.handle('telemetry:flush', async () => {
    if (!TLM.shouldSend()) return { sent: false, why: TLM.enabled ? 'da gui trong 24 gio qua' : 'telemetry dang tat' };
    const r = await TLM.send();
    return { sent: !!r, why: r ? '' : 'khong gui duoc (may chu khong tra loi)' };
  });

  ipcMain.handle('telemetry:forget', () => { TLM.forget(); return TLM.snapshot(); });

  // ---- cap nhat tu dong ----
  ipcMain.handle('update:check', async () => {
    await startAutoUpdater();
    return { ...UPDATE_STATE };
  });
  ipcMain.handle('update:install', () => installUpdateNow());
  ipcMain.handle('update:state', () => ({ ...UPDATE_STATE }));

  ipcMain.handle('download:action', (_e, { id, action } = {}) => dlAction(id, action));
  ipcMain.handle('download:list', () => dlList());
  ipcMain.handle('download:clear', (_e, { all } = {}) => dlClear('clear', !!all));
  ipcMain.handle('download:start', (_e, { urls } = {}) => {
    if (Array.isArray(urls) && urls.length) TLM.count('download.batch');
    return dlStart(urls);
  });

  // ---- nhap tu trinh duyet khac ----
  ipcMain.handle('import:scan', () => ({
    canReadHistory: importer.canReadHistory(),
    sources: importer.scan().map((s) => ({
      key: s.key,
      browser: s.browser,
      profile: s.profile,
      bookmarkCount: s.bookmarkCount,
      historyCount: s.historyCount,
    })),
  }));

  ipcMain.handle('import:run', (_e, { keys = [], wantBookmarks = true, wantHistory = true } = {}) => {
    const sources = importer.scan().filter((s) => keys.includes(s.key));
    let bookmarks = 0;
    let history = 0;
    for (const source of sources) {
      if (wantBookmarks && source._bookmarks.length) bookmarks += db.addBookmarksBulk(source._bookmarks);
      if (wantHistory && source._history && source._history.length) db.addHistoryBulk(source._history);
      history += wantHistory && source._history ? source._history.length : 0;
    }
    debugLog('import xong', JSON.stringify({ sources: sources.length, bookmarks, history }));
    broadcast();
    return { bookmarks, history, sources: sources.length };
  });

  ipcMain.handle('import:reveal', (_e, which) => {
    if (which === 'bookmarks') shell.showItemInFolder(path.join(app.getPath('userData'), 'browser-data.json'));
  });

  ipcMain.handle('find', (_e, { id, text, forward } = {}) => {
    const wc = wcOf(tabs.get(id || activeId));
    if (!wc) return false;
    try {
      if (!text) {
        wc.stopFindInPage('clearSelection');
        return false;
      }
      wc.findInPage(text, { forward: forward !== false });
      return true;
    } catch {
      wc.executeJavaScript(`window.find(${JSON.stringify(text || '')}, false, ${forward !== false}, true, false, true, false)`).catch(() => {});
      return !!text;
    }
  });
  ipcMain.handle('find:done', (_e, id) => {
    const wc = wcOf(tabs.get(id || activeId));
    if (!wc) return;
    try { wc.stopFindInPage('clearSelection'); } catch { /* ignore */ }
  });

  ipcMain.handle('shell:open-external', (_e, url) => {
    if (/^https?:/i.test(url || '')) shell.openExternal(url);
  });
  ipcMain.handle('version:get', () => app.getVersion());
}

// ---------------------------------------------------------------------------
// lifecycle
// ---------------------------------------------------------------------------

// khi chay kiem thu: bo qua khoa mot-ban, cho phep mo app song song
const isTest = process.env.NOVA_TEST === '1';
const singleOk = isTest || app.requestSingleInstanceLock();

if (!singleOk) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    db = new Store(app.getPath('userData'));
    debugLog('store stats:', JSON.stringify(db.stats()));
    try {
      const gpu = app.getGPUFeatureStatus();
      debugLog('gpu:', `compositing=${gpu.gpu_compositing} raster=${gpu.rasterization} canvas=${gpu['2d_canvas']}`);
    } catch { /* ignore */ }

    // giao dien sang/toi theo he thong Windows
    nativeTheme.themeSource = db.getSettings().theme || 'system';
    nativeTheme.on('updated', () => send('theme', nativeTheme.shouldUseDarkColors));

    optimize.tuneSession(session.defaultSession);

    session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
      ADB.onBlockedRequest(details);
  // Chi con so quang cao chan duoc, KHONG luu ten mien - xem adblock.js.
  // Dem theo lo (hang tram) de khong phai ghi moi request vao dia.
  TLM.bump('adblock.blocked');
      cb({ cancel: false });
    });

    // Chan quang cao phai san sang TRUOC webview dau tien tai trang,
    // neu khong trang do luon lot quang cao.
    const wantAdb = db.getSettings().adBlock !== false;
    if (wantAdb) {
      ADB.apply(session.defaultSession, {
        lists: db.getSettings().adBlockLists === 'full' ? 'full' : 'light',
      }).then(() => {
        broadcast();
        send('toast', ADB.state.ready
          ? 'Da bat chan quang cao'
          : 'Khong bat duoc chan quang cao: ' + ADB.state.lastError);
      });
    }
    // Sau chan quang cao: filter cua trinh duyet phai co san truoc khi
    // tien ich bat dau cham vao request.
    loadExtensions();

    PLUGINS = createPluginManager({
      userData: app.getPath('userData'),
      appRoot: __dirname,
      log: debugLog,
      getSession: () => tabSession(),
      buildHostApi: () => pluginHostApi(),
      onFeatureActivated: (p) => send('toast', 'Plugin "' + (p.meta && p.meta.name || p.id) + '" san sang'),
    });
    PLUGINS.loadInstalled().then(async (ids) => {
      if (ids.length) send('toast', 'Da nap ' + ids.length + ' plugin Nova');
      // PDF Viewer kem app: cai localPath neu chua co
      if (!ids.includes('pdf-viewer') && !PLUGINS.isLoaded('pdf-viewer')) {
        try {
          await PLUGINS.installFromCatalog('pdf-viewer');
          debugLog('auto-installed pdf-viewer');
        } catch (err) {
          debugLog('pdf-viewer auto-install', String(err));
        }
      }
    }).catch((err) => debugLog('plugins loadInstalled', String(err)));

    const onDl = (_event, item) => { watchDownload(item); };
    session.defaultSession.on('will-download', onDl);
    tabSession().on('will-download', onDl);

    // Muc chua xong tu phien truoc dang doi trang thai, khong phai con chay
    dlRestore();

    registerIpc();
    buildMenu();
    createWindow();
    // Mo URL / PDF tu argv: electron . https://.../file.pdf
    const bootUrl = process.argv.find((a) => /^https?:\/\//i.test(a)
      || (/^[a-zA-Z]:[\\/]/.test(a) && /\.pdf$/i.test(a)));
    if (bootUrl) {
      const url = /^https?:\/\//i.test(bootUrl)
        ? bootUrl
        : ('file:///' + path.resolve(bootUrl).replace(/\\/g, '/'));
      setTimeout(() => createTab({ url, active: true }), 600);
    }
    startAutoSleep();
    startMcpControl({
      listTabs: () => [...tabs.values()].map(publicTab),
      getActiveId: () => activeId,
      newTab: (url) => {
        TLM.count('tab.open');
        return createTab({ url: url || undefined, active: true }).id;
      },
      closeTab: (id) => {
        const tid = id || activeId;
        if (!tid || !tabs.has(tid)) return false;
        closeTab(tid);
        return true;
      },
      activateTab: (id) => {
        if (!tabs.has(id)) return false;
        setActive(id);
        return true;
      },
      navigate: (id, input) => {
        navigate(id || activeId, input);
        return true;
      },
      back: (id) => {
        const tab = tabs.get(id || activeId);
        if (!tab) return false;
        const wc = wcOf(tab);
        const hist = wc && wc.navigationHistory;
        if (hist && hist.canGoBack()) { hist.goBack(); return true; }
        if (tab.internal) return backFromFeature(tab);
        if (!tab.navStack || !tab.navStack.length) return false;
        const prev = tab.navStack.pop();
        tab.url = prev;
        tab.internal = INTERNAL_PAGES[prev] ? prev : null;
        tab.isStart = prev === HOME_PAGE;
        tab.restoring = !tab.internal;
        tab.loading = !tab.internal;
        if (tab.internal) tab.title = INTERNAL_PAGES[tab.internal].title;
        send('ui:action', { id: tab.id, url: prev, action: 'navigate' });
        broadcast();
        return true;
      },
      forward: (id) => {
        const tab = tabs.get(id || activeId);
        const wc = wcOf(tab);
        const hist = wc && wc.navigationHistory;
        if (hist && hist.canGoForward()) { hist.goForward(); return true; }
        return false;
      },
      reload: (id) => {
        const tab = tabs.get(id || activeId);
        const wc = wcOf(tab);
        if (!wc || tab.internal || tab.asleep) return false;
        wc.reload();
        return true;
      },
      viewSource: (id) => viewSource(id || activeId),
      version: () => app.getVersion(),
    }, { log: debugLog });

    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (IS_MAC) return;
    // Con muc dang tai? lui ve tray thay vi thoat ngay
    const keep = db && db.getSettings().keepDownloadingOnClose;
    if (keep && dlActiveCount() > 0) {
      showTray();
      return;
    }
    app.quit();
  });

  app.on('before-quit', () => {
  // bump() khong ghi dia ngay (chan quang cao lap lai nhieu lan), nen phai
  // luu mot lan khi thoat neu khong thieu so do ve may chu.
  TLM.save();
    hideTray();
    saveSession();
    if (db) db.flush();
  });

  startAutoUpdater();
  if (KIOSK) debugLog('kiosk cfg:', JSON.stringify(KIOSK));
  if (KIOSK) startIdleReset();
  ipcMain.on('activity', () => { lastActivity = Date.now(); });
}
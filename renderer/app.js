'use strict';

/* Nova Browser - giao dien nguoi dung (phong cach Chrome).
 *
 * Trang web duoc render bang <webview> nam trong DOM chung voi giao dien,
 * nen cac panel / goi y / menu deu ve duoc len tren ma khong bi trang che. */

const $ = (s) => document.querySelector(s);

const ICON = {
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  star: 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  link: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
};

function svg(path, size = 18) {
  return `<svg viewBox="0 0 24 24" style="width:${size}px;height:${size}px"><path d="${path}"/></svg>`;
}

const els = {
  tabs: $('#tabs'),
  newTab: $('#new-tab'),
  back: $('#btn-back'),
  forward: $('#btn-forward'),
  reload: $('#btn-reload'),
  home: $('#btn-home'),
  omnibox: $('#omnibox'),
  url: $('#url'),
  star: $('#btn-star'),
  reader: $('#btn-reader'),
  menu: $('#menu'),
  themeSeg: $('#theme-seg'),
  engineSeg: $('#engine-seg'),
  suggestions: $('#suggestions'),
  slots: $('#slots'),
  swipeHint: $('#swipe-hint'),
  pullHint: $('#pull-hint'),
  newtab: $('#newtab'),
  ntForm: $('#nt-form'),
  ntInput: $('#nt-input'),
  ntGrid: $('#nt-grid'),
  ntHistory: $('#nt-history'),
  intpage: $('#intpage'),
  intTitle: $('#int-title'),
  intQ: $('#int-q'),
  intDlQ: $('#int-dl-q'),
  intList: $('#int-list'),
  intListWrap: $('#int-list-wrap'),
  intDlWrap: $('#int-dl-wrap'),
  intExtWrap: $('#int-ext-wrap'),
  intSrcWrap: $('#int-src-wrap'),
  intSrcUrl: $('#int-src-url'),
  intSrcCode: $('#int-src-code'),
  srcCopy: $('#src-copy'),
  srcMeta: $('#src-meta'),
  extList: $('#ext-list'),
  extNote: $('#ext-note'),
  extAdd: $('#ext-add'),
  pluginCatalog: $('#plugin-catalog'),
  pluginList: $('#plugin-list'),
  pluginAddLocal: $('#plugin-add-local'),
  intDlList: $('#int-dl-list'),
  dlUrls: $('#dl-urls'),
  dlCount: $('#dl-count'),
  incogBadge: $('#incog-badge'),
  findbar: $('#findbar'),
  findInput: $('#find-input'),
  panel: $('#panel'),
  panelTitle: $('#panel-title'),
  panelList: $('#panel-list'),
  panelClear: $('#panel-clear'),
  panelClose: $('#panel-close'),
  status: $('#status'),
  progress: $('#progress'),
  downloads: $('#downloads'),
  dlList: $('#dl-list'),
  meminfo: $('#meminfo'),
  clock: $('#clock'),
  toast: $('#toast'),
  importModal: $('#import-modal'),
  importList: $('#import-list'),
  importNote: $('#import-note'),
  impBm: $('#imp-bm'),
  impHist: $('#imp-hist'),
};

const HOME = 'about:blank';

let state = { tabs: [], activeId: null, settings: {} };
let kiosk = null;
let panelMode = null;
let sugItems = [];
let sugIndex = -1;
let toastTimer = null;
let searchToken = 0;
let hoverUrl = '';
let darkQuery = false;

/** tabId -> <webview> */
const views = new Map();
/** tabId -> so lan phong to */
const zoom = new Map();

const bridge = window.api;

// ---------------------------------------------------------------------------
// giao dien san / toi uu nho
// ---------------------------------------------------------------------------

function activeTab() {
  return state.tabs.find((t) => t.id === state.activeId) || null;
}

function activeView() {
  return views.get(state.activeId) || null;
}

function prettyUrl(url) {
  if (!url || url === HOME) return '';
  try {
    const u = new URL(url);
    return (u.hostname + u.pathname + u.search).replace(/\/$/, '');
  } catch {
    return url;
  }
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isSecure(url) {
  return /^https:/i.test(url || '');
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function letterTile(name) {
  const box = document.createElement('div');
  box.className = 'box';
  const b = document.createElement('b');
  b.textContent = (name || '?').trim().charAt(0).toUpperCase() || '?';
  box.appendChild(b);
  return box;
}

function iconTile(favicon, name) {
  const box = document.createElement('div');
  box.className = 'box';
  if (favicon) {
    const img = document.createElement('img');
    img.src = favicon;
    img.alt = '';
    img.addEventListener('error', () => box.replaceChildren(...letterTile(name).childNodes));
    box.appendChild(img);
  } else {
    const b = document.createElement('b');
    b.textContent = (name || '?').trim().charAt(0).toUpperCase() || '?';
    box.appendChild(b);
  }
  return box;
}

function faviconFor(url) {
  try {
    return 'https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(new URL(url).hostname);
  } catch {
    return null;
  }
}

function rowEl(title, url, onOpen, onDelete) {
  const row = document.createElement('div');
  row.className = 'row';

  const ico = document.createElement('span');
  ico.className = 'ico';
  ico.innerHTML = svg(ICON.link);

  const txt = document.createElement('div');
  txt.className = 'txt';
  const t = document.createElement('div');
  t.className = 't';
  t.textContent = title || url;
  const u = document.createElement('div');
  u.className = 'u';
  u.textContent = prettyUrl(url);
  txt.append(t, u);

  row.append(ico, txt);

  if (onDelete) {
    const del = document.createElement('button');
    del.className = 'del';
    del.innerHTML = svg('M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z', 14);
    del.title = 'Xóa';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      onDelete(url);
    });
    row.appendChild(del);
  }

  row.addEventListener('click', () => onOpen(url));
  return row;
}

// ---------------------------------------------------------------------------
// giao dien sang / toi
// ---------------------------------------------------------------------------

function applyTheme() {
  const pref = state.settings.theme || 'system';
  const dark = pref === 'dark' || (pref === 'system' && darkQuery);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  for (const b of els.themeSeg.children) b.classList.toggle('on', b.dataset.theme === pref);
  for (const b of els.engineSeg.children) b.classList.toggle('on', b.dataset.engine === (state.settings.searchEngine || 'bing'));
}

/** Tab strip o tren hay o duoi. */
function applyLayout() {
  const pos = state.settings.tabsPosition === 'top' ? 'top' : 'bottom';
  document.body.classList.toggle('tabs-top', pos === 'top');
  document.body.classList.toggle('tabs-bottom', pos === 'bottom');
}

/** Che do kiosk: an het thu muc khong can dung. */
function applyKiosk() {
  document.body.classList.toggle('no-swipe', state.settings.swipeBack === false);
  document.body.classList.toggle('no-pull', state.settings.pullRefresh === false);
  document.body.classList.toggle('no-status', state.settings.statusBar === false);
  document.body.classList.toggle('kiosk', !!(kiosk && kiosk.enabled));
  if (!kiosk || !kiosk.enabled) return;
  document.body.classList.toggle('k-no-newtab', kiosk.blockNewTab);
  document.body.classList.toggle('k-no-omnibox', kiosk.blockOmnibox);
  document.body.classList.toggle('k-no-reader', kiosk.blockReader);
  document.body.classList.toggle('k-no-bookmarks', kiosk.blockBookmarks);
  document.body.classList.toggle('k-no-history', kiosk.blockHistory);
}

function setTheme(pref) {
  bridge.setSettings({ theme: pref });
}

// ---------------------------------------------------------------------------
// webview
// ---------------------------------------------------------------------------

function ensureSlot(tabId) {
  let slot = els.slots.querySelector(`.slot[data-tab="${tabId}"]`);
  if (!slot) {
    slot = document.createElement('div');
    slot.className = 'slot';
    slot.dataset.tab = tabId;
    const img = document.createElement('img');
    img.className = 'shot';
    img.alt = '';
    img.hidden = true;
    slot.appendChild(img);
    els.slots.appendChild(slot);
  }
  return slot;
}

function slotOf(tabId) {
  return els.slots.querySelector(`.slot[data-tab="${tabId}"]`);
}

/** Partition cua webview thuong. Phai trung voi main.js. */
const WVPART = 'persist:nova';

/** Tao <webview>. Khong tao cho trang moi (dung lop HTML cua chung ta). */
function ensureView(tab) {
  if (!tab || tab.isStart || !tab.url || tab.url === HOME) return null;
  let wv = views.get(tab.id);
  if (wv) return wv;

  const slot = ensureSlot(tab.id);
  wv = document.createElement('webview');
  wv.className = 'tabview';
  // tab an danh dung partition rieng (khong persist) -> cookie tach biet, xoa khi thoat
  // Phải trùng với WEBVIEW_PARTITION trong main.js. Lệch là webview
  // nằm ở session khác, tên ích nạp vào sẽ không bao giờ chạy.
  wv.setAttribute('partition', tab.incognito ? 'nova-incognito' : WVPART);
  // Bat buoc: Bing/Google Sheets mo link bang target=_blank / window.open.
  // Thieu allowpopups → click "Sign-in" bi nuot, khong mo tab.
  wv.setAttribute('allowpopups', '');
  // plugins=yes: Chromium PDF viewer (plugin pdf-viewer / mo link .pdf trong tab)
  wv.setAttribute('webpreferences', 'contextIsolation=yes, nodeIntegration=no, sandbox=yes, spellcheck=no, plugins=yes');

  // QUAN TRONG: gan listener TRUOC khi gan src. Trang nhanh (about:blank, cache)
  // co the dom-ready truoc khi listener duoc gan -> main se khong bao gio nhan
  // tieu de / favicon / url cua trang.
  const announce = () => {
    try {
      bridge.tabReady(tab.id, wv.getWebContentsId());
    } catch (err) {
      console.log('tabReady loi', String(err));
    }
  };

  wv.addEventListener('dom-ready', () => {
    announce();
    const z = zoom.get(tab.id);
    if (z) wv.setZoomLevel(z);
  });
  wv.addEventListener('did-finish-loading', announce); // phong khi dom-ready bi bo loi
  wv.addEventListener('did-fail-load', (e) => {
    if (e.errorCode === -3 || e.isMainFrame === false) return;
    console.log('webview fail', tab.id, e.errorCode, e.errorDescription);
  });

  // webview phai nam nguyen trong slot: bo ra khoi DOM se huy webContents
  slot.prepend(wv);
  views.set(tab.id, wv);
  wv.setAttribute('src', tab.url); // src gan sau cung
  return wv;
}

/** Bo webview (huy webContents, giai phong RAM) nhung giu slot de hien anh chup. */
function dropView(tabId) {
  const wv = views.get(tabId);
  if (!wv) return;
  views.delete(tabId);
  wv.remove();
}

// ---------------------------------------------------------------------------
// render
// ---------------------------------------------------------------------------

function renderTabs() {
  const frag = document.createDocumentFragment();
  for (const tab of state.tabs) {
    const el = document.createElement('div');
    el.className = 'tab' + (tab.id === state.activeId ? ' active' : '');
    if (tab.loading) el.classList.add('loading');
    if (tab.asleep) el.classList.add('asleep');
    if (tab.pinned) el.classList.add('pinned');
    if (tab.incognito) el.classList.add('incognito');
    el.dataset.id = tab.id;
    el.title = (tab.incognito ? '[Ẩn danh] ' : '') + (tab.asleep ? '[Đã ngủ] ' : '') + (tab.isStart ? 'Trang mới' : tab.url);

    const fav = document.createElement('img');
    fav.className = 'fav';
    fav.alt = '';
    if (tab.asleep) {
      fav.classList.add('moon');
      fav.textContent = '💤';
    } else if (tab.favicon) {
      fav.src = tab.favicon;
    } else if (!tab.isStart) {
      fav.src = faviconFor(tab.url);
    }

    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = tab.title || prettyUrl(tab.url) || 'Trang mới';

    const close = document.createElement('button');
    close.className = 'close';
    close.innerHTML = svg('M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z', 14);
    close.title = 'Đóng tab';
    // Dong o mousedown + chan bubble: neu doi click, mousedown o tab se
    // goi activateTab -> broadcast -> replaceChildren, nut X bi huy truoc click.
    close.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.button === 0) bridge.closeTab(tab.id);
    });
    close.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    el.append(fav, title, close);
    el.addEventListener('mousedown', (e) => {
      if (e.target.closest('.close')) return;
      if (e.button === 1) {
        e.preventDefault();
        bridge.closeTab(tab.id);
      } else if (e.button === 0) {
        bridge.activateTab(tab.id);
      }
    });
    frag.appendChild(el);
  }
  els.tabs.replaceChildren(frag);

  const activeEl = els.tabs.querySelector('.tab.active');
  if (activeEl) activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function renderToolbar() {
  const tab = activeTab();
  els.incogBadge.hidden = !(tab && tab.incognito);
  els.back.disabled = !tab || tab.asleep || !tab.canGoBack;
  els.forward.disabled = !tab || tab.asleep || !tab.canGoForward;
  els.reload.classList.toggle('loading', !!(tab && tab.loading));

  const typing = document.activeElement === els.url;
  if (!typing) els.url.value = tab && !tab.isStart ? prettyUrl(tab.url) : '';
  els.omnibox.classList.toggle('focused', typing);
  els.omnibox.classList.toggle('insecure', !!(tab && !tab.isStart && !isSecure(tab.url)));

  els.reader.classList.toggle('on', !!(tab && tab.reader));
  els.reader.disabled = !tab || tab.isStart || tab.asleep;
  const marked = !!tab && !tab.isStart;
  els.star.classList.toggle('on', marked);
  els.star.disabled = !marked;
  els.star.querySelector('.ic-star').setAttribute('d', marked ? ICON.star : ICON.star.replace('L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z', 'M12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z'));
}

function renderSlots() {
  const needed = new Set(state.tabs.map((t) => t.id));
  for (const el of [...els.slots.children]) {
    if (!needed.has(el.dataset.tab)) el.remove();
  }

  for (const tab of state.tabs) {
    if (tab.asleep) {
      dropView(tab.id);
      const slot = ensureSlot(tab.id);
      slot.classList.toggle('active', tab.id === state.activeId);
      showPreview(tab);
      continue;
    }

    // trang moi va trang noi bo deu do giao dien ve, khong can webview
    const internal = tab.isStart || !!tab.internal;
    if (internal) dropView(tab.id);

    const wv = internal ? null : ensureView(tab);
    const slot = wv ? wv.parentElement : slotOf(tab.id);
    if (!slot) continue;
    slot.classList.toggle('active', tab.id === state.activeId);
    slot.classList.remove('show-shot');
    const img = slot.querySelector('.shot');
    if (img) {
      img.hidden = true;
      img.removeAttribute('src');
      delete img.dataset.loadedFor;
    }
  }
}

async function showPreview(tab) {
  const slot = ensureSlot(tab.id);
  const img = slot.querySelector('.shot');
  if (!img) return;
  if (img.dataset.loadedFor === tab.id && img.src) {
    slot.classList.add('show-shot');
    return;
  }
  img.dataset.loadedFor = tab.id;

  const shot = await bridge.tabPreview(tab.id);
  const stillNeeded = state.tabs.some((t) => t.id === tab.id && t.asleep);
  if (!shot || !stillNeeded) return;
  img.src = shot;
  img.hidden = false;
  slot.classList.add('show-shot');
}

/** Trang tab moi: o tim kiem + luoi o vuong + truy cap gan day. */
async function renderNewTab() {
  const tab = activeTab();
  const show = !!tab && tab.isStart;
  els.newtab.hidden = !show;
  if (!show) return;

  const [bookmarks, history] = await Promise.all([bridge.listBookmarks(), bridge.listHistory(14)]);
  const go = (url) => bridge.go(tab.id, url);

  const tiles = [
    ...bookmarks.slice(0, 8).map((b) => ({ url: b.url, title: b.title, favicon: faviconFor(b.url) })),
    ...history.slice(0, Math.max(0, 12 - bookmarks.length)).map((h) => ({ url: h.url, title: h.title, favicon: faviconFor(h.url) })),
  ].slice(0, 12);

  els.ntGrid.replaceChildren(
    ...tiles.map((t) => {
      const tile = document.createElement('button');
      tile.className = 'tile';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = t.title || hostOf(t.url);
      tile.append(iconTile(t.favicon, t.title || hostOf(t.url)), name);
      tile.addEventListener('click', () => go(t.url));
      return tile;
    }),
  );

  els.ntHistory.replaceChildren(
    ...(history.length
      ? history.slice(0, 6).map((h) => rowEl(h.title, h.url, go))
      : [Object.assign(document.createElement('div'), { className: 'empty', textContent: 'Chưa có lịch sử.' })]),
  );
}

function updateStatusBar() {
  const tab = activeTab();
  els.progress.hidden = !(tab && tab.loading);

  if (!tab) return void (els.status.textContent = hoverUrl);
  if (tab.asleep) {
    els.status.classList.remove('loading');
    els.status.textContent = `Tab đã ngủ (${tab.title || prettyUrl(tab.url)}) — bấm vào để tải lại`;
    return;
  }
  if (tab.loading) {
    els.status.classList.add('loading');
    els.status.textContent = `Đang tải ${prettyUrl(tab.url) || 'trang mới'}...`;
    return;
  }
  els.status.classList.remove('loading');
  if (hoverUrl) return void (els.status.textContent = hoverUrl);
  if (tab.isStart) return void (els.status.textContent = '');
  const server = tab.server || prettyUrl(tab.url);
  els.status.textContent = server ? `${tab.title} — ${server}` : tab.title;
}

/** Trang lich su noi bo (nova://history) */
async function renderInternalPage(tab) {
  const page = els.intpage;
  const isHistory = !!tab && tab.internal === 'nova://history';
  const isDownloads = !!tab && tab.internal === 'nova://downloads';
  const isExt = !!tab && tab.internal === 'nova://extensions';
  const isSource = !!tab && tab.internal === 'nova://view-source';
  const show = isHistory || isDownloads || isExt || isSource;
  page.hidden = !show;
  page.dataset.page = isDownloads ? 'downloads' : isHistory ? 'history'
    : isExt ? 'extensions' : isSource ? 'source' : '';
  els.intTitle.textContent = isDownloads ? 'Tải về'
    : isExt ? 'Tiện ích'
    : isSource ? 'Mã nguồn'
    : 'Lịch sử';
  els.intQ.hidden = isDownloads || isExt || isSource;
  els.intDlQ.hidden = !isDownloads;
  if (!show) return;

  if (isSource) {
    els.intDlWrap.hidden = true;
    els.intListWrap.hidden = true;
    els.intExtWrap.hidden = true;
    els.intSrcWrap.hidden = false;
    await renderViewSource(tab);
    return;
  }
  els.intSrcWrap.hidden = true;

  if (isExt) {
    els.intDlWrap.hidden = true;
    els.intListWrap.hidden = true;
    els.intExtWrap.hidden = false;
    await renderExtensions();
    return;
  }
  els.intExtWrap.hidden = true;

  if (isDownloads) {
    els.intDlWrap.hidden = false;
    els.intListWrap.hidden = true;
    paintDownloads(await bridge.listDownloads(), els.intDlQ.value.trim().toLowerCase());
    return;
  }
  els.intDlWrap.hidden = true;
  els.intListWrap.hidden = false;

  const items = await bridge.listHistory(500);
  paintHistory(items, els.intQ.value.trim().toLowerCase());
}

/** Ve trang nova://view-source — ma nguon lay qua IPC, khong dua vao broadcast. */
async function renderViewSource(tab) {
  const wrap = els.intSrcWrap;
  if (!wrap || wrap.hidden) return;
  const data = await bridge.getSource(tab.id);
  if (!data) {
    els.intSrcUrl.textContent = '';
    els.intSrcCode.textContent = 'Không có mã nguồn.';
    els.srcMeta.textContent = '';
    return;
  }
  els.intSrcUrl.textContent = data.url || '';
  els.intSrcCode.textContent = data.html || '';
  const bytes = (data.html || '').length;
  els.srcMeta.textContent = bytes >= 1048576
    ? (bytes / 1048576).toFixed(1) + ' MB'
    : Math.round(bytes / 1024) + ' KB';
}

/**
 * Ve trang nova://extensions — Chrome extensions + Nova plugins (tai kem).
 * Ten/id tu manifest ben thu ba: chi textContent.
 */
async function renderExtensions() {
  const wrap = els.intExtWrap;
  if (!wrap || wrap.hidden) return;

  // --- catalog plugin Nova ---
  const catEl = els.pluginCatalog;
  const plugEl = els.pluginList;
  if (catEl && plugEl) {
    catEl.replaceChildren();
    plugEl.replaceChildren();
    let catalog = [];
    let installed = [];
    try {
      catalog = await bridge.pluginCatalog();
      installed = await bridge.pluginList();
    } catch {
      catalog = [];
      installed = [];
    }
    if (!catalog.length) {
      const empty = document.createElement('p');
      empty.className = 'ext-meta';
      empty.textContent = 'Catalog trống — gán NOVA_PLUGIN_CATALOG_URL hoặc plugins/catalog.json.';
      catEl.appendChild(empty);
    }
    for (const p of catalog) {
      const row = document.createElement('div');
      row.className = 'ext-row';
      const info = document.createElement('div');
      info.className = 'ext-info';
      const name = document.createElement('div');
      name.className = 'ext-name';
      name.textContent = p.name || p.id;
      const meta = document.createElement('div');
      meta.className = 'ext-meta';
      meta.textContent = [
        'v' + (p.version || '?'),
        p.type || 'feature',
        p.installed ? 'đã cài' : (p.downloadUrl ? 'có thể tải' : 'chưa có gói tải'),
        p.description || '',
      ].filter(Boolean).join(' · ');
      info.append(name, meta);
      const btn = document.createElement('button');
      btn.className = 'ext-rm';
      if (p.installed) {
        btn.textContent = 'Đã cài';
        btn.disabled = true;
      } else if (!p.downloadUrl) {
        btn.textContent = 'Chưa có gói';
        btn.disabled = true;
        btn.title = 'Thêm downloadUrl trong catalog / NOVA_PLUGIN_CATALOG_URL';
      } else {
        btn.textContent = 'Tải & cài';
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Đang tải…';
          const r = await bridge.pluginInstall(p.id);
          if (r && r.error) toast(r.error);
          else toast('Đã cài ' + p.id);
          renderExtensions();
        });
      }
      row.append(info, btn);
      catEl.appendChild(row);
    }
    if (!installed.length) {
      const empty = document.createElement('p');
      empty.className = 'ext-meta';
      empty.textContent = 'Chưa cài plugin Nova nào.';
      plugEl.appendChild(empty);
    }
    for (const p of installed) {
      const row = document.createElement('div');
      row.className = 'ext-row';
      const info = document.createElement('div');
      info.className = 'ext-info';
      const name = document.createElement('div');
      name.className = 'ext-name';
      name.textContent = p.name || p.id;
      const meta = document.createElement('div');
      meta.className = 'ext-meta';
      meta.textContent = 'v' + (p.version || '?') + ' · ' + (p.type || '') + (p.loaded ? ' · đang chạy' : '');
      info.append(name, meta);
      const rm = document.createElement('button');
      rm.className = 'ext-rm';
      rm.textContent = 'Gỡ';
      rm.addEventListener('click', async () => {
        await bridge.pluginUninstall(p.id);
        renderExtensions();
      });
      row.append(info, rm);
      plugEl.appendChild(row);
    }
  }

  // --- Chrome extensions ---
  const items = await bridge.listExtensions();
  const list = els.extList;
  list.replaceChildren();
  if (!items.length) {
    els.extNote.textContent = 'Chưa có tiện ích Chrome. Plugin Nova xem phía trên.';
  } else {
    els.extNote.textContent = '';
  }
  for (const e of items) {
    const row = document.createElement('div');
    row.className = 'ext-row';

    const info = document.createElement('div');
    info.className = 'ext-info';
    const name = document.createElement('div');
    name.className = 'ext-name';
    name.textContent = e.name;
    const meta = document.createElement('div');
    meta.className = 'ext-meta';
    meta.textContent = 'v' + e.version + ' \u00b7 MV' + e.mv + ' \u00b7 ' + String(e.id).slice(0, 12);
    info.append(name, meta);

    const rm = document.createElement('button');
    rm.className = 'ext-rm';
    rm.textContent = 'Gỡ bỏ';
    rm.addEventListener('click', async () => {
      await bridge.removeExtension(e.id);
      renderExtensions();
    });

    row.append(info, rm);
    list.append(row);
  }
}

// ---------------------------------------------------------------------------
// trang tai ve noi bo (nova://downloads)
// ---------------------------------------------------------------------------

const DL_STATE_TEXT = {
  downloading: 'Đang tải',
  paused: 'Tạm dừng',
  completed: 'Xong',
  cancelled: 'Đã hủy',
  failed: 'Lỗi',
  interrupted: 'Bị gián đoạn',
  queued: 'Chờ',
};

function bytes(n) {
  if (!Number.isFinite(n) || n < 0) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return (i === 0 ? v : v.toFixed(1)) + ' ' + u[i];
}

function dlRow(item) {
  const row = document.createElement('div');
  row.className = 'dlrow';
  // Dung data- thay vi class sinh dong: class ghep "s-<trang thai>" bien lap
  // moi trang thai, kiem tra CSS quet theo class nen se bao "thieu dinh nghia".
  row.dataset.state = item.state;
  row.dataset.dl = item.id;

  const bar = document.createElement('div');
  bar.className = 'dlrow-bar';
  const fill = document.createElement('div');
  fill.className = 'dlrow-fill';
  const pct = item.total > 0 ? Math.min(100, (item.received / item.total) * 100) : (item.state === 'completed' ? 100 : 0);
  fill.style.width = pct + '%';
  bar.appendChild(fill);
  row.appendChild(bar);

  const body = document.createElement('div');
  body.className = 'dlrow-body';

  const kindTag = document.createElement('span');
  kindTag.className = 'dlrow-kind';
  kindTag.textContent = item.kind === 'spreadsheet'
    ? 'B\u00e1o t\u00ednh'
    : item.kind === 'document'
      ? 'T\u00e0i li\u1ec7u'
      : '';
  if (kindTag.textContent) row.appendChild(kindTag);

  const name = document.createElement('div');
  name.className = 'dlrow-name';
  name.textContent = item.filename || item.url;
  name.title = item.url;

  const meta = document.createElement('div');
  meta.className = 'dlrow-meta';
  const parts = [DL_STATE_TEXT[item.state] || item.state];
  if (item.state === 'downloading' && item.speed > 0) parts.push(bytes(item.speed) + '/s');
  if (item.total > 0) parts.push(bytes(item.received) + ' / ' + bytes(item.total));
  else if (item.received > 0) parts.push(bytes(item.received));
  if (item.doneAt) {
    parts.push(new Date(item.doneAt).toLocaleString('vi-VN', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    }));
  }
  meta.textContent = parts.join('  ·  ');
  if (item.error) meta.textContent += '  ·  ' + item.error;

  const btns = document.createElement('div');
  btns.className = 'dlrow-btns';

  const mk = (act, title, icon) => {
    const b = document.createElement('button');
    b.className = 'nav';
    b.title = title;
    b.innerHTML = svg(icon, 15);
    b.addEventListener('click', () => bridge.downloadAction(item.id, act));
    btns.appendChild(b);
    return b;
  };

  if (item.state === 'downloading') mk('pause', 'Tạm dừng', DL_ICON.pause);
  if (item.state === 'paused') mk('resume', 'Tiếp tục', DL_ICON.play);
  if (item.state === 'failed' || item.state === 'cancelled' || item.state === 'interrupted') {
    mk('retry', 'Tải lại', DL_ICON.retry);
  }
  if (item.state === 'downloading' || item.state === 'paused' || item.state === 'queued') {
    mk('cancel', 'Hủy', DL_ICON.close);
  } else if (item.savePath) {
    mk('open', 'Mở file', DL_ICON.open);
    mk('show', 'Xem trong thư mục', DL_ICON.folder);
  }
  if (!item.state || item.state === 'completed' || item.state === 'cancelled') {
    mk('remove', 'Xóa khỏi danh sách', DL_ICON.close);
  }

  body.append(name, meta, btns);
  row.appendChild(body);
  return row;
}

function paintDownloads(items, query) {
  const filtered = query
    ? items.filter((i) => (i.filename || '').toLowerCase().includes(query) ||
        (i.url || '').toLowerCase().includes(query))
    : items;

  const dangChay = items.filter((i) => i.state === 'downloading').length;
  const xong = items.filter((i) => i.state === 'completed').length;
  els.dlCount.textContent = items.length
    ? `${items.length} mục · ${dangChay} đang tải · ${xong} xong`
    : '';

  if (!filtered.length) {
    els.intDlList.replaceChildren(Object.assign(document.createElement('div'), {
      className: 'empty',
      textContent: query ? 'Không tìm thấy mục nào.' : 'Chưa có tải về nào.',
    }));
    return;
  }
  els.intDlList.replaceChildren(...filtered.map(dlRow));
}

/** Cap nhat nhanh khi co muc tai ve moi doi trang thai. */
function patchDownloadRow(info) {
  if (els.intpage.hidden || els.intpage.dataset.page !== 'downloads') return;
  const row = els.intDlList.querySelector(`[data-dl="${info.id}"]`);
  if (!row) return refreshDownloadsPage();
  row.replaceWith(dlRow(info));
}

/** Ve lai trang nova://downloads neu dang mo. */
function refreshDownloadsPage() {
  if (els.intpage.hidden || els.intpage.dataset.page !== 'downloads') return;
  renderInternalPage(activeTab());
}

/**
 * Ve lai hai muc menu chan quang cao.
 * Muc nao dang chay phai hien ro con bao nhieu cai da chan - neu khong,
 * nguoi dung khong biet no dang hoat dong hay khong.
 */
function renderAdblockMenu() {
  const toggle = document.querySelector('.mi[data-act="adblock"]');
  if (toggle) {
    const n = adblockState.blocked || 0;
    const phan = adblockState.enabled
      ? (adblockState.ready
        ? 'Chặn quảng cáo — đã chặn ' + n
        : 'Chặn quảng cáo — đang lỗi')
      : 'Chặn quảng cáo (tắt)';
    toggle.lastChild.textContent = ' ' + phan;
  }
  const full = document.querySelector('.mi[data-act="adblockFull"]');
  if (full) {
    full.lastChild.textContent = adblockState.lists === 'full'
      ? ' Danh sách chặn: đầy đủ'
      : ' Danh sách chặn: nhẹ';
  }
  const rst = document.querySelector('.mi[data-act="adblockReset"]');
  if (rst) rst.lastChild.textContent = ' Đặt lại bộ đếm đã chặn';
}

function dayLabel(ts) {
  const d = new Date(ts);
  const now = new Date();
  const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  if (diffDays === 0) return 'Hôm nay';
  if (diffDays === 1) return 'Hôm qua';
  if (diffDays < 7) return `${diffDays} ngày trước`;
  return d.toLocaleDateString('vi-VN', { day: 'numeric', month: 'long', year: 'numeric' });
}

function paintHistory(items, query) {
  const filtered = query
    ? items.filter((i) => (i.title || '').toLowerCase().includes(query) || i.url.toLowerCase().includes(query))
    : items;

  if (!filtered.length) {
    els.intList.replaceChildren(Object.assign(document.createElement('div'), {
      className: 'empty',
      textContent: query ? 'Không tìm thấy mục nào.' : 'Chưa có lịch sử.',
    }));
    return;
  }

  const frag = document.createDocumentFragment();
  let lastDay = '';
  for (const item of filtered) {
    const label = dayLabel(item.visitedAt);
    if (label !== lastDay) {
      lastDay = label;
      const h = document.createElement('div');
      h.className = 'int-day';
      h.textContent = label;
      frag.appendChild(h);
    }
    const row = document.createElement('div');
    row.className = 'row';

    const ico = document.createElement('span');
    ico.className = 'ico';
    ico.innerHTML = svg(ICON.link);

    const txt = document.createElement('div');
    txt.className = 'txt';
    const t = document.createElement('div');
    t.className = 't';
    t.textContent = item.title || item.url;
    const u = document.createElement('div');
    u.className = 'u';
    const time = new Date(item.visitedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    u.textContent = `${hostOf(item.url)} · ${time}`;
    txt.append(t, u);

    const del = document.createElement('button');
    del.className = 'del';
    del.innerHTML = svg(DL_ICON.close, 14);
    del.title = 'Xóa khỏi lịch sử';
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      const updated = await bridge.removeHistory(item.url);
      paintHistory(updated, els.intQ.value.trim().toLowerCase());
    });

    row.append(ico, txt, del);
    row.addEventListener('click', () => bridge.go(state.activeId, item.url));
    frag.appendChild(row);
  }
  els.intList.replaceChildren(frag);
}

function render() {
  renderTabs();
  renderToolbar();
  renderSlots();
  renderNewTab();
  renderInternalPage(activeTab());
  applyTheme();
  applyLayout();
  applyKiosk();
  const asleep = state.tabs.filter((t) => t.asleep).length;
  els.meminfo.textContent = asleep ? `💤 ${asleep}` : '';
  updateStatusBar();
  if (els.panel.hidden === false) refreshPanel();
}

// ---------------------------------------------------------------------------
// dieu huong
// ---------------------------------------------------------------------------

/** Luon qua main process: main chuan hoa "facebook.com" thanh https://... */
function navigateTo(tabId, input, opts) {
  bridge.go(tabId, input, opts);
}

function applyNavigate(tabId, url) {
  // chi tai trang that trong webview; trang noi bo va trang moi do giao dien ve
  if (!/^(https?|file):/i.test(url)) return;
  const wv = views.get(tabId);
  if (wv) wv.loadURL(url);
}

/** Enter tu thanh dia chi / o trang moi — danh dau trang goc (Back dong tab). */
function submitUrl(value) {
  const text = (value ?? els.url.value).trim();
  if (!text) return;
  hideSuggestions();
  els.url.blur();
  const tab = activeTab();
  // o che do kiosk: chi mo duoc trang trong danh sach cho phep
  if (kiosk && kiosk.enabled && kiosk.blockOmnibox) {
    const list = kiosk.homepages || [];
    const allowed = list.some((h) => text === h || text.startsWith(h.replace(/\/$/, '')));
    if (!allowed && !/^(https?:\/\/)?localhost|^[\w-]+(\.[\w-]+)+/i.test(text)) {
      toast('Chi mo duoc dia chi da duoc phep');
      return;
    }
  }
  if (tab) navigateTo(tab.id, text, { fromAddressBar: true });
}

function applyZoom(delta) {
  const wv = activeView();
  const tab = activeTab();
  if (!wv || !tab) return;
  const next = Math.max(-3, Math.min(4, (zoom.get(tab.id) || 0) + delta));
  zoom.set(tab.id, next);
  wv.setZoomLevel(next);
}

function doAction(action) {
  const wv = activeView();
  const tab = activeTab();
  switch (action) {
    case 'back': {
      // Luon qua main: tabs-bottom UX (goc thanh dia chi / feature) dong tab.
      // Khong goi wv.goBack() o day — se bo qua closeToBrowserTab.
      if (tab) bridge.back(tab.id);
      break;
    }
    case 'forward':
      if (tab) bridge.forward(tab.id);
      else if (wv && wv.canGoForward()) wv.goForward();
      break;
    case 'reload': if (wv) wv.reload(); break;
    case 'hardReload': if (wv) wv.reloadIgnoringCache(); break;
    case 'stop': if (wv) wv.stop(); break;
    case 'home': if (tab) bridge.go(tab.id, ''); break;
    case 'sleep': if (tab) bridge.sleepTab(tab.id); break;
    case 'zoomIn': applyZoom(0.25); break;
    case 'zoomOut': applyZoom(-0.25); break;
    case 'zoomReset':
      if (tab) zoom.set(tab.id, 0);
      if (wv) wv.setZoomLevel(0);
      break;
    default: break;
  }
}

// ---------------------------------------------------------------------------
// goi y
// ---------------------------------------------------------------------------

function showSuggestions(list) {
  sugItems = list;
  sugIndex = -1;
  if (!list.length) return hideSuggestions();
  const frag = document.createDocumentFragment();
  list.forEach((item, i) => {
    const el = document.createElement('div');
    el.className = 'sug';
    el.dataset.index = String(i);
    const ico = document.createElement('span');
    ico.className = 'ico';
    ico.innerHTML = svg(ICON.search, 16);
    const txt = document.createElement('div');
    txt.className = 'txt';
    const t = document.createElement('div');
    t.className = 't';
    t.textContent = item.title || item.url;
    const u = document.createElement('div');
    u.className = 'u';
    u.textContent = prettyUrl(item.url);
    txt.append(t, u);
    el.append(ico, txt);
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      submitUrl(item.url);
    });
    frag.appendChild(el);
  });
  els.suggestions.replaceChildren(frag);
  els.suggestions.hidden = false;
}

function hideSuggestions() {
  els.suggestions.hidden = true;
  els.suggestions.replaceChildren();
  sugItems = [];
  sugIndex = -1;
}

function moveSuggestion(delta) {
  if (!sugItems.length) return;
  const nodes = [...els.suggestions.children];
  if (sugIndex >= 0 && nodes[sugIndex]) nodes[sugIndex].classList.remove('sel');
  sugIndex = (sugIndex + delta + sugItems.length) % sugItems.length;
  const node = nodes[sugIndex];
  if (!node) return;
  node.classList.add('sel');
  node.scrollIntoView({ block: 'nearest' });
  els.url.value = sugItems[sugIndex].url;
}

const runSuggest = debounce(async (query) => {
  const token = ++searchToken;
  const items = await bridge.searchHistory(query, 8);
  if (token !== searchToken) return;
  showSuggestions(items);
}, 90);

// ---------------------------------------------------------------------------
// menu + bang dieu huong
// ---------------------------------------------------------------------------

function closeMenu() {
  els.menu.hidden = true;
}

function toggleMenu() {
  els.menu.hidden = !els.menu.hidden;
}

function closePanel() {
  panelMode = null;
  els.panel.hidden = true;
}

async function renderBookmarkList(items) {
  els.panelList.replaceChildren(
    ...(items.length
      ? items.map((b) => rowEl(b.title, b.url, (url) => {
          closePanel();
          closeMenu();
          navigateTo(state.activeId, url);
        }, async (url) => {
          const updated = await bridge.removeBookmark(url);
          renderBookmarkList(updated);
        }))
      : [Object.assign(document.createElement('div'), { className: 'empty', textContent: 'Chưa có yêu thích.' })]),
  );
}

async function refreshPanel() {
  if (!panelMode) return;
  if (panelMode === 'bookmarks') {
    renderBookmarkList(await bridge.listBookmarks());
  } else {
    const items = await bridge.listHistory(60);
    els.panelList.replaceChildren(
      ...(items.length
        ? items.map((h) => rowEl(h.title, h.url, (url) => {
            closePanel();
            closeMenu();
            navigateTo(state.activeId, url);
          }))
        : [Object.assign(document.createElement('div'), { className: 'empty', textContent: 'Chưa có lịch sử.' })]),
    );
  }
}

function openPanel(mode) {
  closeMenu();
  if (panelMode === mode) return closePanel();
  panelMode = mode;
  els.panelTitle.textContent = mode === 'bookmarks' ? 'Yêu thích' : 'Lịch sử';
  els.panelClear.hidden = mode !== 'history';
  els.panel.hidden = false;
  refreshPanel();
}

// ---------------------------------------------------------------------------
// tai xuong
// ---------------------------------------------------------------------------

const dlItems = new Map();

function bytes(n) {
  if (!n || n < 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v < 10 && i > 0 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

/** Trang thai chan quang cao, cap nhat tu main. */
let adblockState = { enabled: false, ready: false, blocked: 0, lists: 'light' };

const DL_ICON = {
  open: 'M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
  folder: 'M20 6h-8l-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2zm0 12H4V8h16v10z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
  play: 'M8 5v14l11-7z',
  retry: 'M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.75 10h-2.1A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
};

function renderDownloads() {
  els.dlList.replaceChildren(
    ...[...dlItems.values()].map((d) => {
      const item = document.createElement('div');
      const finished = d.state === 'completed' || d.state === 'failed' || d.state === 'cancelled';
      item.className = 'dl-item' + (finished ? ' done' : '');

      const txt = document.createElement('div');
      txt.className = 'txt';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = d.filename;
      const meta = document.createElement('div');
      meta.className = 'meta';
      if (d.state === 'completed') meta.textContent = 'Da tai xong';
      else if (d.state === 'failed') meta.textContent = 'That bai';
      else if (d.state === 'cancelled') meta.textContent = 'Da huy';
      else meta.textContent = d.total ? `${bytes(d.received)} / ${bytes(d.total)}` : bytes(d.received);
      const bar = document.createElement('div');
      bar.className = 'bar';
      const fill = document.createElement('i');
      const pct = d.total ? Math.min(100, (d.received / d.total) * 100) : 100;
      fill.style.width = pct.toFixed(1) + '%';
      bar.appendChild(fill);
      txt.append(name, meta, bar);

      const acts = document.createElement('div');
      acts.className = 'acts';
      const add = (icon, title, action) => {
        const b = document.createElement('button');
        b.innerHTML = svg(icon, 18);
        b.title = title;
        b.addEventListener('click', () => bridge.downloadAction(d.id, action));
        acts.appendChild(b);
      };
      if (d.state === 'downloading') add(DL_ICON.close, 'Huy', 'cancel');
      else if (d.state === 'completed') {
        add(DL_ICON.open, 'Mo', 'open');
        add(DL_ICON.folder, 'Hien trong thu muc', 'show');
      }
      add(DL_ICON.close, 'Xoa khoi danh sach', 'dismiss');

      item.append(txt, acts);
      return item;
    }),
  );
  els.downloads.hidden = dlItems.size === 0;
}

function upsertDownload(info) {
  dlItems.set(info.id, Object.assign(dlItems.get(info.id) || {}, info));
  renderDownloads();
  // Trang nova://downloads cung phai cap nhat theo neu dang mo, neu khong
  // danh sach chi "dong" lai khi nguoi dung tu go lai bang tay.
  if (!els.intpage.hidden && els.intpage.dataset.page === 'downloads') {
    const row = els.intDlList.querySelector(`[data-dl="${info.id}"]`);
    if (row) row.replaceWith(dlRow(info));
    else renderInternalPage(activeTab());
  }
}

// ---------------------------------------------------------------------------
// nhap bookmark / lich su tu trinh duyet khac
// ---------------------------------------------------------------------------

let importSources = [];

async function openImport() {
  closeMenu();
  els.importModal.hidden = false;
  els.importList.replaceChildren(Object.assign(document.createElement('div'), {
    className: 'empty',
    textContent: 'Đang tìm…',
  }));

  let result;
  try {
    result = await bridge.scanImport();
  } catch (err) {
    els.importList.replaceChildren(Object.assign(document.createElement('div'), {
      className: 'empty',
      textContent: 'Lỗi: ' + err.message,
    }));
    return;
  }

  importSources = result.sources;
  if (!importSources.length) {
    els.importList.replaceChildren(Object.assign(document.createElement('div'), {
      className: 'empty',
      textContent: 'Không tìm thấy dữ liệu Edge/Chrome/Brave/Vivaldi/Opera trên máy.',
    }));
    return;
  }

  els.importList.replaceChildren(
    ...importSources.map((s) => {
      const row = document.createElement('label');
      row.className = 'row';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = true;
      cb.dataset.key = s.key;

      const txt = document.createElement('div');
      txt.className = 'txt';
      const t = document.createElement('div');
      t.className = 't';
      t.textContent = s.browser + (s.profile ? ' — ' + s.profile : '');
      const u = document.createElement('div');
      u.className = 'u';
      u.textContent = `${s.bookmarkCount} bookmark` + (s.historyCount >= 0 ? ` · ${s.historyCount} mục lịch sử` : ' · không đọc được lịch sử');
      txt.append(t, u);

      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = s.historyCount >= 0 ? 'OK' : 'chỉ bookmark';

      row.append(cb, txt, badge);
      row.addEventListener('click', (e) => {
        if (e.target !== cb) cb.checked = !cb.checked;
      });
      return row;
    }),
  );
  els.impHist.disabled = !result.canReadHistory;
  if (!result.canReadHistory) {
    els.impHist.checked = false;
    els.importNote.textContent = 'Bản Node này không có node:sqlite → chỉ nhập được bookmark';
  } else {
    els.importNote.textContent = '';
  }
}

function closeImport() {
  els.importModal.hidden = true;
}

async function runImport() {
  const keys = [...els.importList.querySelectorAll('input:checked')].map((i) => i.dataset.key);
  if (!keys.length) return toast('Chưa chọn nguồn nào');
  const btn = $('#import-run');
  btn.disabled = true;
  btn.textContent = 'Đang nhập…';
  try {
    const r = await bridge.runImport({
      keys,
      wantBookmarks: els.impBm.checked,
      wantHistory: els.impHist.checked,
    });
    closeImport();
    renderNewTab();
    toast(`Đã nhập ${r.bookmarks} bookmark và ${r.history} mục lịch sử`);
  } catch (err) {
    toast('Lỗi khi nhập: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Nhập';
  }
}

$('#dl-close').addEventListener('click', () => { dlItems.clear(); renderDownloads(); });
$('#dl-clear').addEventListener('click', () => { dlItems.clear(); renderDownloads(); });

$('#import-cancel').addEventListener('click', closeImport);
$('#import-run').addEventListener('click', runImport);
els.importModal.addEventListener('click', (e) => {
  if (e.target === els.importModal) closeImport();
});

// ---------------------------------------------------------------------------
// CU CHI: vuot mep phai de lui + keo xuong de tai lai
//
// Luu y quan trong: khi giu chuot keo qua <webview>, Chromium bat dau keo
// native (drag & drop) va ban "pointercancel", lam cu chi bi bo giua chung.
// Vay vich phai chan tai goc: preventDefault tren pointerdown, va nghe
// pointermove/pointerup o cap window thay vi dua vao pointer capture.
// ------------------------------------------------------------------------

const SWIPE_TRIGGER = 70;  // vuot ngan nhat de lui trang
const SWIPE_MAX_Y = 70;    // lech doc toi da, tranh nham voi cuon trang
const PULL_TRIGGER = 70;   // keo xuong nhat de tai lai trang

let gesture = null; // { kind: 'swipe'|'pull', x, y, dx, dy, armed }

function swipeStart(e) {
  if (document.body.classList.contains('no-swipe')) return;
  const strip = $('#swipe-strip').getBoundingClientRect();
  if (e.clientX < strip.left) return;
  e.preventDefault(); // chan keo native + boi chon van ban
  // BAT BUOC: khong capture thi chuyen chuot sang <webview> la host mat
  // su kien pointermove ngay o chong duoi day
  try { e.target.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  // noi dai ngay khi bat dau: chu keo ra ngoiai dai se bi <webview> chem lai,
  // host khong nhan them su kien nao (ke ca pointerup)
  e.target.classList.add('active');
  gesture = { kind: 'swipe', x: e.clientX, y: e.clientY, dx: 0 };
  els.swipeHint.hidden = false;
  els.swipeHint.classList.add('on');
}

function pullStart(e) {
  if (document.body.classList.contains('no-pull')) return;
  const tab = activeTab();
  if (!tab || tab.isStart || tab.internal || tab.asleep) return;
  e.preventDefault();
  try { e.target.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  e.target.classList.add('active');
  gesture = { kind: 'pull', x: e.clientX, y: e.clientY, dy: 0 };
  els.pullHint.hidden = false;
  els.pullHint.classList.add('on');
}

function gestureMove(e) {
  if (!gesture) return;
  const dx = e.clientX - gesture.x;
  const dy = e.clientY - gesture.y;

  if (gesture.kind === 'swipe') {
    if (Math.abs(dy) > SWIPE_MAX_Y && Math.abs(dy) > Math.abs(dx)) return gestureEnd(false);
    if (dx > 0) return gestureEnd(false);      // vuot sang phai khong phai lui
    gesture.dx = dx;
    const pct = Math.min(1, -dx / SWIPE_TRIGGER);
    els.swipeHint.style.transform = 'translateX(' + (-16 * pct) + 'px)';
    return;
  }

  // keo xuong
  if (dy < 0) return gestureEnd(false);
  gesture.dy = dy;
  const pct = Math.min(1, dy / PULL_TRIGGER);
  els.pullHint.classList.toggle('armed', pct >= 1);
  els.pullHint.style.transform = 'translateY(' + Math.min(70, 8 + dy * 0.55) + 'px)';
}

function gestureEnd() {
  if (!gesture) return;
  const g = gesture;
  gesture = null;

  $('#swipe-strip').classList.remove('active');
  $('#pull-strip').classList.remove('active');
  els.swipeHint.classList.remove('on');
  els.swipeHint.style.transform = '';
  els.pullHint.classList.remove('on', 'armed');
  els.pullHint.style.transform = '';
  setTimeout(() => {
    if (!gesture) { els.swipeHint.hidden = true; els.pullHint.hidden = true; }
  }, 220);

  if (g.kind === 'swipe') {
    if (-g.dx < SWIPE_TRIGGER) return;
    const tab = activeTab();
    if (!tab || tab.isStart) return toast('Khong co trang truoc de lui');
    doAction('back');
    return;
  }

  if (g.dy < PULL_TRIGGER) return;
  const tab = activeTab();
  if (!tab) return;
  els.pullHint.hidden = false;
  els.pullHint.classList.add('on', 'spinning');
  setTimeout(() => els.pullHint.classList.remove('spinning'), 1200);
  setTimeout(() => { els.pullHint.classList.remove('on'); els.pullHint.hidden = true; }, 1000);
  const wv = views.get(tab.id);
  if (wv) wv.reload();
  else bridge.go(tab.id, tab.url);
}

$('#swipe-strip').addEventListener('pointerdown', swipeStart);
$('#pull-strip').addEventListener('pointerdown', pullStart);
window.addEventListener('pointermove', gestureMove);
window.addEventListener('pointerup', gestureEnd);
window.addEventListener('pointercancel', gestureEnd);
// khoi duong keo chuot thi dung luon, tranh tro lai trang dang bam
window.addEventListener('mousedown', (e) => {
  if (gesture) e.preventDefault();
}, true);

// ---------------------------------------------------------------------------
// tim trong trang + thong bao
// ---------------------------------------------------------------------------

function openFind() {
  closeMenu();
  els.findbar.hidden = false;
  els.findInput.focus();
  els.findInput.select();
}

function closeFind() {
  els.findbar.hidden = true;
  bridge.endFind(state.activeId);
  els.url.focus();
}


function shortMsg(x) {
  const s = (x && (x.message || String(x))) || '';
  return s.length > 90 ? s.slice(0, 88) + '...' : s;
}

// ---------------------------------------------------------------------------
// loi o renderer: cung phai thay, khong phai bo qua
// ---------------------------------------------------------------------------

// Bo qua loi la cach nhanh nhat de bien mot cai loi thanh mot loi rat nho.
// Loi cua app thi lo "cua so bi treo" - ca app van chay, ca nhung tab khac
// van mo, chi la hanh dong do khong tac dung. Nguoi dung khong bao gio,
// va chinh ta cung khong bao.
window.addEventListener('unhandledrejection', (e) => {
  toast('Lỗi: ' + shortMsg(e.reason));
});
window.addEventListener('error', (e) => {
  if (e && e.message) toast('Lỗi: ' + shortMsg(e.message));
});

function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3000);
}

// ---------------------------------------------------------------------------
// dong ho
// ---------------------------------------------------------------------------

function tickClock() {
  const now = new Date();
  els.clock.textContent = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  els.clock.title = now.toLocaleDateString('vi-VN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

// ---------------------------------------------------------------------------
// su kien
// ---------------------------------------------------------------------------

const MENU_ACTIONS = {
  newtab: () => bridge.newTab(),
  adblock: async () => {
    closeMenu();
    const s = await bridge.adblockToggle();
    adblockState = s;
    renderAdblockMenu();
    if (s.enabled) {
      toast(s.ready
        ? `Da bat chan quang cao${s.blocked ? ' (' + s.blocked + ' da chan)' : ''}`
        : 'Khong bat duoc: ' + s.lastError);
    } else {
      toast('Da tat chan quang cao');
    }
  },
  adblockFull: async () => {
    closeMenu();
    const s = await bridge.adblockLists(state.settings.adBlockLists === 'full' ? 'light' : 'full');
    adblockState = s;
    renderAdblockMenu();
    toast(s.lists === 'full' ? 'Dung bo danh sach day du' : 'Dung bo danh sach nhe');
  },
  adblockReset: async () => {
    closeMenu();
    const s = await bridge.adblockReset();
    adblockState = s;
    renderAdblockMenu();
    toast('Da dat lai bo dem');
  },
  telemetry: async () => {
    closeMenu();
    const next = state.settings.telemetry !== true;
    await bridge.telemetrySet(next);
    toast(next
      ? 'Đã bật thống kê (không gửi tên, đường dẫn hay tìm kiếm)'
      : 'Đã tắt thống kê');
  },
  statusbar: () => {
    closeMenu();
    const next = state.settings.statusBar === false;
    bridge.setSettings({ statusBar: next });
    toast(next ? 'Đã hiện thanh trạng thái' : 'Đã ẩn thanh trạng thái');
  },
  bgdl: () => {
    closeMenu();
    const next = state.settings.keepDownloadingOnClose === false;
    bridge.setSettings({ keepDownloadingOnClose: next });
    toast(next ? 'Đã bật tải nền khi đóng trình duyệt' : 'Đã tắt tải nền');
  },
  update: async () => {
    closeMenu();
    toast('Đang kiểm tra bản cập nhật…');
    const s = await bridge.checkUpdate();
    if (s.status === 'current') toast('Bạn đang dùng bản mới nhất');
    else if (s.status === 'dev') toast('Bản chạy thử không tự cập nhật');
    else if (s.status === 'ready') toast('Đã tải xong, thoát app để cài');
    else if (s.status === 'error') toast('Không kiểm tra được: ' + s.error);
  },
  reopen: () => bridge.reopenClosed(),
  bookmarks: () => openPanel('bookmarks'),
  history: () => openPanel('history'),
  extensions: () => {
    const t = activeTab();
    if (t) bridge.go(t.id, 'nova://extensions');
  },
  reader: () => { closeMenu(); bridge.toggleReader(state.activeId); },
  viewSource: () => { closeMenu(); bridge.viewSource(state.activeId); },
  devtools: () => { closeMenu(); bridge.pageDevTools(state.activeId); },
  sleep: () => { closeMenu(); bridge.sleepTab(state.activeId); },
  zoomIn: () => { closeMenu(); doAction('zoomIn'); },
  zoomOut: () => { closeMenu(); doAction('zoomOut'); },
  zoomReset: () => { closeMenu(); doAction('zoomReset'); },
  clearHistory: async () => {
    closeMenu();
    await bridge.clearHistory();
    renderNewTab();
    toast('Đã xóa lịch sử');
  },
  import: openImport,
  pin: () => {
    closeMenu();
    const tab = activeTab();
    if (tab) bridge.pinTab(tab.id, !tab.pinned);
  },
  incognito: () => {
    closeMenu();
    bridge.newIncognitoTab();
  },
  tabspos: () => {
    closeMenu();
    const next = (state.settings.tabsPosition === 'top') ? 'bottom' : 'top';
    bridge.setSettings({ tabsPosition: next });
    toast(next === 'top' ? 'Đã chuyển tab lên trên' : 'Đã chuyển tab xuống dưới');
  },
  swipe: () => {
    closeMenu();
    const next = state.settings.swipeBack === false;
    bridge.setSettings({ swipeBack: next });
    toast(next ? 'Đã bật vuốt mép phải để lui' : 'Đã tắt vuốt mép phải');
  },
  pull: () => {
    closeMenu();
    const next = state.settings.pullRefresh === false;
    bridge.setSettings({ pullRefresh: next });
    toast(next ? 'Đã bật kéo xuống để tải lại' : 'Đã tắt kéo xuống để tải lại');
  },
};

els.menu.addEventListener('click', (e) => {
  // dong menu voi BAT KY click ben trong, ke ca nut doi giao dien / cong cu tim kiem
  closeMenu();
  const item = e.target.closest('.mi[data-act]');
  if (!item) return;
  const action = MENU_ACTIONS[item.dataset.act];
  if (action) action();
});
els.extAdd.addEventListener('click', async () => {
  const r = await bridge.loadExtension();
  if (r && r.error) els.extNote.textContent = r.error;
  renderExtensions();
});
if (els.pluginAddLocal) {
  els.pluginAddLocal.addEventListener('click', async () => {
    const r = await bridge.pluginInstallLocal();
    if (r && r.error) toast(r.error);
    else if (r && r.ok) toast('Đã cài plugin ' + r.id);
    renderExtensions();
  });
}
els.srcCopy.addEventListener('click', async () => {
  const text = els.intSrcCode.textContent || '';
  if (!text) return toast('Không có mã nguồn để sao chép');
  try {
    await navigator.clipboard.writeText(text);
    toast('Đã sao chép mã nguồn');
  } catch {
    toast('Không sao chép được');
  }
});
els.themeSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-theme]');
  if (b) setTheme(b.dataset.theme);
});
els.engineSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-engine]');
  if (!b) return;
  closeMenu();
  bridge.setSettings({ searchEngine: b.dataset.engine });
  toast('Công cụ tìm kiếm: ' + b.textContent);
});

els.newTab.addEventListener('click', () => { closeMenu(); bridge.newTab(); });

/** Double-click khoang trong thanh tab (phia sau / ben canh tab) -> tab moi. */
function openTabOnStripDblClick(e) {
  if (e.target.closest('.tab') || e.target.closest('#new-tab')) return;
  if (kiosk && kiosk.enabled && kiosk.blockNewTab) return;
  closeMenu();
  bridge.newTab();
}
els.tabs.addEventListener('dblclick', openTabOnStripDblClick);
$('#tabstrip').addEventListener('dblclick', openTabOnStripDblClick);
els.back.addEventListener('click', () => doAction('back'));
els.forward.addEventListener('click', () => doAction('forward'));
els.home.addEventListener('click', () => doAction('home'));
$('#btn-menu').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(); });
$('#btn-profile').addEventListener('click', () => toast('Đăng nhập chưa hỗ trợ trong bản này'));
els.reload.addEventListener('click', () => {
  const tab = activeTab();
  if (!tab) return;
  const wv = views.get(tab.id);
  if (wv) {
    if (wv.isLoading()) wv.stop();
    else wv.reload();
  } else if (tab.asleep) {
    navigateTo(tab.id, tab.url);
  }
});
els.star.addEventListener('click', () => bridge.toggleBookmark(state.activeId));
els.reader.addEventListener('click', () => bridge.toggleReader(state.activeId));
els.panelClose.addEventListener('click', closePanel);
els.panelClear.addEventListener('click', async () => {
  await bridge.clearHistory();
  refreshPanel();
  renderNewTab();
});
els.meminfo.addEventListener('click', () => bridge.collectGarbage());

document.addEventListener('click', (e) => {
  if (els.menu.hidden) return;
  if (!els.menu.contains(e.target)) closeMenu();
});

els.url.addEventListener('focus', () => { els.omnibox.classList.add('focused'); els.url.select(); });
els.url.addEventListener('blur', () => {
  els.omnibox.classList.remove('focused');
  setTimeout(() => hideSuggestions(), 120);
});
els.url.addEventListener('input', () => runSuggest(els.url.value));
els.url.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (sugIndex >= 0 && sugItems[sugIndex]) submitUrl(sugItems[sugIndex].url);
    else submitUrl();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    if (!els.suggestions.hidden) hideSuggestions();
    else {
      const tab = activeTab();
      if (tab) els.url.value = tab.isStart ? '' : prettyUrl(tab.url);
      els.url.blur();
    }
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (els.suggestions.hidden) runSuggest(els.url.value);
    moveSuggestion(e.key === 'ArrowDown' ? 1 : -1);
  } else if (e.key === 'Tab') {
    hideSuggestions();
  }
});

els.intQ.addEventListener('input', debounce(async () => {
  const items = await bridge.listHistory(500);
  paintHistory(items, els.intQ.value.trim().toLowerCase());
}, 140));
/**
 * Bao cho main biet nguoi dung con dung may khong.
 * Kiosk dua ve trang chu sau khi het gio khong hoat dong.
 */
let lastPing = 0;
function pingActivity() {
  const now = Date.now();
  if (now - lastPing < 5000) return;
  lastPing = now;
  bridge.activity();
}
document.addEventListener('pointerdown', pingActivity, { capture: true });
document.addEventListener('keydown', pingActivity, { capture: true });
document.addEventListener('wheel', pingActivity, { capture: true, passive: true });

els.intQ.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    els.intQ.value = '';
    paintHistory([], '');
    els.intQ.blur();
  }
});

els.intDlQ.addEventListener('input', debounce(async () => {
  paintDownloads(await bridge.listDownloads(), els.intDlQ.value.trim().toLowerCase());
}, 150));

els.intDlQ.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    els.intDlQ.value = '';
    bridge.listDownloads().then((items) => paintDownloads(items, ''));
    els.intDlQ.blur();
  }
});

// Tam dung / tiep tuc ca danh sach
$('#dl-toggle-all').addEventListener('click', async () => {
  const items = await bridge.listDownloads();
  const dang = items.filter((i) => i.state === 'downloading');
  const canTiep = items.filter((i) => i.state === 'paused');
  if (dang.length) {
    for (const i of dang) bridge.downloadAction(i.id, 'pause');
    toast(`Đã tạm dừng ${dang.length} tải về`);
  } else if (canTiep.length) {
    for (const i of canTiep) bridge.downloadAction(i.id, 'resume');
    toast(`Đã tiếp tục ${canTiep.length} tải về`);
  }
});

// Chi xoa nhung muc da ket thuc
$('#dl-done-clear').addEventListener('click', async () => {
  await bridge.clearDownloads(false);
  toast('Đã xóa các mục đã xong');
});

// Dan danh sach URL: moi dong mot link
$('#dl-urls-go').addEventListener('click', async () => {
  const raw = els.dlUrls.value.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
  const links = raw.filter((x) => /^https?:\/\//i.test(x));
  const bo = raw.length - links.length;
  if (!links.length) {
    toast(bo ? 'Không có đường dẫn hợp lệ' : 'Dán đường dẫn vào trước');
    return;
  }
  await bridge.startDownloads(links);
  els.dlUrls.value = '';
  toast(bo
    ? `Đã thêm ${links.length} link, bỏ qua ${bo} dòng không hợp lệ`
    : `Đã thêm ${links.length} link vào hàng đợi`);
});

els.ntForm.addEventListener('submit', (e) => {
  e.preventDefault();
  submitUrl(els.ntInput.value);
});
els.ntInput.addEventListener('input', () => runSuggest(els.ntInput.value));
els.ntInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (els.suggestions.hidden) runSuggest(els.ntInput.value);
    moveSuggestion(e.key === 'ArrowDown' ? 1 : -1);
  } else if (e.key === 'Escape') {
    hideSuggestions();
    els.ntInput.blur();
  }
});

els.findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    bridge.find(state.activeId, els.findInput.value, !e.shiftKey);
  } else if (e.key === 'Escape') {
    closeFind();
  }
});
$('#find-next').addEventListener('click', () => bridge.find(state.activeId, els.findInput.value, true));
$('#find-prev').addEventListener('click', () => bridge.find(state.activeId, els.findInput.value, false));
$('#find-close').addEventListener('click', closeFind);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!els.menu.hidden) closeMenu();
    else if (!els.panel.hidden) closePanel();
  }
});

// ---------------------------------------------------------------------------
// su kien tu main process
// ---------------------------------------------------------------------------

let renderQueued = false;
let lastRenderKey = '';

/** Key cau truc tab — doi url/isStart/active moi full render. Title/favicon khong nam trong key. */
function tabsStructureKey(s) {
  return (s.tabs || []).map((t) => [
    t.id, t.url, t.isStart || 0, t.asleep || 0, t.pinned || 0, t.incognito || 0,
    t.internal || '', t.canGoBack || 0, t.canGoForward || 0, t.reader || 0,
  ].join(':')).join('|') + '#' + (s.activeId || '');
}

/** Chi cap nhat chu/favicon/loading tren tab bar — khong rebuild slot/webview (tiet CPU). */
function paintChrome(s) {
  const byId = new Map((s.tabs || []).map((t) => [t.id, t]));
  for (const el of els.tabs.children) {
    const tab = byId.get(el.dataset.id);
    if (!tab) continue;
    el.classList.toggle('active', tab.id === s.activeId);
    el.classList.toggle('loading', !!tab.loading);
    el.classList.toggle('asleep', !!tab.asleep);
    el.classList.toggle('pinned', !!tab.pinned);
    el.classList.toggle('incognito', !!tab.incognito);
    const title = el.querySelector('.title');
    if (title) title.textContent = tab.title || prettyUrl(tab.url) || 'Trang mới';
    const fav = el.querySelector('.fav');
    if (fav && !tab.asleep) {
      const next = tab.favicon || (!tab.isStart ? faviconFor(tab.url) : '');
      if (next && fav.getAttribute('src') !== next) fav.setAttribute('src', next);
    }
  }
  renderToolbar();
  updateStatusBar();
}

bridge.onTabsUpdate((next) => {
  state = next;
  const structKey = tabsStructureKey(next);
  if (structKey === lastRenderKey) {
    paintChrome(next);
    return;
  }
  if (renderQueued) {
    lastRenderKey = structKey;
    return;
  }
  renderQueued = true;
  lastRenderKey = structKey;
  requestAnimationFrame(() => {
    renderQueued = false;
    lastRenderKey = tabsStructureKey(state);
    render();
  });
});
bridge.onToast(toast);
bridge.onRebindTabs(rebindTabs);
bridge.onDownload(upsertDownload);
bridge.onDownloadRemove((payload) => {
  dlItems.delete(payload.id);
  renderDownloads();
  refreshDownloadsPage();
});
bridge.onDownloadsCleared(() => {
  dlItems.clear();
  renderDownloads();
  refreshDownloadsPage();
});

// Tray bam "Xem tai ve" -> mo thang trang nova://downloads
bridge.onOpenInternal(({ url }) => {
  const tab = state.tabs.find((t) => t.id === state.activeId);
  if (tab) navigateTo(tab.id, url);
});
bridge.onAdblockState((s) => {
  adblockState = s;
  renderAdblockMenu();
});

bridge.onStatus((url) => {
  hoverUrl = url || '';
  updateStatusBar();
});
bridge.onTheme((dark) => {
  darkQuery = dark;
  applyTheme();
});
bridge.onFocusUrl(() => {
  hideSuggestions();
  els.url.focus();
  els.url.select();
});
bridge.onFocusFind(openFind);
bridge.onToggleBookmarks(() => openPanel('bookmarks'));
bridge.onOpenImport(openImport);
bridge.onUiAction((payload) => {
  if (!payload) return;
  if (payload.action === 'navigate') return applyNavigate(payload.id || state.activeId, payload.url);
  if (payload.action) doAction(payload.action);
});

/** Main yeu cau gan lai webContents (phong truong hop bo loi dom-ready). */
function rebindTabs() {
  for (const [tabId, wv] of views) {
    try {
      bridge.tabReady(tabId, wv.getWebContentsId());
    } catch { /* webview chua san sang */ }
  }
}

bridge.getState().then((initial) => {
  state = initial;
  darkQuery = !!initial.dark;
  kiosk = initial.kiosk;
  render();
});

// dong ho: can lep giay cho dung phut
tickClock();
setInterval(() => {
  const now = new Date();
  if (now.getSeconds() === 0) tickClock();
}, 1000);
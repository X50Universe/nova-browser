'use strict';

/**
 * Che do doc: bien trang hien tai thanh mot bai doc gon gang.
 * Script duoc inject vao webContents bang executeJavaScript nen phai
 * de hoan toan tu chieu (self-contained) trong function duoi day.
 */

const CSS = `
html.__nova_reader body { background: #fbfaf7 !important; }
html.__nova_reader body > *:not(#__nova_reader_host) { display: none !important; }
#__nova_reader_host {
  box-sizing: border-box !important;
  max-width: 46rem !important;
  margin: 0 auto !important;
  padding: 56px 28px 120px !important;
  background: #fbfaf7 !important;
  color: #1b1d21 !important;
  font-family: Georgia, "Times New Roman", serif !important;
  font-size: 19px !important;
  line-height: 1.72 !important;
  text-align: left !important;
}
#__nova_reader_host article { all: initial; }
#__nova_reader_host h1 {
  font-family: -apple-system, "Segoe UI", system-ui, sans-serif !important;
  font-size: 2.1rem !important;
  line-height: 1.22 !important;
  font-weight: 700 !important;
  margin: 0 0 12px !important;
}
#__nova_reader_host .nova_meta {
  font-family: -apple-system, "Segoe UI", system-ui, sans-serif !important;
  font-size: 0.82rem !important;
  color: #6b7280 !important;
  margin: 0 0 28px !important;
  padding-bottom: 18px !important;
  border-bottom: 1px solid #e5e2db !important;
}
#__nova_reader_host p, #__nova_reader_host li, #__nova_reader_host blockquote {
  font-family: inherit !important;
  font-size: inherit !important;
  line-height: inherit !important;
  color: inherit !important;
  margin: 0 0 1.15em !important;
}
#__nova_reader_host h2, #__nova_reader_host h3, #__nova_reader_host h4 {
  font-family: -apple-system, "Segoe UI", system-ui, sans-serif !important;
  font-weight: 700 !important;
  line-height: 1.3 !important;
  margin: 1.8em 0 0.6em !important;
}
#__nova_reader_host h2 { font-size: 1.45rem !important; }
#__nova_reader_host h3 { font-size: 1.18rem !important; }
#__nova_reader_host a { color: #0b62d0 !important; text-decoration: underline !important; }
#__nova_reader_host img, #__nova_reader_host video, #__nova_reader_host figure {
  max-width: 100% !important; height: auto !important; display: block !important;
  border-radius: 10px !important; margin: 1.4em auto !important;
}
#__nova_reader_host figcaption { font-size: 0.85rem !important; color: #6b7280 !important; text-align: center !important; }
#__nova_reader_host blockquote {
  border-left: 3px solid #d8d4cb !important; padding: 2px 0 2px 18px !important; color: #4b5563 !important;
}
#__nova_reader_host pre {
  background: #14161a !important; color: #e6e8eb !important; padding: 14px 16px !important;
  border-radius: 10px !important; overflow-x: auto !important;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
  font-size: 0.85rem !important; line-height: 1.55 !important;
}
#__nova_reader_host code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important; font-size: 0.9em !important; }
#__nova_reader_host table { width: 100% !important; border-collapse: collapse !important; font-size: 0.92rem !important; }
#__nova_reader_host td, #__nova_reader_host th { border: 1px solid #e0ddd5 !important; padding: 8px 10px !important; text-align: left !important; }
#__nova_reader_host hr { border: 0 !important; border-top: 1px solid #e5e2db !important; margin: 2em 0 !important; }
`;

/** Ham nay se duoc stringify roi chay trong trinh duyet nen khong dung bien ben ngoai. */
function novaReader(enable) {
  var CSS_TEXT = `
html.__nova_reader body { background: #fbfaf7 !important; }
html.__nova_reader body > *:not(#__nova_reader_host) { display: none !important; }
#__nova_reader_host {
  box-sizing: border-box !important;
  max-width: 46rem !important;
  margin: 0 auto !important;
  padding: 56px 28px 120px !important;
  background: #fbfaf7 !important;
  color: #1b1d21 !important;
  font-family: Georgia, "Times New Roman", serif !important;
  font-size: 19px !important;
  line-height: 1.72 !important;
  text-align: left !important;
}
#__nova_reader_host article { all: initial; }
#__nova_reader_host h1 {
  font-family: -apple-system, "Segoe UI", system-ui, sans-serif !important;
  font-size: 2.1rem !important;
  line-height: 1.22 !important;
  font-weight: 700 !important;
  margin: 0 0 12px !important;
}
#__nova_reader_host .nova_meta {
  font-family: -apple-system, "Segoe UI", system-ui, sans-serif !important;
  font-size: 0.82rem !important;
  color: #6b7280 !important;
  margin: 0 0 28px !important;
  padding-bottom: 18px !important;
  border-bottom: 1px solid #e5e2db !important;
}
#__nova_reader_host p, #__nova_reader_host li, #__nova_reader_host blockquote {
  font-family: inherit !important; font-size: inherit !important; line-height: inherit !important;
  color: inherit !important; margin: 0 0 1.15em !important;
}
#__nova_reader_host h2, #__nova_reader_host h3, #__nova_reader_host h4 {
  font-family: -apple-system, "Segoe UI", system-ui, sans-serif !important;
  font-weight: 700 !important; line-height: 1.3 !important; margin: 1.8em 0 0.6em !important;
}
#__nova_reader_host h2 { font-size: 1.45rem !important; }
#__nova_reader_host h3 { font-size: 1.18rem !important; }
#__nova_reader_host a { color: #0b62d0 !important; text-decoration: underline !important; }
#__nova_reader_host img, #__nova_reader_host video, #__nova_reader_host figure {
  max-width: 100% !important; height: auto !important; display: block !important;
  border-radius: 10px !important; margin: 1.4em auto !important;
}
#__nova_reader_host figcaption { font-size: 0.85rem !important; color: #6b7280 !important; text-align: center !important; }
#__nova_reader_host blockquote {
  border-left: 3px solid #d8d4cb !important; padding: 2px 0 2px 18px !important; color: #4b5563 !important;
}
#__nova_reader_host pre {
  background: #14161a !important; color: #e6e8eb !important; padding: 14px 16px !important;
  border-radius: 10px !important; overflow-x: auto !important;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
  font-size: 0.85rem !important; line-height: 1.55 !important;
}
#__nova_reader_host code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important; font-size: 0.9em !important; }
#__nova_reader_host table { width: 100% !important; border-collapse: collapse !important; font-size: 0.92rem !important; }
#__nova_reader_host td, #__nova_reader_host th { border: 1px solid #e0ddd5 !important; padding: 8px 10px !important; text-align: left !important; }
#__nova_reader_host hr { border: 0 !important; border-top: 1px solid #e5e2db !important; margin: 2em 0 !important; }
`;
  var KEY = '__nova_reader_state';
  var STYLE_ID = '__nova_reader_style';
  var doc = document;
  var root = doc.documentElement;
  var body = doc.body;

  try {
    if (!body || !root) return false;

    function ensureStyle() {
      if (doc.getElementById(STYLE_ID)) return;
      var style = doc.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS_TEXT;
      (doc.head || body).appendChild(style);
    }

    function textOf(node) {
      return (node && node.textContent ? node.textContent : '').replace(/\s+/g, ' ').trim();
    }

    function scoreElement(el) {
      var total = 0;
      var linkChars = 0;
      var blocks = el.querySelectorAll('p, h1, h2, h3, h4, li, blockquote, pre, td');
      for (var i = 0; i < blocks.length; i++) {
        var len = textOf(blocks[i]).length;
        if (len < 45) continue;
        total += len;
        var raw = blocks[i].textContent || '';
        linkChars += raw.length - raw.replace(/https?:\S+/g, '').length;
      }
      if (total < 240) return -1;
      var density = total / Math.sqrt(Math.max(el.innerHTML.length, 1));
      var linkRatio = Math.min(linkChars / Math.max(total, 1), 0.6);
      return density * (1 - linkRatio);
    }

    function pickContent() {
      var preferred = ['article', 'main', '[role="main"]', '.post-content', '.entry-content', '.article-body', '.article-content', '.story-body', '.markdown-body', '#content', '.content'];
      for (var i = 0; i < preferred.length; i++) {
        var found = doc.querySelector(preferred[i]);
        if (found && scoreElement(found) > 0) return found;
      }
      var all = doc.querySelectorAll('article, main, section, div, td');
      var best = null;
      var bestScore = 0;
      for (var j = 0; j < all.length; j++) {
        if (all[j].id === '__nova_reader_host') continue;
        var s = scoreElement(all[j]);
        if (s > bestScore) { bestScore = s; best = all[j]; }
      }
      return best || body;
    }

    function pickTitle() {
      var h1 = doc.querySelector('h1');
      var t = textOf(h1);
      if (t.length > 4) return t;
      var og = doc.querySelector('meta[property="og:title"]');
      if (og && og.content) return og.content;
      return doc.title || '';
    }

    function pickMeta(source) {
      var parts = [];
      var time = doc.querySelector('time[datetime], .date, .published, time');
      if (time) {
        var t = time.getAttribute('datetime') || textOf(time);
        if (t && t.length < 60) parts.push(t);
      }
      var author = doc.querySelector('[rel="author"], .author, .byline');
      if (author) {
        var a = textOf(author);
        if (a && a.length < 60) parts.push(a);
      }
      if (!parts.length) {
        var site = doc.querySelector('meta[property="og:site_name"]');
        if (site && site.content) parts.push(site.content);
      }
      return parts.join(' · ');
    }

    function clean(node) {
      var junk = node.querySelectorAll(
        'script,style,noscript,iframe,ins,form,button,input,select,textarea,svg use,' +
        'nav,aside,footer,header,[aria-hidden="true"],[role="navigation"],[role="banner"],' +
        '.ad,.ads,.advert,.advertisement,.sidebar,.banner,.popup,.modal,.newsletter,' +
        '.cookie,.paywall,.comments,#comments,.related,.share,.social,.breadcrumb,.pagination'
      );
      for (var i = 0; i < junk.length; i++) {
        var node2 = junk[i];
        if (node2.parentNode) node2.parentNode.removeChild(node2);
      }
      var all = node.querySelectorAll('*');
      for (var k = 0; k < all.length; k++) {
        var el = all[k];
        el.removeAttribute('style');
        el.removeAttribute('onclick');
        el.removeAttribute('onerror');
        el.removeAttribute('class');
        el.removeAttribute('id');
        el.removeAttribute('width');
        el.removeAttribute('height');
      }
      var imgs = node.querySelectorAll('img');
      for (var m = 0; m < imgs.length; m++) {
        var img = imgs[m];
        if (!img.getAttribute('src')) {
          var lazy = img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('data-lazy-src');
          if (lazy) img.setAttribute('src', lazy);
        }
        img.setAttribute('loading', 'lazy');
      }
    }

    if (enable) {
      if (window[KEY]) {
        root.classList.add('__nova_reader');
        ensureStyle();
        return true;
      }

      var source = pickContent();
      var host = doc.createElement('div');
      host.id = '__nova_reader_host';

      var article = doc.createElement('article');
      var h1 = doc.createElement('h1');
      h1.textContent = pickTitle();
      article.appendChild(h1);

      var meta = pickMeta(source);
      if (meta) {
        var metaEl = doc.createElement('div');
        metaEl.className = 'nova_meta';
        metaEl.textContent = meta;
        article.appendChild(metaEl);
      }

      var content = source.cloneNode(true);
      content.removeAttribute('id');
      content.removeAttribute('class');
      clean(content);
      article.appendChild(content);
      host.appendChild(article);

      ensureStyle();
      window[KEY] = { host: host };
      body.appendChild(host);
      root.classList.add('__nova_reader');
      return true;
    }

    if (!window[KEY]) {
      root.classList.remove('__nova_reader');
      return false;
    }
    if (window[KEY].host && window[KEY].host.parentNode) {
      window[KEY].host.parentNode.removeChild(window[KEY].host);
    }
    try { delete window[KEY]; } catch (e) { window[KEY] = undefined; }
    root.classList.remove('__nova_reader');
    var stale = doc.getElementById(STYLE_ID);
    if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
    return true;
  } catch (err) {
    console.error('[reader]', err);
    return false;
  }
}

function buildScript(enable) {
  return `(${novaReader.toString()})(${enable ? 'true' : 'false'});`;
}

module.exports = {
  /** Bat/tat che do doc tren mot webContents. */
  async toggle(webContents, enable) {
    try {
      await webContents.executeJavaScript(buildScript(enable), true);
      return true;
    } catch {
      return false;
    }
  },
};
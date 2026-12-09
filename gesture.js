'use strict';

/**
 * Script tiem vao trang, dung nhung gi main khong the nghe duoc.
 *
 * <webview> la mot widget rieng: khi ngon tay cham vao trang, Chromium ban
 * su kien cho tien trinh cua trang, phia host ( noi ma app co the cam) khong
 * nhan gi. Chung ta da giai quyet viec nay cho con tro chuot bang cach noi dai
 * dai, nhung voi cham da cham thi khong noi duoc - phai noi trong chinh trang.
 *
 * Script nay chi lam mot viec: nhan biet "vuot ngang" roi bao ve.
 * Khong thu thap gi, khong gui dau gi ra ngoai - chi ghi ra console,
 * phia main doc qua kenh console-message cua Electron.
 */

(function novaTouch() {
  if (window.__novaTouch) return;
  window.__novaTouch = true;

  const MIN_DX = 60;      // ngan dich ngang toi thieu (px)
  const MAX_DY_RATIO = 0.6; // lech doc phai nho hon 60% lech ngang
  const MAX_TIME = 800;   // vuot qua 800ms thi coi nhu keo chuot, khong phai vuot

  let start = null;

  const reset = () => { start = null; };

  // Phan biet ngay bay gio rat quan trong:
  //   touchstart -> e.touches   con nguoi tay tren man hinh
  //   touchend   -> e.touches   DA RONG (ngon tay nha roi), chi con changedTouches
  // Neu kiem e.touches o touchend, ham se reset() luon va cu chi chet im.
  const conCham = (e) => !!(e.touches && e.touches.length > 0);
  const vuaCham = (e) => !!(e.changedTouches && e.changedTouches.length > 0);

  document.addEventListener('touchstart', (e) => {
    if (!conCham(e) || e.touches.length !== 1) return reset(); // vuot nhieu ngon = phong to
    const t = e.touches[0];
    start = { x: t.clientX, y: t.clientY, at: Date.now() };
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', () => { /* chi can biet duong di */ }, { passive: true, capture: true });

  document.addEventListener('touchend', (e) => {
    if (!start || !vuaCham(e)) return reset();
    const t = e.changedTouches[0];
    if (!t) return reset();

    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const sy = start.y;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    const quick = Date.now() - start.at < MAX_TIME;

    // Vuot ngan, nhanh, va lech doc khong nhieu -> chuyen tab
    if (adx >= MIN_DX && quick && ady < adx * MAX_DY_RATIO) {
      const huong = dx < 0 ? 'next' : 'prev';
      console.log('__NOVA__:tab:' + huong);
    }
    // Keo xuong o dau trang -> tai lai.
    // PHAI so sanh DIEM DAU: keo xuong thi diem cuoi luon thap hon 120px,
    // neu so sanh diem cuoi thi khong bao gio dieu kien nay dung.
    else if (dy > 90 && ady > adx * 2 && sy < 120) {
      console.log('__NOVA__:reload');
    }
    reset();
  }, { passive: true, capture: true });

  document.addEventListener('touchcancel', reset, { passive: true, capture: true });
})();
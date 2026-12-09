# Nova Browser

Trình duyệt web desktop viết bằng Electron + Node.js. Giao diện tối giản, hỗ trợ nhiều tab, lịch sử, bookmark, chế độ đọc và ô tìm kiếm tích hợp.

## Yêu cầu
- **Tiện ích**: nạp thư mục đã giải nên (không cài từ Chrome Web Store)

- [Node.js](https://nodejs.org) 18 trở lên (bản LTS khuyến nghị)
- npm đi kèm Node.js

## Cài đặt & chạy

```bash
npm install     # tải Electron (~100MB, chỉ làm 1 lần)
npm start       # mở ứng dụng
```

Lần đầu chạy nếu gặp lỗi SmartScreen trên Windows, chọn *Run anyway* / *More info → Run anyway*.

## Cấu trúc dự án

| File | Vai trò |
| --- | --- |
| `main.js` | Tiến trình chính: cửa sổ, quản lý tab (`<webview>`), menu & phím tắt, IPC, phiên làm việc |
| `preload.js` | Cầu nối an toàn giữa main process và giao diện (`contextBridge`) |
| `renderer/index.html` | Khung giao diện: thanh tab, thanh công cụ, vùng hiển thị, trang tab mới, trang lịch sử, kệ tải xuống |
| `renderer/styles.css` | Toàn bộ giao diện kiểu Chrome, có bản sáng và tối |
| `renderer/app.js` | Logic giao diện: dựng tab/webview, ô địa chỉ, gợi ý, panel, lịch sử, tải xuống |
| `reader.js` | Chế độ đọc: script tự trích xuất nội dung bài viết, làm gọn trang |
| `store.js` | Lớp lưu trữ snapshot + journal (xem mục *Lưu trữ*) |
| `optimize.js` | Các cờ tối ưu tiến trình, cache, bộ nhớ |
| `importer.js` | Quét và nhập bookmark/lịch sử từ Edge, Chrome, Brave, Vivaldi, Opera, Chromium |
| `kiosk.js` | Chế độ kiosk: cấu hình `build/kiosk.json`, cờ mở khóa, bật tự chạy khi vào Windows |
| `adblock.js` | Chặn quảng cáo (`@cliqz/adblocker-electron`), cache danh sách trên máy |
| `telemetry.js` | Thống kê sử dụng tùy chọn, chặn PII trước khi gửi |
| `gesture.js` | Script cử chỉ chạm, tiêm vào trang để vuốt/kéo trên màn hình cảm ứng |
| `tools/` | 45 script kiểm thử, đo hiệu năng, vẽ icon, dựng hình appx |
| `tools/elk/` | Docker Compose + Logstash để nhận thống kê (chỉ dựng nếu bật thống kê) |

Dữ liệu người dùng nằm ở thư mục `userData`:
- Windows: `%APPDATA%\nova-browser\`
- macOS: `~/Library/Application Support/nova-browser/`
- Linux: `~/.config/nova-browser/`

Gồm `nova-store.json` (snapshot), `nova-journal.log` (journal) và `browser-data.json` (dữ liệu cũ, chỉ đọc lúc migrate).

## Lưu trữ: snapshot + journal

| Phần | Vai trò |
| --- | --- |
| `nova-store.json` | Toàn bộ dữ liệu. Ghi **atomic** (file tạm → `rename`) nên không bao giờ bị file dở |
| `nova-journal.log` | Chỉ chứa các thao tác đã thay đổi, dạng NDJSON, ghi nối thêm |

- Mở app: đọc snapshot → phát lại journal → dữ liệu vài giây cuối không mất kể cả khi tắt đột/mất điện
- Ghi journal mỗi **5 giây**, compact lại thành snapshot mỗi **60 giây** hoặc khi journal vượt 4 MB
- Dòng journal bị cắt giữa chừng (crash lúc ghi) bị bỏ qua, phần dữ liệu hợp lệ vẫn giữ
- Session (tab đang mở) chỉ ghi lúc compact, không ghi vào journal

Đo bằng `npm run bench:io` (200 thao tác trên 5.000 mục lịch sử):

| Cách | Số lần ghi | Tổng bytes | Thời gian |
| --- | --- | --- | --- |
| Ghi đè cả file (cách cũ) | 201 | 181,86 MB | 7.952 ms |
| Snapshot + journal | 103 | 4,06 MB | 178 ms |

Giảm **97,8%** dung lượng ghi.

Kiểm thử: `npm test` (lớp lưu trữ + quét id/CSS/IPC), `npm run bench:io` (đo tốc độ ghi), `npm run bench:perf` (đo RAM và thời gian khởi động).

| Lệnh | Phạm vi |
| --- | --- |
| `npm test` | lưu trữ, id, CSS, kên IPC — chạy mỗi lần sửa |
| `npm run test:ui` | 49 kiểm tra giao diện thật (mở app, bấm nút) |
| `npm run check:tabs` / `check:reopen` | thứ tự tab mới, khôi phục tab đã đóng |
| `npm run check:downloads` | 19 kiểm tra quản lý tải về |
| `npm run check:adblock` | 14 kiểm tra chặn quảng cáo |
| `npm run check:history` | 14 kiểm tra lịch sử — gồm cả lần điều hướng **đầu tiên** của mỗi tab |
| `npm run check:extensions` | 18 kiệm tra tiện ích — nạp thật, content script thật sự chạy, kiosk thà chẵ |
| `npm run check:telemetry` | 28 kiểm tra thống kê + chặn PII |
| `npm run check:kiosk` / `check:touch` | chế độ kiosk, cử chỉ chạm |
| `npm run check:build` | app.asar có đủ mọi tệp mới |

## Chế độ kiosk (máy quầy, máy nội bộ)

Đưa ứng dụng về chế độ chỉ mở trang được phép, ẩn taskbar, khóa mọi thứ khác:

```bash
npm run kiosk                                   # không trang nào
npm start -- --kiosk=https://erp.noibo.vn        # một trang
npm run kiosk:help                              # xem cấu hình và các cờ mở khóa
```

Mặc định **khóa hết**: không mở tab mới, không gõ địa chỉ, chặn điều hướng ra ngoài danh sách trang, bỏ menu, không khôi phục phiên, dữ liệu nằm riêng ở `userData-kiosk`.

Mở lại từng phần:

| Cờ | Mở lại |
| --- | --- |
| `--kiosk-allow-tabs` | Mở tab mới |
| `--kiosk-allow-omnibox` | Gõ địa chỉ |
| `--kiosk-allow-bookmarks` | Đánh dấu |
| `--kiosk-allow-history` | Xem lịch sử |
| `--kiosk-allow-downloads` | Tải xuống |
| `--kiosk-allow-reader` | Chế độ đọc |
| `--kiosk-allow-menu` | Menu hệ thống, `F5`, phím `Ctrl` |

Mỗi khách chỉ cần một lệnh khác nhau — không phải sửa code. Đây là phần dễ bán dịch vụ nhất của ứng dụng.

## Đóng gói (publish)

```bash
npm run dist        # tạo installer + file portable trong dist/
npm run dist:dir    # chỉ xuất bản thư mục (dist/win-unpacked), nhanh hơn
npm run icon        # vẽ lại build/icon.png + build/icon.ico
```

Kết quả:

| File | Dung lượng | Cách dùng |
| --- | --- | --- |
| `dist/Nova Browser-1.0.0-x64.exe` | ~106 MB | Installer NSIS, có chọn thư mục cài, tạo shortcut desktop + Start Menu |
| `dist/Nova Browser-1.0.0-portable.exe` | ~106 MB | Bản portable, chạy thẳng không cần cài |
| `dist/win-unpacked/` | ~368 MB | Bản thư mục, dùng để debug |

Icon được sinh bằng script `tools/make-icon.js` (tự vẽ PNG + đóng gói ICO, không cần thư viện ảnh).

**Lưu ý:** bản build hiện **chưa ký số** nên Windows SmartScreen sẽ hiện cảnh báo "Windows protected your PC" → bấm *More info → Run anyway*. Muốn hết cảnh báo thì phải có code signing certificate (không miễn phí; dùng Azure Trusted Signing hoặc cert mua của DigiCert/Sectigo).

## Phát hành Microsoft Store (MSIX)

Ứng dụng đóng gói dạng **MSIX FullTrust** — Electron dùng Win32 nên không thể là UWP thật,
nhưng Store vẫn nhận qua Desktop Bridge.

```bash
npm run appx:help      # kiểm tra đủ điều kiện chưa, in ra phần còn thiếu
npm run appx:assets    # vẽ lại hình appx trong build/appx/
npm run dist:appx      # build .msix vào dist/
```

| Việc | Ghi chú |
| --- | --- |
| Cài Windows SDK | `winget install --id Microsoft.WindowsSDK.10.0.26100 --exact` — `makeappx.exe` là điều kiện bắt buộc, electron-builder gọi trực tiếp file này |
| Sửa `build.appx.publisher` | Phải khớp **chính xác** với Partner Center, ví dụ `CN=TenCongTy, O=TenCongTy` |
| Sửa `build.appx.identityName` | Phải khớp Product name đã đặt trước trong Partner Center |
| Ký gói | **Không cần ký** khi nộp — Microsoft Store tự ký lại |

Hình appx sinh bằng `tools/make-appx-assets.js` (tự vẽ, không cần thư viện ảnh):
`StoreLogo` 50x50, `Square44x44Logo`, `Square150x150Logo`, `Wide310x150Logo` 310x150,
`SplashScreen` 620x300, `LockScreenLogo`.

Nội dung hồ sơ (tên sản phẩm, mô tả, từ khoá, khai báo IARC) đã soạn sẵn trong
`store-site/listing.md`; trang **chính sách bảo mật** và **hỗ trợ** nằm trong `store-site/`
— phải publish lên URL công khai (ví dụ GitHub Pages) vì Store không nhận file cục bộ.

## Phím tắt

| Phím | Chức năng |
| --- | --- |
| `Ctrl + T` | Tab mới |
| `Ctrl + I` | Tab ẩn danh mới (`Ctrl+Shift+I`) |
| `Ctrl + Shift + P` | Ghim / bỏ ghim tab |
| `Ctrl + W` | Đóng **tab** đang mở (giống mọi trình duyệt) |
| `Ctrl + Shift + T` | Mở lại tab vừa đóng, **đúng cả vị trí và trạng thái ghim/ẩn danh** |
| `Ctrl + Shift + J` | Mở trang tải về (`nova://downloads`) |
| `Ctrl + L` | Vào ô địa chỉ |
| `Alt + ←` / `Alt + →` | Lùi / tiến |
| `F5` | Tải lại (đang tải thì dừng) |
| `Ctrl + Shift + R` | Tải lại bỏ cache |
| `Ctrl + D` | Đánh dấu trang hiện tại |
| `Ctrl + Shift + B` | Mở danh sách yêu thích |
| `Ctrl + Shift + D` | Bật/tắt chế độ đọc |
| `Ctrl + F` | Tìm trong trang |
| `Ctrl + Tab` | Chuyển tab |
| `Ctrl + O` | Mở file HTML trên máy |

## Hiệu năng & bộ nhớ

Electron vẫn là Chromium nên không thể nhẹ hơn Edge nhiều, nhưng dự án này đã cắt bớt đáng kể:

| Thay đổi | Tác dụng |
| --- | --- |
| `--process-per-site` | Nhiều tab cùng domain dùng chung 1 tiến trình, giảm số tiến trình renderer |
| `--renderer-process-limit=8` | Chặn trần tiến trình renderer của cả app |
| `--max-old-space-size=384 --expose-gc` | Giới hạn heap mỗi renderer, cho phép gọi `window.gc()` để dọn bộ đệm |
| `--disk-cache-size=64MB` | Cache đĩa bị chặn ở 64MB thay vì không giới hạn |
| Tắt `disable-background-networking`, `disable-component-update`, `disable-breakpad`, `disable-sync`, `no-pings` | Không còn tiến trình nền và request mạng thừa |
| Tắt `BackForwardCache`, `MediaRouter`, `Translate`, `OptimizationHints`… | Bỏ cache trang trong RAM, bỏ tính năng không dùng |
| `setCacheSize`, tắt spellcheck, chặn mọi quyền | Ít tiến trình nền hơn |
| **Ngủ tab** (tab sleep) | Tab không dùng >10 phút khi cửa sổ mất focus → chụp ảnh màn hình rồi **hủy WebContents**, giải phóng toàn bộ RAM của tab đó. Bấm vào tab → tự tải lại |
| `backgroundThrottling: true` | Tab nền bị Chromium tiết chế CPU |

Kiểm tra trong menu **Hieu nang**:
- `Tu ngu tab khong dung` — bật/tắt tự ngủ tab
- `Ctrl+Shift+N` — ngủ ngay tab hiện tại
- `Ctrl+Shift+U` — ngủ tất cả tab nền
- `Giai phong bo dem` — ép GC các tab nền (hoặc bấm chỗ `💤 N tab đang ngủ` ở thanh trạng thái)
- `Xoa cache dem`
- `So tien trinh dang chay` — xem RAM từng tab

Đổi mức tối ưu: sửa hằng số trong `optimize.js` (`FLAGS`). Lưu ý đánh đổi: `process-per-site` làm các iframe khác origin trên cùng trang dùng chung tiến trình (giảm cách ly so với mặc định). Bỏ `processPerSite: true` nếu cần cách ly chặt hơn.

## Tính năng

- **Nhiều tab**: mỗi tab là một `<webview>` riêng, có favicon, tiêu đề, chỉ báo đang tải; click giữa để đóng nhanh. Tab strip đặt được trên hoặc dưới.
- **Ghim tab** (`Ctrl+Shift+P`): tab thu nhỏ còn favicon, tự nhảy lên đầu.
- **Tab ẩn danh** (`Ctrl+Shift+I`): nhãn *Incognito* trên thanh công cụ, không ghi lịch sử, cookie dùng partition riêng và bị xóa khi thoát.
- **Giao diện Chrome**: sáng/tối theo hệ thống (chọn được Auto/Sáng/Tối), tab bo tròn, omnibox pill, menu ⋮, trang tab mới dạng lưới ô vuông.
- **Ô địa chỉ thông minh**: gõ tên miền để điều hướng, gõ từ khóa để tìm kiếm; có gợi ý từ lịch sử và điều hướng bằng `↑`/`↓`.
- **Lịch sử & bookmark**: lưu tự động vào journal, gợi ý ưu tiên trang truy cập gần đây, có bảng xem nhanh.
- **Trang lịch sử**: gõ `nova://history` — gom theo ngày, ô tìm kiếm, xóa từng mục.
- **Chế độ đọc**: tự tìm phần nội dung chính của bài viết (article/main hoặc đoán theo mật độ chữ), bỏ quảng cáo, sidebar, khung bình luận, chuẩn hoá cỡ chữ và khoảng cách dòng. Bật/tắt bằng `Ctrl + Shift + D`.
- **Tải xuống**: kệ tải ở đáy như Chrome, có thanh tiến trình, hủy, mở file, hiện trong thư mục.
- **Thanh trạng thái**: đang tải gì, tên server lấy trực tiếp từ trang (`location.origin`), URL khi rê chuột lên link, đồng hồ `HH:MM` ở góc phải.
- **Nhập từ trình duyệt khác**: đọc bookmark (JSON) và lịch sử (SQLite qua `node:sqlite`) của Edge, Chrome, Brave, Vivaldi, Opera, Chromium. Thời gian trong SQLite là micro-giây kể từ 1601 nên phải đọc bằng BigInt — đọc thẳng ra số là vượt `Number.MAX_SAFE_INTEGER` và làm hỏng cả bảng lịch sử.
- **Vuốt mép phải để lui trang**: kéo sang trái ≥70px, lùi một trang. Cử chỉ chỉ chạy được vì dải vuốt **tự nới rộng** lúc bắt đầu — `<webview>` là widget riêng, vừa kéo chuột ra khỏi dải là host không nhận được sự kiện nữa, kể cả `pointerup`. Bật/tắt ở menu ⋮.
- **Kéo xuống mép trên để tải lại**: kéo ≥70px là reload, có vòng tròn báo tiến trình. Cùng lý do kỹ thuật như vuốt mép phải. Bật/tắt ở menu ⋮.
- **Tab mới luôn mở cạnh tab đang xem** (giống Chrome/Edge), không nhảy xuống cuối; nếu tab đang xem đã ghim thì tab mới nằm sau cả nhóm tab ghim.
- **Khôi phục phiên**: mở lại các tab của lần trước khi khởi động lại.
- **Trình quản lý tải về**: gõ `nova://downloads` hoặc `Ctrl+Shift+J` — tiến độ, tốc độ thực tế, tạm dừng/tiếp tục, hủy, tải lại khi lỗi, xóa mục đã xong, tìm trong danh sách. Lịch sử 200 mục lưu trong `nova-store.json`.
- **Tải hàng loạt**: dán nhiều link vào ô trên trang tải về, mỗi dòng một link; tối đa 5 tải chạy song song, phần còn xếp hàng.
- **Tải nền khi đóng trình duyệt**: nếu còn mục đang tải, đóng cửa sổ chỉ ẩn app vào khay hệ thống, tải tiếp rồi báo bằng thông báo Windows. Tắt ở menu ⋮.
- **Chặn quảng cáo**: `@cliqz/adblocker-electron` — cùng gốc Brave và uBlock, không phải engine tự viết. Bật mặc định, cache danh sách trên máy nên lần sau khởi động không tải lại. Chọn bộ **nhẹ** (5 danh sách, mặc định) hoặc **đầy đủ** (17 danh sách) ở menu ⋮. Chỉ **đếm số** request bị chặn, **không lưu tên miền nào** — lưu tên miền là biến nó thành dữ liệu định danh, vi phạm đúng cam kết trong chính sách bảo mật.
- **Cập nhật tự động (OTA)**: bản đóng gói tự hỏi và tải bản mới, cài khi thoát. Chỉ chạy ở bản đóng gói; `npm start` báo rõ là không cập nhật để không tự động sửa cả Dev. Menu ⋮ → *Kiểm tra cập nhật*.
- **Thống kê sử dụng (tùy chọn, MẶC ĐỊNH TẮT)**: chỉ số đếm tính năng — không tên, email, IP, đường dẫn hay từ khoá. Gửi tối đa 1 lần/ngày. Chặn sẵn các khoá chứa thông tin định danh trước khi gửi đi. Kiosk luôn tắt. Xem `tools/elk/`.
- **Ẩn thanh trạng thái**: mặc định ẩn để lấy lại diện tích; bật lại ở menu ⋮.
- **Chạm cảm ứng**: vuốt mép phải để lui trang, vuốt mép trái để tiến, kéo xuống mép trên để tải lại. Dải cử chỉ tự nới rộng khi bấm vì `<webview>` nuốt sự kiện.
- **Tìm trong trang**: `Ctrl + F`, `Enter` để tìm tiếp, `Shift + Enter` để tìm ngược.
- **An toàn**: `contextIsolation` + `sandbox` bật, không bật `nodeIntegration`, chặn mọi yêu cầu quyền, link mở cửa sổ mới được chuyển thành tab mới.

## Cấu hình nhanh

Mặc định công cụ tìm kiếm là Bing. Đổi qua menu ⋮ hoặc gọi API trong DevTools:

```js
await api.setSettings({ searchEngine: 'google' })  // google | bing | duckduckgo | brave
await api.setSettings({ theme: 'dark' })           // system | light | dark
await api.setSettings({ tabsPosition: 'top' })     // top | bottom
```
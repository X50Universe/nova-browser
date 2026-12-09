# Nova Browser

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux-lightgrey.svg)](https://github.com/X50Universe/nova-browser)

Trình duyệt desktop nhẹ (Electron), **MIT**, hướng **plugin-first**: core gọn — tính năng nặng tải kèm plugin.

**Repo:** https://github.com/X50Universe/nova-browser

## Tính năng core

- Nhiều tab (thanh tab dưới), trang mới, lịch sử, bookmark
- Ô địa chỉ + tìm kiếm, chế độ đọc, chặn quảng cáo
- Tải xuống, nhập bookmark từ Chrome/Edge/…
- Web app nặng (Slack, Google Sheets, …) chạy trong webview
- Kiosk (tuỳ chọn), MCP điều khiển (tuỳ chọn)

## Plugin

Core không nhồi mono. Thiếu tính năng → cài plugin từ catalog (`nova://extensions`).

- Catalog: `plugins/catalog.json` hoặc `NOVA_PLUGIN_CATALOG_URL`
- Mẫu: `plugins/examples/hello-feature`

## Yêu cầu

- [Node.js](https://nodejs.org) 18+ (LTS khuyến nghị)
- npm đi kèm Node.js

## Cài đặt & chạy

```bash
git clone https://github.com/X50Universe/nova-browser.git
cd nova-browser
npm install
npm start
```

Windows SmartScreen lần đầu: *More info → Run anyway*.

## Build (local)

```bash
npm run dist          # Windows (NSIS + portable) → dist/
npm run dist:linux    # Linux → dist/
```

| Artifact | Ghi chú |
| --- | --- |
| `Nova Browser-*-x64.exe` | Cài Windows |
| `Nova Browser-*-portable.exe` | Portable Windows |
| `Nova Browser-*-x64.tar.gz` / `.AppImage` / `.deb` | Linux x64 (CI trên Ubuntu) |

## Release CI/CD (GitHub Actions)

Workflows:

- `.github/workflows/ci.yml` — test trên mọi push/PR `main`
- `.github/workflows/release.yml` — build Windows + Linux, đăng **GitHub Release**

Cách phát hành:

```bash
# dam bao package.json version khop (hoac de workflow sync tu tag)
npm version 1.0.1 --no-git-tag-version
git add package.json package-lock.json
git commit -m "chore: bump 1.0.1"
git tag v1.0.1
git push origin main
git push origin v1.0.1
```

Hoặc: Actions → **Release** → Run workflow → nhập version.

Asset lên: https://github.com/X50Universe/nova-browser/releases

## Cấu trúc

| File | Vai trò |
| --- | --- |
| `main.js` | Main process: cửa sổ, tab, IPC, session |
| `preload.js` | `contextBridge` API an toàn |
| `renderer/` | UI: tab, toolbar, trang mới, lịch sử, tải về |
| `plugins.js` | Plugin manager (catalog / cài / gỡ) |
| `store.js` | Snapshot + journal |
| `adblock.js` / `reader.js` / `kiosk.js` | Adblock, chế độ đọc, kiosk |
| `mcp/` | MCP server (tuỳ chọn) |

Dữ liệu user:

- Windows: `%APPDATA%\nova-browser\`
- Linux: `~/.config/nova-browser/`

## Kiểm thử

```bash
npm test
```

Thêm: `npm run check:tabs`, `check:reopen`, `check:downloads`, `check:adblock`, …

## License

[MIT](LICENSE) © 2026 X50Universe

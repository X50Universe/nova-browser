# Nội dung hồ sơ Microsoft Store / Partner Center listing copy

Sao chép nguyên văn từng mục dưới đây vào Partner Center.

---

## Product name (tên hiển thị)

```
Nova Browser
```

> Phải khớp với `displayName` trong `build.appx` của `package.json`.
> Tên này phải **đặt trước** trong Partner Center và phải còn trống — `Nova Browser` có thể đã bị
> ai đó đăng ký, khi đó dùng `appx.displayName` / `identityName` khác.

---

## Short description — tối đa 80 ký tự

```
Trình duyệt web nhẹ, nhanh, làm việc cục bộ. Không thu thập dữ liệu.
```

```
A lightweight, fast browser that keeps everything on your device.
```

---

## Full description — tối đa 4000 ký tự

```
Nova Browser là một trình duyệt web nhẹ cho Windows, được xây dựng cho người dùng muốn
một cửa sổ duyệt web gọn gàng và nhanh, không bị làm phiền bởi quảng cáo hay theo dõi.

TÍNH NĂNG

• Nhiều tab: mở, ghim, đóng tab nhanh bằng Ctrl+T, Ctrl+W, Ctrl+Shift+T
• Tab ẩn danh: duyệt riêng, không ghi lịch sử vào dữ liệu chính
• Tab ngủ: các tab không dùng được cho vào chế độ ngủ để giải phóng bộ nhớ RAM
• Lịch sử nhóm theo ngày: xem nhanh những gì đã xem, xóa từng mục hoặc xóa cả khoảng thời gian
• Bookmark: thư mục, nhập từ Edge, Chrome, Brave, Vivaldi, Opera chỉ trong một bước
• Chế độ đọc: bỏ bỏ chi tiết của trang, chỉ giữ nội dung chính để đọc thoải mái
• Ô địa chỉ thông minh: gợi ý từ lịch sử, bookmark và tìm kiếm khi bạn gõ
• Tìm trong trang (Ctrl+F), tìm và thay thế
• Gợi ý công cụ tìm kiếm: Google, Bing, DuckDuckGo, Brave, YouTube, Wikipedia
• Vuốt mép phải để quay lại trang trước, kéo xuống mép trên để tải lại trang
• Khu vực tải về gọn gàng, không chen vào nội dung trang
• Giao diện sáng và tối, tự động theo hệ điều hành
• Nhập tích hợp: kéo thả nhiều tệp hoặc chọn nhiều tệp cùng lúc

BẢO MẬT

Nova Browser không có quảng cáo, không có phân tích người dùng và không gửi bất kỳ dữ liệu
nào của bạn đi. Lịch sử duyệt web và bookmark được lưu trên máy của bạn. Ứng dụng không yêu cầu
đăng nhập và không có tài khoản.

Xem chính sách bảo mật: <link chính sách>

PHÙ HỢP

Nova Browser là phần mềm mã nguồn mở và không yêu cầu đăng nhập, nên phù hợp với mọi lứa tuổi.
```

---

## Keywords — tối đa 10 từ khoá

```
browser,web,lightweight,private,fast,tabs,bookmarks,reader,offline,open-source
```

---

## Category

```
Productivity
```
(dự phòng: `Utilities`)

---

## Age rating (IARC)

Trả lời theo IARC — vì ứng dụng là trình duyệt web nên nên chọn mức thấp:

| Câu hỏi | Trả lời |
|---|---|
| Người dùng tương tác hoặc chia sẻ nội dung với nhau | Không |
| Nội dung người dùng tạo được chia sẻ cho nhau | Không |
| Người dùng tương tác qua internet | Có |
| Chia sẻ vị trí | Không |
| Mua/nội dung trong ứng dụng | Không |
| Quảng cáo | Không |

Kết quả dự kiến: **3+**

---

## Screenshots

Tối thiểu 1 ảnh, khuyến nghị 3–5 ảnh. Kích thước Store chấp nhận:

| Loại | Kích thước |
|---|---|
| Màn hình máy tính | 1920 × 1080 hoặc khung 16:9 |
| Cửa sổ | 1240 × 600 hoặc 2880 × 1800 |

Gợi ý nội dung từng ảnh:
1. Nhiều tab + ô địa chỉ gợi ý
2. Chế độ đọc
3. Trang lịch sử nhóm theo ngày
4. Menu cài đặt + khu vực tải về
5. Vuốt mép phải / kéo xuống tải lại

> **Ảnh phải chụp từ bản .msix thật**, không dùng ảnh mô phỏng — Store có bước kiểm tra
> "ứng dụng có đúng như mô tả không".

---

## Nội dung pháp lý

| Mục | Giá trị |
|---|---|
| Privacy policy URL | URL trỏ tới `store-site/privacy.html` đã publish |
| Support URL | URL trỏ tới `store-site/index.html` đã publish |
| Bảo mật mã hóa | Có — kết nối HTTPS bằng TLS |
| Thu thập dữ liệu | Không — khai trong Privacy policy, không khai trong Data safety |

---

## Phát hành `store-site/`

Hai trang phải nằm trên **URL công khai** (Store không chấp nhận file cục bộ):

```bash
# GitHub Pages
git init && git add store-site && git commit -m "store site"
# Settings > Pages > deploy from branch > /store-site
```

Sau đó lấy URL dạng `https://<user>.github.io/<repo>/privacy.html` điền vào Partner Center.
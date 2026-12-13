# Trà Mèo — Bio Link

Trang Bio Link tĩnh, tối giản, responsive; dùng HTML5, CSS3 và JavaScript thuần, không cần cài dependency hay bước build.

## Chạy tại máy

Từ thư mục `public/`, chạy một static server:

```bash
python3 -m http.server 8000
```

Mở <http://localhost:8000>. Dùng HTTP server thay vì mở `index.html` trực tiếp để trình duyệt cho phép gọi API trạng thái Discord.

## Cấu trúc

```text
public/
├── index.html
├── assets/       # ảnh Trà Mèo và biểu tượng gốc
├── styles/       # stylesheet responsive
└── scripts/      # đồng hồ/trạng thái và bộ nạp quảng cáo
```

Có thể triển khai toàn bộ nội dung trong `public/` lên Cloudflare Pages hoặc bất kỳ static host nào. Không có cơ sở dữ liệu hoặc backend riêng.

## Nội dung được giữ lại

Trang giữ thông tin Trà Mèo / `@meo_mate`, mô tả và ảnh gốc, múi giờ Việt Nam (UTC+7), liên kết Discord và GitHub, Discord ID, trạng thái Discord/Spotify (qua Lanyard), các sở thích, câu trích dẫn, thơ và ghi chú pha trà.

## Khu quảng cáo Adsterra

Trang chỉ dành đúng một slot quảng cáo gọn ở cuối nội dung, gắn `data-adsterra-zone="6276317"` và nhãn “Sponsored”. Slot mặc định không tải script bên thứ ba, không che nội dung, không tự mở cửa sổ và không chuyển hướng.

**Zone ID một mình chưa đủ để tạo mã quảng cáo hợp lệ.** Adsterra yêu cầu sao chép mã/URL JSAsync riêng từ Publisher Dashboard sau khi chọn website và unit. Tài liệu Adsterra cũng hướng dẫn lấy code từ dashboard: <https://adsterra.com/banner-ads/>.

Khi đã có mã, chỉ chọn banner hoặc Native Banner JSAsync, rồi điền URL HTTPS script do dashboard cấp vào `ADSTERA_JSASYNC_URL` trong `public/scripts/adsterra.js`. Bộ nạp sẽ gắn script bằng `async` và hiện slot. Nếu Adsterra cung cấp snippet gồm nhiều đoạn hoặc yêu cầu biến cấu hình riêng, dùng nguyên snippet JSAsync họ cung cấp trong `#adsterra-content` và giữ script ngoài ở chế độ `async`; không tự thay bằng URL phỏng đoán. Không dùng Popunder, Smartlink chuyển hướng, Social Bar hoặc mã tự bật tab.

Nếu website được triển khai với CSP, chỉ sau khi lấy mã thật mới thêm các hostname mà đoạn code đó thực sự dùng vào directive liên quan (`script-src`, và nếu cần `frame-src`, `img-src`, `connect-src`) trong cấu hình host. Không mở rộng CSP thành wildcard chỉ để quảng cáo chạy.

## Tùy chỉnh liên kết

Liên kết Discord/GitHub, Discord ID, canonical URL và metadata Open Graph đang giữ giá trị từ source gốc. Nếu thay domain, cập nhật canonical, Open Graph URL/image, sitemap và host chính sách bảo mật tại host triển khai.

# Trà Mèo — Bio Link

Trang Bio Link tĩnh, tối giản, responsive; dùng HTML5, CSS3 và JavaScript thuần, không cần cài dependency hay bước build.

## Chạy tại máy

Từ thư mục `public/`, chạy:

```bash
python3 -m http.server 8000
```

Mở <http://localhost:8000>. Dùng HTTP server thay vì mở `index.html` trực tiếp để trình duyệt cho phép gọi API trạng thái Discord.

## Cấu trúc

```text
public/
├── index.html
├── 404.html
├── _headers
├── assets/       # ảnh Trà Mèo và biểu tượng gốc
├── styles/       # stylesheet responsive
└── scripts/      # đồng hồ/trạng thái và bộ nạp banner
```

Có thể triển khai toàn bộ nội dung trong `public/` lên Cloudflare Pages hoặc static host tương thích. Không có cơ sở dữ liệu/backend riêng.

## Nội dung

Giữ thông tin Trà Mèo / `@meo_mate`, mô tả và ảnh gốc, múi giờ Việt Nam (UTC+7), Discord, GitHub, Discord ID, trạng thái Discord/Spotify qua Lanyard, các sở thích, trích dẫn, thơ và ghi chú pha trà.

## Quảng cáo

- **Bio:** một Native Banner duy nhất ở cuối trang. Zone/site ID `6276317`, unit `32834000` (`NativeBanner_1`). Mã do bạn gửi được nạp bất đồng bộ (`async`, `fetchpriority="high"`, `data-cfasync="false"`) trong `public/scripts/adsterra.js`.
- **404:** Smartlink chỉ là một liên kết được gắn nhãn “Sponsored”. Trang không tự điều hướng, không tự mở tab/cửa sổ; người xem phải chủ động nhấn link. Liên kết đi tới URL Smartlink do bạn cung cấp.

CSP trong `public/_headers` chỉ cho phép origin `bauval.org` và `cdn.cloudvideosa.com` mà mã Native Banner hiện tham chiếu, không dùng wildcard. Vì mã quảng cáo do bên thứ ba phục vụ và có thể thay đổi, nếu dashboard đổi hostname thì cập nhật đúng origin cần thiết trong CSP; không nới lỏng bằng wildcard. Nội dung quảng cáo/đích đến khi người xem bấm do mạng quảng cáo kiểm soát.

## Tùy chỉnh

Discord/GitHub, Discord ID, canonical URL và metadata Open Graph đang giữ giá trị từ source gốc. Nếu đổi domain, cập nhật canonical, Open Graph URL/image, sitemap và host chính sách bảo mật tại host triển khai.

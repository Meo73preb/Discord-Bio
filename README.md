# Trà Mèo — meo-mate.site

Website cá nhân tĩnh của Trà Mèo, chạy trên Cloudflare Workers Static Assets. Trang được viết bằng HTML, CSS và JavaScript thuần; không cần framework hoặc cơ sở dữ liệu. Nội dung trang chính có sẵn trong HTML để tải nhanh và dễ chia sẻ.

## Chạy trên máy tính

Yêu cầu Node.js 22 trở lên.

```bash
npm ci
npm run preview
```

`npm run preview` tự build tài nguyên trước khi mở `http://localhost:3000`.

Để chạy Worker cục bộ trên Cloudflare Wrangler:

```bash
npm run dev
```

Wrangler mở tại `http://localhost:8787`. Host `localhost` được phép để phát triển; khi triển khai thật, Worker chỉ phục vụ domain đã khai báo trong `wrangler.jsonc`.

## Bảo vệ mã nguồn phía trình duyệt

Mã JavaScript và CSS gốc nằm trong `src/client/` và `src/styles/`, không được đặt trong thư mục static `public/`. Build tạo các bundle minify tại `public/scripts/*.min.js` và `public/styles/*.min.css`; source map bị tắt và Worker chỉ phục vụ thư mục `public/`. CSP chặn script/style nội tuyến, Worker giới hạn host, và các header bảo mật được cấu hình trong `public/_headers`.

Đây là biện pháp hạn chế việc sao chép trực tiếp và giảm rủi ro cấu hình, không phải mã hóa tuyệt đối: HTML, CSS và JavaScript đã build vẫn cần được gửi đến trình duyệt nên người khác vẫn có thể tải và phân tích chúng. Không đặt token, khóa riêng, webhook hoặc dữ liệu bí mật trong mã phía client; các trạng thái Discord/Spotify lấy qua Lanyard công khai.

## Kiểm tra và triển khai

```bash
npm run build
npm run check
npm run deploy
```

`npm run check` build lại trước, sau đó kiểm tra liên kết nội bộ, tài nguyên, metadata chia sẻ/Discord, CSP, manifest route, cấu hình Worker và dấu hiệu bí mật phổ biến. Khi gắn custom domain, giữ `ALLOWED_HOST` khớp chính xác với domain chính. Không đưa `.dev.vars`, `.env` hoặc token Cloudflare vào kho mã nguồn.

## Cấu trúc

- `public/index.html`: nội dung trang chủ, profile, ghi chép, metadata và Discord rich embed.
- `public/styles/`, `public/scripts/`: tài nguyên đã build/minify được Worker phục vụ.
- `src/styles/`, `src/client/`: CSS/JavaScript gốc, không nằm trong static root.
- `public/assets/`: hình minh họa, biểu tượng và nhạc nền.
- `src/index.js`: Worker giới hạn domain và trả trang 404 đúng HTTP status.
- `wrangler.jsonc`: cấu hình Static Assets và domain được phép.
- `scripts/`: build, máy chủ xem trước và kiểm tra tĩnh.

Nhạc nền chỉ tải và phát sau khi người xem chủ động bật. Trạng thái Discord/Spotify phụ thuộc dịch vụ công khai Lanyard; nếu dịch vụ không phản hồi, trang hiển thị trạng thái dự phòng.

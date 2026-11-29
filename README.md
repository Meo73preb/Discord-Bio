# Trà Mèo — meo-mate.site

Website cá nhân tĩnh của Trà Mèo, chạy trên Cloudflare Workers Static Assets. Trang được viết bằng HTML, CSS và JavaScript thuần; không cần framework hoặc cơ sở dữ liệu. Nội dung trang chính có sẵn trong HTML để tải nhanh và dễ chia sẻ.

## Chạy trên máy tính

Yêu cầu Node.js 22 trở lên.

```bash
npm install
npm run preview
```

Mở `http://localhost:3000` để xem giao diện. Lệnh xem trước phục vụ thư mục `public/` mà không cần bật Worker.

Để chạy Worker cục bộ trên Cloudflare Wrangler:

```bash
npm run dev
```

Wrangler mở tại `http://localhost:8787`. Host `localhost` được phép để phát triển; khi triển khai thật, Worker chỉ phục vụ domain đã khai báo trong `wrangler.jsonc`.

## Kiểm tra và triển khai

```bash
npm run check
npm run deploy
```

`npm run check` kiểm tra liên kết nội bộ, tài nguyên, metadata chia sẻ, CSP, manifest route, cấu hình Worker và các dấu hiệu bí mật phổ biến. Khi gắn custom domain, giữ `ALLOWED_HOST` khớp chính xác với domain chính. Không đưa `.dev.vars`, `.env` hoặc token Cloudflare vào kho mã nguồn.

## Cấu trúc

- `public/index.html`: nội dung trang chủ, profile, ghi chép và kết nối.
- `public/styles/`: giao diện responsive và trang 404.
- `public/scripts/`: điều hướng, nhạc tùy chọn, đồng bộ Discord/Spotify.
- `public/assets/`: hình minh họa, biểu tượng và nhạc nền.
- `src/index.js`: Worker giới hạn domain và trả trang 404 đúng HTTP status.
- `wrangler.jsonc`: cấu hình Static Assets và domain được phép.
- `scripts/`: máy chủ xem trước và kiểm tra tĩnh.

Nhạc nền chỉ tải và phát sau khi người xem chủ động bật. Trạng thái Discord/Spotify phụ thuộc dịch vụ công khai Lanyard; nếu dịch vụ không phản hồi, trang hiển thị trạng thái dự phòng.

# Trà Mèo — meo-mate.site

Trang cá nhân tĩnh của Trà Mèo và ứng dụng VibeXloom, triển khai bằng Cloudflare Workers Static Assets. Giao diện chính dùng HTML, CSS và JavaScript; VibeXloom dùng React, TypeScript, Vite và Tailwind. Không cần cơ sở dữ liệu hay dịch vụ trả phí.

## Chuẩn bị và kiểm tra

Cần Node.js 22 trở lên. Tại thư mục gốc của repository:

```bash
npm ci
npm run build
npm run dev
```

Worker chạy cục bộ ở `http://localhost:8787`. Trang cá nhân ở `/`; VibeXloom ở `/vibexloom/#/`. `npm run build` cài dependency đã khóa của app, tạo bundle trong `public/vibexloom/` rồi chạy kiểm tra liên kết, cấu hình và lớp bảo vệ.

## Triển khai

```bash
npm run deploy
```

Lệnh build và kiểm tra trước khi gọi Wrangler. Cần đăng nhập Wrangler bằng `npx wrangler login` hoặc thiết lập quyền Cloudflare ngoài repository. Không commit token, `.dev.vars`, `.env` hay cookie. Giữ `ALLOWED_HOST` trong `wrangler.jsonc` khớp domain chính.

## Đường dẫn

- `https://meo-mate.site/` — trang chính Trà Mèo.
- `https://meo-mate.site/vibexloom/#/` — VibeXloom; phần sau `#` được xử lý ở trình duyệt.

Các bước bảo trì, giới hạn gói Free và lưu ý về mã nguồn trình duyệt nằm trong [MAINTAINING.md](./MAINTAINING.md).

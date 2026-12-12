# Trà Mèo — meo-mate.site

Trang cá nhân tĩnh của Trà Mèo và ứng dụng VibeXloom. Bản triển khai gốc dùng Cloudflare Workers Static Assets: trang chính viết bằng HTML/CSS/JavaScript; VibeXloom dùng React, TypeScript, Vite và Tailwind. Phần engine Python được chạy trong trình duyệt qua Pyodide. Không cần cơ sở dữ liệu hay dịch vụ trả phí.

## Yêu cầu

- Node.js 22 trở lên và npm.
- Python 3.10 trở lên (thư viện chuẩn; dùng để kiểm tra source Python, tạo payload và chạy preview cục bộ).

## Build và chạy thử

Tại thư mục gốc của repository:

```bash
npm ci
npm run build
python3 scripts/serve.py --port 8000
```

Mở `http://127.0.0.1:8000/`. Trang VibeXloom ở `http://127.0.0.1:8000/vibexloom/#/`. Có thể chạy `python3 scripts/serve.py --help` để đổi cổng hoặc thư mục public. Máy chủ Python chỉ dùng để preview cục bộ; mặc định nó chỉ lắng nghe trên `127.0.0.1`.

`npm run build` build app, tạo các payload Pyodide từ `python/src/`, kiểm tra cú pháp Python và chạy kiểm tra website cùng unit test của máy chủ Python. Python preview phục vụ các tệp đã build; nó không chuyển giao diện HTML/React thành một ứng dụng thuần Python.

Muốn dùng máy chủ phát triển Cloudflare như trước, chạy `npm run dev` sau khi đã cài dependency. Worker chạy tại `http://localhost:8787`.

## Pyodide engine

- `apps/vibexloom` nhúng iframe tại `/vibexloom-loader/` để chạy Pyodide; giao tiếp RPC dùng `postMessage`, có request ID, timeout và kiểm tra origin.
- `python/src/` là source Python. `scripts/build-pyodide.mjs` dùng pipeline VibeXloom để tạo payload có hash vào `public/vibexloom-loader/` khi build. Các payload và manifest được tạo lại; không cần commit thủ công.
- Mỗi module đăng ký API qua `js.window.__VXL_ENGINE__`; `loader.js` nạp theo thứ tự manifest.
- Pyodide cần tải runtime từ CDN khi mở tính năng trong trình duyệt; vì vậy lần chạy đầu cần kết nối Internet.

## Triển khai Cloudflare

```bash
npm run deploy
```

Lệnh build và kiểm tra trước khi gọi Wrangler. Đăng nhập bằng `npx wrangler login` hoặc cấu hình quyền Cloudflare ngoài repository. Không commit token, `.dev.vars`, `.env` hay cookie. Giữ `ALLOWED_HOST` trong `wrangler.jsonc` khớp domain chính. Máy chủ Python được thêm vào chỉ để preview cục bộ, không thay thế cấu hình triển khai Cloudflare.

## Đường dẫn

- `https://meo-mate.site/` — trang chính Trà Mèo.
- `https://meo-mate.site/vibexloom/#/` — VibeXloom; phần sau `#` được xử lý ở trình duyệt.

Các bước bảo trì, giới hạn gói và lưu ý bảo mật nằm trong [MAINTAINING.md](./MAINTAINING.md).

# Bảo trì meo-mate.site và VibeXloom

## Bố cục repository

```text
apps/vibexloom/       Nguồn React/TypeScript, Vite và dependency lock
public/               Tệp tĩnh được Workers phát hành
  assets/              Hình, biểu tượng và nhạc của trang chính
  scripts/             Hành vi trang chính
  styles/              CSS trang chính
  vibexloom/            Bundle production được build từ apps/vibexloom
src/index.js           Worker: host allowlist, phương thức và fallback 404
scripts/               Kiểm tra/build, preview Node và preview Python
  serve.py              Máy chủ preview Python, chỉ phục vụ thư mục public
tests/                  Unit test cho máy chủ preview Python
wrangler.jsonc         Binding, static assets, host và routing Worker
```

Không sửa bundle đã build trong `public/vibexloom/`. Sửa nguồn trong `apps/vibexloom/`, sau đó chạy `npm run build`. Tệp nguồn app không nằm trong thư mục assets mà Wrangler phát hành; Worker chỉ upload `public/`.

## Chỉnh app hoặc giao diện

- Giao diện trang chính: `public/index.html`, `public/styles/main.css`, `public/styles/discord-card.min.css` và `public/scripts/`.
- Giao diện VibeXloom: `apps/vibexloom/src/`.
- URL gốc của app: `apps/vibexloom/vite.config.ts` có `base: "/vibexloom/"`.
- App tự thêm hash gốc `#/` nếu người dùng mở `/vibexloom/` mà chưa có fragment.
- Build app ghi vào `public/vibexloom/`; Vite tắt source map và nén bundle production.
- Metadata trang chính và app lần lượt nằm ở `public/index.html` và `apps/vibexloom/index.html`.
- Việc đổi source hoặc cấu hình không tự tạo output. Người dùng bấm `Weave expression` hoặc `Ctrl+Enter`; output cũ được giữ lại cho tới khi tác vụ mới hoàn tất, và không thể export khi input đã đổi.
- `apps/vibexloom/src/lib/loom.worker.ts` chạy tác vụ trong Web Worker để giữ giao diện phản hồi. Mỗi lần tạo vẫn là một tác vụ đơn; cần benchmark riêng trước khi gọi đây là tăng tốc đa lõi.

Sau khi đổi đường dẫn, rà lại `public/manus-routes.json`, canonical URL, sitemap, liên kết điều hướng và kiểm thử.

## Nhạc nền và archive obfuscator

`public/scripts/boot.js` phát nhạc sau thao tác bấm của người dùng. Khi chưa có giá trị trong `localStorage`, âm lượng mặc định là 35%; giá trị 0 đã lưu vẫn giữ trạng thái tắt tiếng. `scripts/check-site.mjs` khóa hành vi mặc định này. Tệp MP3 hiện tại giải mã được và được phục vụ với MIME `audio/mpeg`.

Archive Python mới là một obfuscator Python chạy qua PyScript/Pyodide; nó không có bộ chuyển đổi JavaScript sang Python. Stub đầu ra giải nén marshal rồi gọi `exec`, và có kiểm tra hook/debugger. Không nhập loader hoặc kiểm tra chống phân tích đó vào frontend. PyScript/Pyodide còn cần `unsafe-eval`, trái với CSP hiện hành. Nếu bổ sung converter, phải giới hạn và công bố cú pháp được hỗ trợ, không thực thi mã nguồn đầu vào.

## Thẻ Discord — giữ nguyên nội dung

Discord component embed (`script#discord:component-embed`) và liên kết hồ sơ (`.presence-discord-link`) được khôi phục từ commit `7199bbe77e4182bf9a9d16e543e3c97faf2da11d`. Không sửa nội dung, ID, URL, nhãn, màu hoặc hình của hai block này. `scripts/check-site.mjs` khóa hash để phát hiện mọi thay đổi ngoài ý muốn. Chỉ thay đổi khi Phúc yêu cầu rõ ràng.

## Preview bằng Python

Sau `npm ci` và `npm run build`, có thể dùng `python3 scripts/serve.py --port 8000` rồi mở `http://127.0.0.1:8000/`. Server chỉ dùng cho preview cục bộ, mặc định bind vào loopback; nó giữ CSP riêng cho loader Pyodide, trả 404 thật, giới hạn GET/HEAD và hỗ trợ byte-range cho audio. Không phơi máy chủ `http.server` trực tiếp ra Internet để thay cho production server/Cloudflare Worker.

`npm run check` chạy kiểm tra website và `unittest` cho máy chủ Python. Chỉnh giao diện/app vẫn cần sửa HTML/CSS/JS hoặc React; Python preview chỉ phục vụ các tệp đã build, không biến UI thành Python.

## Kiểm thử trước khi push

```bash
npm ci
npm run build
npm run dev
```

Thử các địa chỉ `/`, `/vibexloom/#/`, `/vibexloom` và một đường dẫn không tồn tại. Kiểm tra giao diện ở điện thoại và desktop. `npm run build` sẽ dừng nếu thiếu tệp, route sai, CSP bị nới lỏng cho JavaScript, source map lọt vào bundle hoặc có dấu hiệu bí mật phổ biến.

## Workers Free và static assets

Cấu hình dùng binding `ASSETS`, không dùng database, Durable Objects hay API phía máy chủ. Static asset requests được Cloudflare phục vụ trực tiếp và không tính quota request Worker. `run_worker_first` chỉ gồm trang gốc, app shell và trang 404; không đặt `/*` vì mọi URL khớp mẫu đó sẽ gọi Worker. Mức giới hạn Workers Free được Cloudflare công bố là 100.000 request/ngày và 10 ms CPU cho mỗi lần Worker chạy. Các giới hạn có thể đổi; xem [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) và [Static Assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) trước khi thay đổi kiến trúc.

`not_found_handling: "404-page"` để Cloudflare phục vụ `public/404.html` với trạng thái 404. Hash như `#/` không được gửi đến máy chủ, nên không cần fallback SPA cho từng route client-side. Không đổi sang fallback SPA toàn site nếu muốn các URL không tồn tại vẫn trả 404 thật.

## Bảo vệ và giới hạn của mã trình duyệt

Worker chỉ cho phép `meo-mate.site` (và localhost khi phát triển) cùng phương thức GET/HEAD. Static headers đặt CSP, chặn nhúng iframe, hạn chế quyền trình duyệt, MIME sniffing và referrer. CSP cho phép inline style attributes vì một vài thành phần React tạo kích thước động; `script-src` vẫn chỉ cho `'self'` và không bật `unsafe-inline` hoặc `unsafe-eval`. Nếu đổi font, API hoặc CDN, cập nhật CSP tối thiểu cần thiết và chạy kiểm tra lại.

VibeXloom xử lý đầu vào trong trình duyệt, không gửi mã đến Worker. Không đưa secret vào frontend. Minify và tắt source map chỉ làm bundle khó đọc hơn; mọi JavaScript cần chạy trên trình duyệt vẫn có thể được tải và phân tích. Nếu sau này cần giữ kín thuật toán hoặc khóa, phải chuyển phần đó sang xử lý server-side và không bao giờ nhúng khóa vào bundle.

Bản generator deep-weave có thể xuất Python chứa payload đã biến đổi và thực thi payload đó khi người dùng chạy file xuất. Chỉ chạy output từ nguồn bạn tin cậy. Self-test trong trình duyệt kiểm tra tính lặp lại, shard round-trip, bộ lọc và giới hạn cấu trúc; nó không chạy CPython. Trong đợt tích hợp này, output các tier được kiểm tra bằng `ast.parse` nhưng không được thực thi.

Cloudflare Workers Free không cung cấp một cơ chế mã hóa source frontend thành nội dung bí mật. Không coi minification, CSP hoặc giới hạn host là biện pháp che giấu mã đã gửi cho khách.

## Thay đổi domain hoặc deploy

1. Cập nhật `ALLOWED_HOST` trong `wrangler.jsonc`.
2. Cập nhật canonical, Open Graph, sitemap và các URL tuyệt đối trong `public/index.html` cùng `apps/vibexloom/index.html`.
3. Kiểm tra SSL/TLS và cấu hình custom domain trong Cloudflare.
4. Chạy `npm run build`, sau đó `npm run deploy`.

Không commit API token Cloudflare. Dùng `npx wrangler login` để xác thực trong máy triển khai. HSTS hiện chỉ áp dụng cho host này; chỉ thêm `includeSubDomains` nếu mọi subdomain đều luôn phục vụ HTTPS.

## Tham khảo bảo mật

- [Cloudflare Workers Static Assets routing](https://developers.cloudflare.com/workers/static-assets/routing/)
- [Cloudflare Static Assets headers](https://developers.cloudflare.com/workers/static-assets/headers/)
- [Content Security Policy — MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)
- [Vite build options](https://vite.dev/config/build-options)

# Trà Mèo — Discord Bio

Trang **Discord Bio** tối giản, tập trung hoàn toàn vào hồ sơ Discord của **Trà Mèo** (`@meo_mate`), tối ưu sẵn cho **Cloudflare Workers gói Free** và hỗ trợ trực tiếp **Discord Component Embed** (`<script id="discord:component-embed" type="application/json">`).

## Điểm nổi bật

- **Tập trung 100% vào Discord Bio**: loại bỏ thanh điều hướng, sổ thơ, ghi chú pha trà và mã quảng cáo từ bản gốc — chỉ giữ một thẻ hồ sơ Discord hoàn chỉnh ở trung tâm màn hình.
- **Hỗ trợ Discord Component Embed chuẩn spec**:
  - Đặt nguyên vẹn thẻ `<script id="discord:component-embed" type="application/json">` ngay trong `<head>` của HTML tĩnh (`public/index.html`) để crawler `Discordbot/2.0` đọc được mà không cần chạy JavaScript.
  - Kèm đầy đủ thẻ **Open Graph** (`og:*`) và `theme-color: #5665f2` làm fallback khi nền tảng không hiển thị Component Embed.
  - Giữ đúng ảnh gốc tại `public/assets/tea-cat.webp` và cấu hình `Cross-Origin-Resource-Policy: cross-origin` cho `/assets/*`.
  - Có nút **Xem thẻ embed** ngay dưới thẻ để xem trước trực tiếp từ chính thẻ `<script>` trong `<head>` (kèm đếm byte/component).
- **Đồng bộ Discord thời gian thực qua Lanyard** (REST + WebSocket tự kết nối lại):
  - Avatar (kể cả GIF động), khung trang trí avatar (`avatar_decoration_data`), thẻ máy chủ (`primary_guild`), huy hiệu (`public_flags`).
  - Trạng thái (`online` / `idle` / `dnd` / `offline`), thiết bị đang mở, Custom Status (kèm emoji thường/custom).
  - Rich Presence (game/app đang mở, thời gian trôi qua) và Spotify (ảnh bìa, thanh tiến độ theo giây).
  - Ngày gia nhập Discord tính chính xác từ Snowflake ID (`1159075341227278377`).
- **Màn hình tải & nhấn để vào + nhạc nền**:
  - Vòng tròn SVG + thanh tiến trình đồng bộ với font, ảnh banner và dữ liệu Lanyard (có chốt an toàn để không bao giờ bị kẹt).
  - Sau khi tải xong, bấm bất kỳ đâu (hoặc `Nhấn để vào` / `Enter` / `Space`) để mở trang kèm hiệu ứng gợn sóng, gió thổi lá và tự phát bài **`Bầu Trời Mới`** (`public/assets/bau-troi-moi.mp3`) với âm lượng tăng mượt (*fade-in*). Có thêm nút `Vào không bật nhạc`.
  - Thanh phát nhạc gọn ngay dưới thẻ: phát/tạm dừng, tua nhạc, equalizer `scaleY`, tắt/bật tiếng và lưu âm lượng vào `localStorage`.
- **Hiệu ứng rơi nâng cấp & tối ưu FPS (60–120fps)**:
  - Canvas 2D dựng sẵn **sprite offscreen** (lá trà & cánh hoa rơi lật 3D theo chiều sâu, hạt sương mờ, đom đóm/sao 4 cánh lấp lánh, tia sáng khi bấm) — vẽ trực tiếp qua `drawImage` + `setTransform`, không `save/restore`, không tạo chuỗi hay `splice` mỗi khung hình.
  - Chuẩn hóa tốc độ theo `dt` (chạy đều trên màn 60Hz/90Hz/120Hz/144Hz), dùng **một vòng `requestAnimationFrame` duy nhất**, tự dừng khi ẩn tab và tôn trọng `prefers-reduced-motion`.
  - **Loại bỏ hoàn toàn** `filter: blur()`, `backdrop-filter`, `mix-blend-mode`, `mask-composite`, `@property` paint và SVG `feTurbulence`; mọi animation chỉ dùng `transform` / `opacity` (viền xoay dùng `rotate()`, thanh tiến trình dùng `scaleX()`, equalizer dùng `scaleY()`).
  - Giữ DPR canvas ở `1x` cho các hạt rơi mềm (giảm 2.25×–9× pixel fill-rate trên màn Retina/điện thoại), giữ nguyên độ nét 2×/3× cho chữ, icon, ảnh và thẻ; tự phân tầng cấu hình (`high` / `medium` / `low`) và có **bộ giám sát FPS tự giảm tải** nếu máy yếu bị tụt khung hình.
- **Không phụ thuộc thư viện bên ngoài**: HTML/CSS/JS thuần, font tiếng Việt (`Be Vietnam Pro`, `Lora`, `JetBrains Mono`) tự host trong `public/assets/fonts/`.

## Cấu trúc thư mục

```text
├── public/
│   ├── index.html          # HTML tĩnh chứa thẻ discord:component-embed & Open Graph
│   ├── 404.html            # Trang 404 đồng bộ giao diện
│   ├── _headers            # Security headers & cache-control cho Cloudflare Workers
│   ├── robots.txt          # Cho phép Discordbot, Twitterbot và crawler
│   ├── sitemap.xml
│   ├── assets/             # tea-cat.webp, bau-troi-moi.mp3, tea-mark.svg, discord-mark.svg, fonts/
│   ├── styles/             # fonts.css, main.css
│   └── scripts/            # app.js
├── scripts/
│   └── validate-embed.mjs  # Kiểm tra cú pháp, dung lượng <= 3000B & quy tắc Discord
├── wrangler.jsonc          # Cấu hình Cloudflare Workers Static Assets (gói Free)
└── package.json
```

## Vì sao chạy cực tốt trên Cloudflare Workers Free?

Trong `wrangler.jsonc`, dự án dùng chế độ **Static Assets thuần** (không khai báo `"main"` hay `run_worker_first`):
- Mọi request tới HTML, CSS, JS, font và ảnh được Cloudflare phục vụ trực tiếp từ edge CDN — **miễn phí và không giới hạn số lượng request**, **không** trừ vào hạn mức 100.000 request/ngày hay giới hạn 10ms CPU của gói Free.
- Không cần KV, D1 hay R2.
- `public/_headers` được Workers Static Assets tự động áp dụng.

## Triển khai lên Cloudflare Workers

### Cách 1: Bằng dòng lệnh (Wrangler)

```bash
npm run check
npx wrangler login
npx wrangler deploy
```

### Cách 2: Kết nối Git trên Cloudflare Dashboard

1. Vào **Cloudflare Dashboard → Workers & Pages → Create → Import a repository**.
2. Chọn repo này.
3. **Build command**: để trống (không cần build), **Deploy command**: `npx wrangler deploy`.
4. Sau khi deploy, vào **Settings → Domains & Routes** để gắn domain riêng `meo-mate.site` (hoặc bỏ comment mục `routes` trong `wrangler.jsonc`).

## Kiểm tra thẻ Discord Component Embed

Chạy kiểm tra cục bộ trước khi deploy:

```bash
npm run check
```

Sau khi deploy lên HTTPS, dán URL `https://meo-mate.site/` vào [Discord Embed Debugger](https://discord.com/developers/embeds) để kiểm tra. Nếu Discord cache bản cũ, hãy thử thêm tham số truy vấn tạm như `?v=2` hoặc gửi trong kênh mới.

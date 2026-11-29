# Mate Cat Library & Trà Mèo — `meo-mate.site` (`Meo73preb/Discord-Bio`)

Trang giới thiệu **Mate Cat Library v1.2** (thư viện giao diện Luau một tệp cho Roblox) kết hợp góc làm việc đêm của
**Trà Mèo**, chạy trên **Cloudflare Workers Static Assets**. Không dùng framework nặng, không database, không bước build
frontend phức tạp và **không lưu bất kỳ API key / token / secret nào trong mã nguồn**. Toàn bộ tài nguyên tĩnh nằm trong
`public/`; Worker `src/index.js` đảm nhiệm ba việc: giới hạn đúng domain chính, phục vụ điểm cuối kép `/Library` (Luau
thô cho client API, trang mô phỏng cho trình duyệt), và trả trang `404.html` an toàn.

> “Nước sôi rồi nguội. Người đến rồi đi. Trà thì vẫn ấm.”

## Quy tắc kỹ thuật & an toàn bí mật

| Hạng mục | Quy định |
| --- | --- |
| Kho GitHub chính thức | `https://github.com/Meo73preb/Discord-Bio` |
| Domain | **Duy nhất** `meo-mate.site` khi chạy thật (`ALLOWED_HOST`). |
| Host lạ | Worker trả `404` gọn (không redirect, không phục vụ nội dung). |
| Không chứa bí mật | Không nhúng token, API key, webhook, `account_id` hay `.env`/`.dev.vars` vào Git. Đã có quét tự động trong `scripts/check-routes.mjs`. |
| URL không tồn tại | Trả trang `public/404.html` với HTTP `404`, header `no-store` + `noindex`. |
| Trang 404 | Hash 21 ký tự đổi ngẫu nhiên trong 10–21 giây rồi **tự dừng**, **không chuyển hướng**. |
| CSP | Không có `unsafe-inline`: toàn bộ CSS/JS tách thành file ngoài, không gán `style=""` inline. |
| Cache CSS/JS | Mọi link mang `?v=YYYYMMDD-N` đồng nhất và header `max-age=0, must-revalidate`. |
| Nguồn chuẩn sản phẩm | `src/library.lua` (`Library.Version = "1.2"`, `DEFAULT_THEME = Color3.fromRGB(198, 242, 78)` / `#C6F24E`), đồng bộ qua `public/scripts/product-data.js` và kiểm tra tự động trong `scripts/check-routes.mjs`. |
| `/Library` | Client API nhận **Luau thô** (`text/plain; charset=utf-8`), trình duyệt / bot xem trước nhận trang **HTML mô phỏng**. Không cache (`no-store`). |

## Định hướng giao diện: Góc làm việc đêm bên ấm trà

- **Bảng màu ấm, rõ tương phản**: nền giấy ngà `#F6F1E7` & kem nhạt `#EDE6D7`; chữ và vùng nhấn xanh lá thông đậm
  `#10231A` / `#173426`; điểm nhấn đất nung `#984F2E` tiết chế. Màu lime `#C6F24E` chỉ xuất hiện đúng chỗ bên trong cửa
  sổ UI của Mate Cat Library (khớp `src/library.lua`) và chấm trạng thái trên nền tối.
- **Typography phân cấp rõ**: `Space Grotesk` cho tiêu đề, `Be Vietnam Pro` cho nội dung tiếng Việt dễ đọc, `JetBrains Mono`
  dành riêng cho mã Luau, API và nhãn kỹ thuật.
- **Vào thẳng nội dung, không cổng chặn**: người mới nhìn thấy ngay Mate Cat Library là gì, thử được cửa sổ UI mô phỏng,
  sao chép mã mẫu và đọc hướng dẫn 4 bước ngay từ trang đầu. Nhạc nền (`bau-troi-moi.mp3`) hoàn toàn tùy chọn (opt-in),
  không tự tải và không tự phát.
- **Giữ bản sắc Trà Mèo**: hồ sơ ngắn gọn kèm tranh minh họa gốc `tea-cat.webp`, trạng thái Discord/Spotify trực tiếp qua
  Lanyard (API công khai chỉ đọc theo Discord User ID, không cần key), hai câu tâm ngữ chọn lọc và các ngăn sổ tay
  `<details>` lưu bài tứ tuyệt cùng bài thơ mười dòng cho người muốn đọc sâu.

## `/Library` — một đường dẫn, hai định dạng

```text
GET /Library            → text/plain; charset=utf-8   (Luau v1.2, dành cho game:HttpGet / curl)
GET /Library?raw=1      → luôn trả Luau thô (dùng khi mở từ trình duyệt để đọc mã)
GET /Library?preview=1  → luôn trả trang HTML mô phỏng
```

Dùng trong Luau (phía Client):

```lua
local Library = loadstring(game:HttpGet("https://meo-mate.site/Library"))()
local window = Library:Window({ Title = "Trà Thất" })
window:Tab("Trang chủ"):Button("Rót trà", function()
    window:Notify("Đã rót", "Mời ngồi.", 3)
end)
```

## Cấu trúc thư mục

```text
public/
  index.html               trang chính: Hero, Mate Cat Library, Demo, Bắt đầu, Hồ sơ, Ghi chép, Kết nối
  library.html             trang HTML mô phỏng trả cho trình duyệt khi mở /Library
  404.html                 trang 404 mô phỏng không chuyển hướng
  styles/main.css          hệ thống giao diện giấy ngà + xanh lá thông + cửa sổ Mate Cat Library
  styles/library.css       giao diện trang mô phỏng /Library
  styles/404.css           giao diện trang 404
  scripts/product-data.js  nguồn dữ liệu sản phẩm đồng bộ với src/library.lua
  scripts/boot.js          menu di động accessible + nhạc nền opt-in
  scripts/sandbox.js       tương tác demo (tab, button, toggle, dropdown, slider, đóng/mở, copy mã)
  scripts/app.js           đồng hồ, Lanyard REST/WebSocket, Spotify, sao chép Discord ID
  scripts/library.js       tương tác cửa sổ mô phỏng tại /Library?preview=1
  scripts/404.js           hash ngẫu nhiên 21 ký tự, tự dừng sau 10–21 giây
  _headers                 CSP chặt + security headers + Cache-Control
  assets/                  tea-cat.webp, bau-troi-moi.mp3, tea-mark.svg, fog-discord-mark.svg, OG
src/index.js               Cloudflare Worker router
src/library.lua            nguồn Luau duy nhất của Mate Cat Library v1.2
scripts/check-routes.mjs   kiểm tra tĩnh + quét rò rỉ bí mật trước khi deploy
wrangler.jsonc             cấu hình Worker + Static Assets + rule Text cho **/*.lua
```

## Chạy thử, Kiểm tra & Khởi tạo Repo sạch

Yêu cầu **Node.js 22+**.

```bash
npm install
npm run dev            # http://localhost:8787
npm run check          # check:routes + wrangler deploy --dry-run
```

### Đẩy lên kho mới `Meo73preb/Discord-Bio` (không mang lịch sử Git cũ)

```bash
mkdir Discord-Bio && cd Discord-Bio
unzip ../file.zip
git init -b main
git add .
git commit -m "chore: khởi tạo sạch Discord-Bio & Mate Cat Library v1.2"
git remote add origin https://github.com/Meo73preb/Discord-Bio.git
git push -u origin main
```

**Lưu ý khi nối Cloudflare Workers với `Meo73preb/Discord-Bio`:**
- Trong `wrangler.jsonc`, trường `"name"` đã được đặt sẵn là `"discord-bio"` (khớp mặc định khi bạn vào **Cloudflare
  Dashboard → Workers & Pages → Create → Import a repository → `Discord-Bio`**). Sau khi tạo xong, vào **Settings →
  Domains & Routes** để gắn lại Custom Domain `meo-mate.site`.
- Nếu bạn nối vào một Worker có sẵn mang tên khác, chỉ cần đổi `"name"` trong `wrangler.jsonc` trùng với tên Worker đó.
- Nhớ gỡ GitHub App/Webhook cũ trên repo sắp xoá và **thu hồi (revoke/rotate)** toàn bộ API token, Cloudflare token hoặc
  GitHub PAT từng tạo trước đây.

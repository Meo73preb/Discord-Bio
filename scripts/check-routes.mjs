/**
 * Kiểm tra tĩnh trước khi deploy: chạy `npm run check`.
 *
 * Bắt sớm các lỗi nghiêm trọng:
 *   1. Thiếu file bắt buộc trong public/
 *   2. Link nội bộ hoặc #fragment không tồn tại
 *   3. Lệch phiên bản / màu mặc định giữa `src/library.lua` và giao diện web
 *   4. Mất nội dung thương hiệu / bài thơ lưu trữ / các khối UX chính
 *   5. Vi phạm CSP (inline <style>, inline <script>, thuộc tính style="", style.cssText)
 *   6. Sai hành vi 404 hoặc hỏng contract điểm cuối /Library
 *   7. Thiếu ?v= chống cache cũ cho CSS/JS
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");

const read = (relative) => readFile(path.join(root, relative), "utf8");
const exists = async (relative) => {
  try {
    await access(path.join(publicDir, relative));
    return true;
  } catch {
    return false;
  }
};

const [
  html,
  notFoundHtml,
  libraryHtml,
  worker,
  headers,
  wranglerText,
  productDataJs,
  appJs,
  notFoundJs,
  libraryJs,
  bootJs,
  sandboxJs,
  mainCss,
  notFoundCss,
  libraryCss,
  libraryLua,
] = await Promise.all([
  read("public/index.html"),
  read("public/404.html"),
  read("public/library.html"),
  read("src/index.js"),
  read("public/_headers"),
  read("wrangler.jsonc"),
  read("public/scripts/product-data.js"),
  read("public/scripts/app.js"),
  read("public/scripts/404.js"),
  read("public/scripts/library.js"),
  read("public/scripts/boot.js"),
  read("public/scripts/sandbox.js"),
  read("public/styles/main.css"),
  read("public/styles/404.css"),
  read("public/styles/library.css"),
  read("src/library.lua"),
]);

const errors = [];
const warn = (message) => errors.push(message);

/** 1. File bắt buộc phải tồn tại. */
const requiredFiles = [
  "index.html",
  "404.html",
  "library.html",
  "robots.txt",
  "sitemap.xml",
  ".well-known/discord",
  "favicon.ico",
  "assets/fog-discord-mark.svg",
  "assets/tea-mark.svg",
  "assets/tea-cat.webp",
  "assets/bau-troi-moi.mp3",
  "assets/apple-touch-icon.png",
  "styles/main.css",
  "styles/404.css",
  "styles/library.css",
  "scripts/product-data.js",
  "scripts/app.js",
  "scripts/404.js",
  "scripts/boot.js",
  "scripts/sandbox.js",
  "scripts/library.js",
];
for (const file of requiredFiles) {
  if (!(await exists(file))) warn(`Thiếu file bắt buộc trong public/: /${file}`);
}

/** 2. Mọi href/src nội bộ trong HTML phải trỏ tới file/anchor có thật và không dùng placeholder #. */
const checkedDocs = [
  ["public/index.html", html],
  ["public/404.html", notFoundHtml],
  ["public/library.html", libraryHtml],
];
for (const [label, doc] of checkedDocs) {
  const ids = new Set([...doc.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]));
  for (const match of doc.matchAll(/\b(?:href|src|poster|action)\s*=\s*(["'])(.*?)\1/gs)) {
    const value = match[2].trim();
    if (value === "#") {
      warn(`${label}: không được dùng href="#" rỗng.`);
      continue;
    }
    if (!value || /^(?:https?:|\/\/|data:|mailto:|tel:|javascript:)/i.test(value)) continue;

    if (value.startsWith("#")) {
      const fragment = decodeURIComponent(value.slice(1));
      if (!ids.has(fragment)) warn(`${label}: fragment không tồn tại — ${value}`);
      continue;
    }

    const url = new URL(value, "https://local.invalid/");
    if (url.origin !== "https://local.invalid") continue;

    const pathname = decodeURIComponent(url.pathname);
    // Route do Worker xử lý, không phải file tĩnh trong public/.
    if (/^\/library\/?$/i.test(pathname)) continue;
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    if (relative.includes("..")) {
      warn(`${label}: URL vượt khỏi thư mục public — ${value}`);
      continue;
    }
    if (!(await exists(relative))) warn(`${label}: không có file cho URL nội bộ — ${value}`);
  }
}

/** 3. Đồng bộ phiên bản & màu mặc định từ nguồn chuẩn `src/library.lua`. */
const luaVersionMatch = libraryLua.match(/Library\.Version\s*=\s*"([^"]+)"/);
const luaThemeMatch = libraryLua.match(/DEFAULT_THEME\s*=\s*Color3\.fromRGB\(\s*(\d+\s*,\s*\d+\s*,\s*\d+)\s*\)/);
if (!luaVersionMatch) {
  warn("src/library.lua: không tìm thấy Library.Version.");
} else {
  const canonicalVersion = luaVersionMatch[1];
  if (!productDataJs.includes(`version: "${canonicalVersion}"`)) {
    warn(`product-data.js lệch phiên bản với src/library.lua (${canonicalVersion}).`);
  }
  if (!html.includes(`>${canonicalVersion}<`)) {
    warn(`public/index.html chưa hiển thị phiên bản chuẩn ${canonicalVersion}.`);
  }
  if (!libraryHtml.includes(`>${canonicalVersion}<`)) {
    warn(`public/library.html chưa hiển thị phiên bản chuẩn ${canonicalVersion}.`);
  }
  if (/Mate Cat Library[^<]{0,20}1\.1\b/i.test(html + libraryHtml)) {
    warn("Còn sót số phiên bản cũ 1.1 trên giao diện công khai.");
  }
}
if (!luaThemeMatch) {
  warn("src/library.lua: không tìm thấy DEFAULT_THEME.");
} else {
  const canonicalRgb = luaThemeMatch[1].replace(/\s+/g, " ");
  if (!productDataJs.includes(`defaultThemeRgb: "${canonicalRgb}"`)) {
    warn(`product-data.js lệch DEFAULT_THEME với src/library.lua (${canonicalRgb}).`);
  }
  if (!html.includes(`Color3.fromRGB(${canonicalRgb})`)) {
    warn(`public/index.html thiếu giá trị DEFAULT_THEME chuẩn Color3.fromRGB(${canonicalRgb}).`);
  }
  if (!libraryHtml.includes(`Color3.fromRGB(${canonicalRgb})`)) {
    warn(`public/library.html thiếu giá trị DEFAULT_THEME chuẩn Color3.fromRGB(${canonicalRgb}).`);
  }
  if ((html + libraryHtml).includes("158, 207, 174")) {
    warn("Còn sót giá trị màu mặc định cũ Color3.fromRGB(158, 207, 174).");
  }
}

/** 4. Các khối sản phẩm, nội dung thương hiệu & thơ gốc không được mất. */
const verseLines = [
  "Nước sôi đánh thức lá trà xanh,",
  "Khói tỏa sương bay mộng chẳng thành.",
  "Đắng chát đầu môi rồi ngọt hậu,",
  "Trần gian mấy kẻ giữ tâm thanh?",
];
for (const line of verseLines) {
  if (!html.includes(`>${line}</span>`)) warn(`Tứ tuyệt bị thiếu hoặc đã đổi: ${line}`);
}

const originalPoem = [
  "Sương khói mờ nhân ảnh,",
  "Đời thực thực hư hư.",
  "Ngươi bảo ta sai trái?",
  "Hãy tự đúng trước dư!",
  "Thật nực cười nhân thế,",
  "Mang hắc ám trong tim.",
  "Lại giương cao lưỡi kiếm,",
  "Đòi diệt sạch bóng đêm?",
  "Sảy chân vào cõi mộng,",
  "Trường sinh hay nấm mồ?",
];
for (const line of originalPoem) {
  if (!html.includes(`>${line}</span>`)) warn(`Bài thơ gốc 10 dòng bị thiếu hoặc đã đổi: ${line}`);
}

for (const phrase of [
  "Nước sôi trăm độ mới dậy hương trà",
  "Nâng chén trà lên là buông xuống muộn phiền",
  "Lửa thử vàng, nước sôi thử trà",
  "Trong chén trà có cả đất trời",
]) {
  if (!html.includes(phrase)) warn(`Tâm ngữ thiếu câu: ${phrase}`);
}

for (const [feature, snippet] of [
  ["Khu vực Mate Cat Library", 'id="library"'],
  ["Khu vực Demo tương tác", 'id="library-demo"'],
  ["Khu vực Bắt đầu nhanh", 'id="quickstart"'],
  ["Khu vực Hồ sơ Trà Mèo", 'id="profile"'],
  ["Khu vực Ghi chép & Tâm ngữ", 'id="notes"'],
  ["Khu vực Kết nối", 'id="connect"'],
  ["Menu điều hướng di động", 'id="mobile-nav"'],
  ["Nút bật/tắt menu di động", 'id="menu-toggle"'],
  ["Spotify widget", 'id="spotify-widget"'],
  ["Đồng hồ giờ địa phương", 'id="local-time"'],
  ["Sandbox log Luau", 'id="sandbox-log"'],
  ["Thẻ nhạc nền opt-in", 'id="ambience"'],
  ["Bảng điều khiển nhạc nền", 'id="ambience-panel"'],
]) {
  if (!html.includes(snippet)) warn(`Thiếu thành phần bắt buộc trong index.html: ${feature}`);
}

// Không được bắt người dùng chờ màn hình boot chặn nội dung.
if (/id="page-loader"|aria-modal="true"[^>]*boot/i.test(html)) {
  warn("Không được dùng màn hình boot toàn trang chặn người dùng đọc nội dung.");
}
if (!mainCss.includes("--lime:")) warn("main.css thiếu biến màu nhấn --lime.");
if (!mainCss.includes("#f6f1e7")) warn("main.css thiếu nền giấy ngà ấm #f6f1e7.");
if (!appJs.includes("refreshSpotifyProgress")) warn("app.js thiếu đồng bộ tiến độ Spotify.");
if (!sandboxJs.includes("tab:Slider")) warn("sandbox.js thiếu log tab:Slider.");
if (!sandboxJs.includes("tab:Toggle")) warn("sandbox.js thiếu log tab:Toggle.");
if (!bootJs.includes("audio.play()")) warn("boot.js: nhạc nền phải được bật thủ công qua audio.play().");
if (!bootJs.includes("visibilitychange")) warn("boot.js: thiếu cơ chế dừng nhạc khi ẩn tab.");

/** 4b. Không còn code rác / tích hợp ngoài đã loại bỏ / link repo cũ sắp xoá. */
const removedPatterns = [
  [/\byoutube\b|iframe_api|youtube-player|frame-src/i, "player nhúng ngoài (chỉ cho phép nhạc nền nội bộ)"],
  [/fog-forest-hero/i, "ảnh nền sương cũ"],
  [/Screenshot_20260910_163210_Discord/i, "ảnh OG tên cũ đã xoá"],
  [/Meo73preb\/bio-discord/i, "link kho GitHub cũ (phải trỏ tới Meo73preb/Discord-Bio)"],
];
for (const [pattern, label] of removedPatterns) {
  for (const [file, content] of [
    ["public/index.html", html],
    ["public/library.html", libraryHtml],
    ["public/404.html", notFoundHtml],
    ["public/scripts/product-data.js", productDataJs],
    ["public/styles/main.css", mainCss],
    ["public/_headers", headers],
  ]) {
    if (pattern.test(content)) warn(`${file} còn tham chiếu ${label}.`);
  }
}

/** 4d. Chốt chặn rò rỉ token / API key / webhook / khoá bí mật trong mã nguồn. */
const secretPatterns = [
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{25,}\b/, "GitHub Personal Access Token"],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}\b/, "GitHub Fine-grained Token"],
  [/https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/i, "Discord Webhook URL"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "Khoá riêng tư (Private Key)"],
  [/\bCLOUDFLARE_API_TOKEN\s*=\s*["']?[A-Za-z0-9_-]{20,}/, "Cloudflare API Token cứng"],
];
for (const [pattern, label] of secretPatterns) {
  for (const [file, content] of [
    ["public/index.html", html],
    ["public/library.html", libraryHtml],
    ["public/404.html", notFoundHtml],
    ["public/scripts/product-data.js", productDataJs],
    ["public/scripts/boot.js", bootJs],
    ["public/scripts/sandbox.js", sandboxJs],
    ["public/scripts/app.js", appJs],
    ["public/scripts/library.js", libraryJs],
    ["public/scripts/404.js", notFoundJs],
    ["src/index.js", worker],
    ["src/library.lua", libraryLua],
    ["wrangler.jsonc", wranglerText],
  ]) {
    if (pattern.test(content)) warn(`${file} phát hiện dấu hiệu rò rỉ bí mật: ${label}.`);
  }
}

/** 4c. Chỉ đúng một tệp nhạc nội bộ được tham chiếu. */
for (const [file, content] of [
  ["public/index.html", html],
  ["public/styles/main.css", mainCss],
  ["public/scripts/boot.js", bootJs],
]) {
  for (const match of content.matchAll(/["'(](\/?(?:assets\/)?[\w./-]+\.mp3)["')]/gi)) {
    if (!/^\/?assets\/bau-troi-moi\.mp3$/.test(match[1])) {
      warn(`${file}: nhạc ngoài phạm vi cho phép — ${match[1]}`);
    }
  }
}

/** 5. Toàn bộ JS/CSS phải là file ngoài — CSP không cho phép inline. */
for (const [file, doc] of checkedDocs) {
  if (/<style[\s>]/i.test(doc)) warn(`${file} còn <style> inline — CSP sẽ chặn.`);
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(doc)) warn(`${file} còn <script> inline — CSP sẽ chặn.`);
  if (/\sstyle=["']/i.test(doc)) warn(`${file} còn style="" inline — CSP sẽ chặn.`);
}
for (const [file, scriptText] of [
  ["public/scripts/product-data.js", productDataJs],
  ["public/scripts/boot.js", bootJs],
  ["public/scripts/sandbox.js", sandboxJs],
  ["public/scripts/app.js", appJs],
  ["public/scripts/library.js", libraryJs],
]) {
  if (/\.style\.cssText\s*=|setAttribute\(\s*["']style["']/i.test(scriptText)) {
    warn(`${file} gán style inline qua JS (style.cssText / setAttribute('style')) — vi phạm CSP style-src.`);
  }
}

/** 6. Trang 404: hash 21 ký tự, không tự chuyển hướng, phiên 10–21 giây. */
if (!/new Uint8Array\(21\)/.test(notFoundJs)) warn("404: hash không còn đúng 21 ký tự.");
if (!/10000 \+ Math\.floor\(Math\.random\(\) \* 11001\)/.test(notFoundJs)) {
  warn("404: phiên mô phỏng không còn nằm trong khoảng 10–21 giây.");
}
if (/location\.(assign|replace|href)|location\s*=|meta[^>]+http-equiv=["']?refresh/i.test(notFoundJs + notFoundHtml)) {
  warn("404: vẫn còn logic tự chuyển hướng — yêu cầu là KHÔNG chuyển hướng.");
}
if (!/refreshState|replaceState/.test(notFoundJs)) warn("404: hash phải đổi bằng history.replaceState.");
if (!/visibilitychange|pagehide/.test(notFoundJs)) warn("404: thiếu cơ chế dừng khi rời tab.");

/** 6b. /Library: Lua thô cho API, trang mô phỏng cho trình duyệt/log. */
if (!/serveLibrary/.test(worker)) warn("Worker thiếu route /Library.");
if (!/isLibraryRoute/.test(worker)) warn("Worker chưa nhận diện đường dẫn /Library.");
if (!/classifyClient/.test(worker)) warn("Worker thiếu bước phân loại client cho /Library.");
if (!/import librarySource from "\.\/library\.lua"/.test(worker)) warn("Worker phải import src/library.lua.");
if (!/Sec-Fetch-Mode/i.test(worker)) warn("Worker thiếu dấu hiệu nhận biết trình duyệt (Sec-Fetch-Mode).");
if (!/LIBRARY_PREVIEW_PAGE = "\/library\.html"/.test(worker)) warn("Worker phải trả trang mô phỏng /library.html.");
if (!/text\/plain; charset=utf-8/.test(worker)) warn("Worker phải trả Lua với Content-Type text/plain.");
if (!libraryLua.startsWith("--[[") && !libraryLua.includes("local Library = {}")) {
  warn("src/library.lua không giống thư viện Luau.");
}
if (!libraryLua.includes("Color3.fromRGB(198, 242, 78)")) {
  warn("src/library.lua chưa dùng màu nhấn lime (198, 242, 78).");
}
if (!libraryLua.includes("return Library")) warn("src/library.lua phải return Library.");
if (/<script/i.test(libraryLua)) warn("src/library.lua không được chứa thẻ HTML.");
if (!libraryJs.includes("lib-window")) warn("library.js: thiếu tham chiếu cửa sổ mô phỏng.");

/** 6c. Nhạc nền: đúng tệp MP3. */
{
  const music = await readFile(path.join(publicDir, "assets/bau-troi-moi.mp3"));
  const looksMp3 =
    music.subarray(0, 3).toString("latin1") === "ID3" || (music[0] === 0xff && (music[1] & 0xe0) === 0xe0);
  if (!looksMp3) warn("assets/bau-troi-moi.mp3 không phải tệp MP3 hợp lệ.");
  if (music.length > 12 * 1024 * 1024) warn("assets/bau-troi-moi.mp3 lớn hơn 12MB — nên nén lại.");
}

/** 7. Worker + cấu hình Wrangler. */
if (!/status:\s*404/.test(worker)) warn("Worker phải trả HTTP 404 cho URL không tồn tại.");
if (!worker.includes('"/404.html"') && !worker.includes("NOT_FOUND_PATH")) {
  warn("Worker không trỏ tới trang 404.html.");
}
if (!/ALLOWED_HOST/.test(worker)) warn("Worker thiếu kiểm tra ALLOWED_HOST (chỉ một domain duy nhất).");

let config;
try {
  config = JSON.parse(wranglerText);
} catch {
  warn("wrangler.jsonc không phải JSON hợp lệ.");
}
if (config) {
  if (config.main !== "./src/index.js") warn("wrangler.jsonc: main phải là ./src/index.js.");
  if (config.assets?.binding !== "ASSETS") warn("wrangler.jsonc: thiếu assets.binding = ASSETS.");
  if (config.assets?.not_found_handling !== "none") {
    warn('wrangler.jsonc: not_found_handling phải là "none" để Worker tự xử lý 404.');
  }
  if (!Array.isArray(config.assets?.run_worker_first) || !config.assets.run_worker_first.includes("/*")) {
    warn('wrangler.jsonc: run_worker_first phải chứa "/*" để Worker kiểm tra host.');
  }
  if (!config.vars?.ALLOWED_HOST) warn("wrangler.jsonc: thiếu vars.ALLOWED_HOST.");
  if (config.vars?.DEV_PREVIEW) warn("wrangler.jsonc: không được bật DEV_PREVIEW trong cấu hình deploy thật.");
  const luaRule = (config.rules || []).find((rule) => (rule.globs || []).includes("**/*.lua"));
  if (!luaRule) warn("wrangler.jsonc: cần rules Text cho **/*.lua để import src/library.lua.");
  else if (luaRule.type !== "Text") warn("wrangler.jsonc: rule cho **/*.lua phải là type Text.");
}

/** 8. CSP: không có 'unsafe-inline' cho script/style, đủ host cho ảnh/fetch. */
const csp = (headers.match(/Content-Security-Policy:\s*(.+)/i) || [])[1] || "";
if (!csp) warn("public/_headers thiếu Content-Security-Policy.");
const directives = Object.fromEntries(
  csp
    .split(";")
    .map((part) => part.trim().split(/\s+/))
    .filter(([name]) => name)
    .map(([name, ...values]) => [name, values.join(" ")]),
);
if (/unsafe-inline/.test(directives["script-src"] || "")) warn("CSP: script-src không được có 'unsafe-inline'.");
if (/unsafe-inline|unsafe-eval/.test(directives["style-src"] || "")) {
  warn("CSP: style-src không được có 'unsafe-inline'.");
}
for (const [directive, host] of [
  ["connect-src", "https://api.lanyard.rest"],
  ["connect-src", "wss://api.lanyard.rest"],
  ["img-src", "https://cdn.discordapp.com"],
  ["img-src", "https://i.scdn.co"],
  ["style-src", "https://fonts.googleapis.com"],
  ["font-src", "https://fonts.gstatic.com"],
  ["media-src", "'self'"],
]) {
  if (!(directives[directive] || "").includes(host)) warn(`CSP: ${directive} thiếu ${host}.`);
}
if (/www\./i.test(headers) || /www\./i.test(worker) || /www\./i.test(html)) {
  warn("Còn tham chiếu www.* — dự án chỉ hỗ trợ một domain duy nhất.");
}

/** 9. HTML head: canonical trỏ đúng domain duy nhất. */
if (!html.includes('<link rel="canonical" href="https://meo-mate.site/"')) {
  warn("index.html: canonical phải là https://meo-mate.site/.");
}

/** 10. Cache: CSS/JS phải có ?v= thống nhất và không được cache mù. */
const versionsSeen = new Set();
for (const [file, doc] of checkedDocs) {
  for (const match of doc.matchAll(/(?:href|src)="(\/(?:styles|scripts)\/[^"]+)"/g)) {
    const vMatch = match[1].match(/\?v=([^"&]+)/);
    if (!vMatch) warn(`${file}: thiếu ?v= cho ${match[1]} — dễ dính CSS/JS cũ.`);
    else versionsSeen.add(vMatch[1]);
  }
}
if (versionsSeen.size > 1) {
  warn(`Phiên bản ?v= giữa các tệp HTML chưa đồng nhất: ${[...versionsSeen].join(", ")}`);
}
for (const block of headers.split(/\n(?=\S)/)) {
  if (/^\/(styles|scripts)\//.test(block)) {
    const m = /max-age=(\d+)/.exec(block);
    if (m && Number(m[1]) > 300) warn(`_headers: ${block.split("\n")[0]} cache quá lâu (max-age=${m[1]}).`);
  }
}
if (/\$\("([\w-]+)"\)\.textContent/.test(appJs)) {
  warn("app.js còn gán textContent trực tiếp qua $() — phải dùng setText() để không chết script khi thiếu phần tử.");
}

if (errors.length) {
  console.error(`Kiểm tra thất bại (${errors.length} vấn đề):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(
    `Kiểm tra thành công: ${requiredFiles.length} file bắt buộc, link/fragment nội bộ, đồng bộ phiên bản ${luaVersionMatch?.[1]} & DEFAULT_THEME, ` +
      `thơ lưu trữ, Lanyard/Spotify, /Library (Lua + mô phỏng), 404 an toàn, CSP chặt, ALLOWED_HOST và Wrangler.`,
  );
}

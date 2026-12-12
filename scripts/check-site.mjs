import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const read = (file) => readFile(path.join(root, file), "utf8");
const exists = async (file) => { try { await access(path.join(root, file)); return true; } catch { return false; } };
const errors = [];
const fail = (message) => errors.push(message);
const required = [
  "public/index.html", "public/404.html", "public/_headers", "public/robots.txt", "public/sitemap.xml",
  "public/manus-routes.json", "public/assets/tea-cat.webp", "public/assets/tea-mark.svg",
  "public/assets/discord-mark.svg", "public/styles/discord-card.min.css",
  "public/assets/bau-troi-moi.mp3", "public/styles/main.css", "public/styles/404.css",
  "public/scripts/boot.js", "public/scripts/app.js", "public/vibexloom/index.html",
  "src/index.js", "wrangler.jsonc", "README.md", "MAINTAINING.md",
  "scripts/serve.py", "tests/test_serve.py",
  "apps/vibexloom/package.json", "apps/vibexloom/package-lock.json", "apps/vibexloom/src/App.tsx",
];
for (const file of required) if (!(await exists(file))) fail(`Thiếu tệp cần thiết: ${file}`);

const [html, notFound, css, boot, app, worker, headers, wranglerRaw, routeRaw, appHtml] = await Promise.all([
  read("public/index.html"), read("public/404.html"), read("public/styles/main.css"), read("public/scripts/boot.js"),
  read("public/scripts/app.js"), read("src/index.js"), read("public/_headers"), read("wrangler.jsonc"),
  read("public/manus-routes.json"), read("public/vibexloom/index.html"),
]);

async function checkHtml(file, doc) {
  const ids = new Set([...doc.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]));
  for (const match of doc.matchAll(/\b(?:href|src|poster|action)\s*=\s*(["'])(.*?)\1/gs)) {
    const value = match[2].trim();
    if (!value || /^(?:https?:|\/\/|data:|mailto:|tel:|javascript:)/i.test(value)) continue;
    if (value === "#") { fail(`${file}: liên kết rỗng href="#".`); continue; }
    if (value.startsWith("#")) {
      if (!ids.has(decodeURIComponent(value.slice(1)))) fail(`${file}: fragment không tồn tại — ${value}`);
      continue;
    }
    const url = new URL(value, "https://local.invalid/");
    const pathname = decodeURIComponent(url.pathname);
    const relative = pathname.startsWith("/vibexloom/")
      ? `public${pathname}`
      : pathname === "/" ? "public/index.html" : `public/${pathname.replace(/^\/+/, "")}`;
    if (relative.includes("..")) { fail(`${file}: URL vượt thư mục public — ${value}`); continue; }
    if (!(await exists(relative))) fail(`${file}: không tìm thấy tài nguyên — ${value}`);
  }
  if (/<script(?![^>]*\bsrc=)(?![^>]*\btype=["']application\/json["'])[^>]*>/i.test(doc)) fail(`${file}: không cho phép JavaScript nội tuyến.`);
  if (/\sstyle=["']/i.test(doc)) fail(`${file}: không cho phép thuộc tính style nội tuyến.`);
}
await checkHtml("public/index.html", html);
await checkHtml("public/404.html", notFound);
await checkHtml("public/vibexloom/index.html", appHtml);

for (const requiredText of ["id=\"about\"", "id=\"notes\"", "id=\"now\"", "id=\"connect\"", "id=\"spotify-widget\"", "id=\"music-toggle\"", "id=\"menu-toggle\""]) {
  if (!html.includes(requiredText)) fail(`Trang chủ thiếu khu vực/chức năng ${requiredText}.`);
}
if (!html.includes('href="/vibexloom/#/"')) fail("Trang chính thiếu liên kết VibeXloom với hash route.");
if (!html.includes("https://meo-mate.site/")) fail("Thiếu canonical domain chính.");
if (!html.includes("og:image") || !html.includes("twitter:card")) fail("Thiếu metadata chia sẻ mạng xã hội.");
if (!boot.includes("audio.play()") || !html.includes('preload="none"') || /autoplay/i.test(html)) fail("Nhạc nền phải chỉ phát khi người dùng bấm.");
if (!boot.includes("return stored === null ? 0.35 : safeVolume(Number(stored))")) fail("Âm lượng nhạc nền phải mặc định 35% khi chưa lưu thiết lập.");
if (!app.includes("api.lanyard.rest") || !app.includes("spotify-widget")) fail("Thiếu đồng bộ Discord/Spotify.");
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(notFound) || /\sstyle=["']/i.test(notFound)) fail("Trang 404 phải tuân thủ CSP không nội tuyến.");
if (!appHtml.includes("meo-mate.site/vibexloom/")) fail("Thiếu canonical URL cho app.");

const discordComponent = html.match(/<script id="discord:component-embed" type="application\/json">[\s\S]*?<\/script>/)?.[0] || "";
const discordProfile = html.match(/<a class="presence-discord-link"[\s\S]*?<\/a>/)?.[0] || "";
const stableHash = (value) => createHash("sha256").update(value.replace(/\s+/g, " ").trim()).digest("hex");
if (stableHash(discordComponent) !== "1ab92e843a6e09a869b1949de87ce2b195d54da2712c304a1084b792f4ce6e67") fail("Discord component embed bị thiếu hoặc đã thay đổi so với snapshot đã khóa.");
if (stableHash(discordProfile) !== "6dacd0dd942605c81a9832a0b9fa4ecb93028f86caddd43f5ba39a5bfc0b2ec1") fail("Discord profile card bị thiếu hoặc đã thay đổi so với snapshot đã khóa.");

const secretPatterns = [
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{25,}\b/, "GitHub token"],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}\b/, "GitHub fine-grained token"],
  [/https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/i, "Discord webhook"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/CLOUDFLARE_API_TOKEN\s*=\s*["']?[A-Za-z0-9_-]{20,}/, "Cloudflare API token"],
];
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if ([".git", "node_modules", ".wrangler", "__pycache__"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else if (!/\.(?:webp|png|jpg|jpeg|ico|mp3|zip)$/i.test(entry.name)) files.push(full);
  }
  return files;
}
for (const file of await walk(root)) {
  const content = await readFile(file, "utf8");
  for (const [pattern, label] of secretPatterns) if (pattern.test(content)) fail(`${path.relative(root, file)} có dấu hiệu ${label}.`);
}

const csp = (headers.match(/Content-Security-Policy:\s*(.+)/i) || [])[1] || "";
if (!csp) fail("Thiếu Content-Security-Policy.");
if (/script-src[^;]*\bunsafe-(?:inline|eval)\b/i.test(csp)) fail("CSP không được nới lỏng script-src với unsafe-inline hoặc unsafe-eval.");
for (const item of ["base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'", "script-src 'self'", "style-src-attr 'unsafe-inline'", "X-Content-Type-Options: nosniff", "X-Frame-Options: DENY"]) {
  if (!headers.includes(item)) fail(`Thiếu lớp bảo vệ/header ${item}.`);
}
for (const origin of ["https://fonts.googleapis.com", "https://fonts.gstatic.com", "https://cdn.discordapp.com", "https://i.scdn.co", "https://api.lanyard.rest"]) {
  if (!csp.includes(origin)) fail(`CSP thiếu origin cần thiết ${origin}.`);
}
let wrangler;
let routes;
try { wrangler = JSON.parse(wranglerRaw); } catch { fail("wrangler.jsonc không phải JSON hợp lệ."); }
try { routes = JSON.parse(routeRaw); } catch { fail("Route manifest không hợp lệ."); }
if (wrangler && (wrangler.main !== "./src/index.js" || wrangler.assets?.binding !== "ASSETS" || wrangler.assets?.not_found_handling !== "404-page" || !wrangler.vars?.ALLOWED_HOST)) fail("Cấu hình Worker/404 chưa hoàn chỉnh.");
if (wrangler?.assets?.run_worker_first?.includes("/*")) fail("Không nên chạy Worker trước toàn bộ asset trên gói Free.");
if (routes && (routes.routes?.length !== 2 || routes.routes[0]?.path !== "/" || routes.routes[1]?.path !== "/vibexloom/" || !routes.routes.every((route) => typeof route.title === "string"))) fail("Route manifest cần mô tả đúng trang chính và app VibeXloom theo schema title.");
if (!worker.includes("status: 404") || !worker.includes("ALLOWED_HOST") || !worker.includes('"GET", "HEAD"')) fail("Worker cần giới hạn host, chỉ nhận GET/HEAD và giữ HTTP 404.");

if (!(await exists("public/vibexloom/assets"))) fail("Chưa có bundle production của VibeXloom; chạy npm run build.");
else {
  const builtFiles = await walk(path.join(publicDir, "vibexloom"));
  if (!builtFiles.some((file) => /\.(?:js|mjs)$/.test(file))) fail("Bundle production JavaScript không tồn tại.");
  if (builtFiles.some((file) => /\.map$/i.test(file))) fail("Không được triển khai source map.");
  for (const file of builtFiles.filter((name) => /\.(?:js|mjs)$/.test(name))) {
    const content = await readFile(file, "utf8");
    if (/sourceMappingURL=/.test(content)) fail(`${path.relative(root, file)} có source map reference.`);
  }
}

const music = await readFile(path.join(publicDir, "assets/bau-troi-moi.mp3"));
if (!(music.subarray(0, 3).toString("latin1") === "ID3" || (music[0] === 0xff && (music[1] & 0xe0) === 0xe0))) fail("Tệp nhạc nền không có dấu hiệu MP3 hợp lệ.");

if (errors.length) {
  console.error(`Kiểm tra thất bại (${errors.length} vấn đề):`);
  for (const message of errors) console.error(`- ${message}`);
  process.exitCode = 1;
} else {
  console.log(`Kiểm tra thành công: ${required.length} tệp, liên kết và fragments, metadata, CSP, bảo vệ Worker, route VibeXloom, bundle không source map và MP3.`);
}

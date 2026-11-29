import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const read = (file) => readFile(path.join(root, file), "utf8");
const exists = async (file) => { try { await access(path.join(root, file)); return true; } catch { return false; } };
const errors = [];
const fail = (message) => errors.push(message);
const required = ["public/index.html", "public/404.html", "public/_headers", "public/robots.txt", "public/sitemap.xml", "public/manus-routes.json", "public/assets/tea-cat.webp", "public/assets/tea-mark.svg", "public/assets/bau-troi-moi.mp3", "public/styles/main.css", "public/styles/404.css", "public/scripts/boot.js", "public/scripts/app.js", "src/index.js", "wrangler.jsonc", "README.md"];
for (const file of required) if (!(await exists(file))) fail(`Thiếu tệp cần thiết: ${file}`);

const [html, notFound, css, boot, app, worker, headers, wranglerRaw, routeRaw] = await Promise.all([
  read("public/index.html"), read("public/404.html"), read("public/styles/main.css"), read("public/scripts/boot.js"),
  read("public/scripts/app.js"), read("src/index.js"), read("public/_headers"), read("wrangler.jsonc"), read("public/manus-routes.json"),
]);

for (const [file, doc] of [["public/index.html", html], ["public/404.html", notFound]]) {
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
    const relative = decodeURIComponent(url.pathname) === "/" ? "public/index.html" : `public/${decodeURIComponent(url.pathname).replace(/^\/+/, "")}`;
    if (relative.includes("..")) { fail(`${file}: URL vượt thư mục public — ${value}`); continue; }
    if (!(await exists(relative))) fail(`${file}: không tìm thấy tài nguyên — ${value}`);
  }
  if (/<style[\s>]/i.test(doc)) fail(`${file}: không cho phép CSS nội tuyến.`);
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(doc)) fail(`${file}: không cho phép JavaScript nội tuyến.`);
  if (/\sstyle=["']/i.test(doc)) fail(`${file}: không cho phép thuộc tính style nội tuyến.`);
}

for (const requiredText of ["id=\"about\"", "id=\"notes\"", "id=\"now\"", "id=\"connect\"", "id=\"spotify-widget\"", "id=\"music-toggle\"", "id=\"menu-toggle\""]) {
  if (!html.includes(requiredText)) fail(`Trang chủ thiếu khu vực/chức năng ${requiredText}.`);
}
if (!html.includes("https://meo-mate.site/")) fail("Thiếu canonical domain chính.");
if (!html.includes("og:image") || !html.includes("twitter:card")) fail("Thiếu metadata chia sẻ mạng xã hội.");
if (!boot.includes("audio.play()") || !html.includes('preload="none"') || /autoplay/i.test(html)) fail("Nhạc nền phải chỉ phát khi người dùng bấm.");
if (!app.includes("api.lanyard.rest") || !app.includes("spotify-widget")) fail("Thiếu đồng bộ Discord/Spotify.");
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(notFound) || /\sstyle=["']/i.test(notFound)) fail("Trang 404 phải tuân thủ CSP không nội tuyến.");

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
    if ([".git", "node_modules", ".wrangler"].includes(entry.name)) continue;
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
if (/unsafe-inline|unsafe-eval/.test(csp)) fail("CSP không được cho phép unsafe-inline hoặc unsafe-eval.");
for (const item of ["https://fonts.googleapis.com", "https://fonts.gstatic.com", "https://cdn.discordapp.com", "https://i.scdn.co", "https://api.lanyard.rest"]) {
  if (!csp.includes(item)) fail(`CSP thiếu origin cần thiết ${item}.`);
}
let wrangler;
let routes;
try { wrangler = JSON.parse(wranglerRaw); } catch { fail("wrangler.jsonc không phải JSON hợp lệ."); }
try { routes = JSON.parse(routeRaw); } catch { fail("Route manifest không hợp lệ."); }
if (wrangler && (wrangler.main !== "./src/index.js" || wrangler.assets?.binding !== "ASSETS" || wrangler.assets?.not_found_handling !== "none" || !wrangler.vars?.ALLOWED_HOST)) fail("Cấu hình Worker chưa hoàn chỉnh.");
if (routes && (routes.routes?.length !== 1 || routes.routes[0]?.path !== "/")) fail("Route manifest cần mô tả đúng route trang chủ.");
if (!worker.includes("status: 404") || !worker.includes("ALLOWED_HOST")) fail("Worker cần trả 404 thật và giới hạn host.");

const music = await readFile(path.join(publicDir, "assets/bau-troi-moi.mp3"));
if (!(music.subarray(0, 3).toString("latin1") === "ID3" || (music[0] === 0xff && (music[1] & 0xe0) === 0xe0))) fail("Tệp nhạc nền không có dấu hiệu MP3 hợp lệ.");

if (errors.length) {
  console.error(`Kiểm tra thất bại (${errors.length} vấn đề):`);
  for (const message of errors) console.error(`- ${message}`);
  process.exitCode = 1;
} else {
  console.log(`Kiểm tra thành công: ${required.length} tệp, liên kết và fragment, nội dung HTML ban đầu, metadata, CSP, Lanyard/Spotify, nhạc opt-in và cấu hình Worker.`);
}

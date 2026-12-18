#!/usr/bin/env node
/**
 * Kiểm tra nhanh thẻ <script id="discord:component-embed" type="application/json">,
 * metadata Open Graph fallback, ảnh nội bộ và file _headers cho Cloudflare Workers.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const INDEX_PATH = path.join(PUBLIC, "index.html");
const HEADERS_PATH = path.join(PUBLIC, "_headers");

const ALLOWED_TYPES = new Set([1, 2, 9, 10, 11, 12, 14, 17]);
const ALLOWED_BUTTON_KEYS = new Set(["id", "type", "url", "style", "label", "emoji", "disabled"]);
const MAX_BYTES = 3000;
const MAX_COMPONENTS = 40;
const MAX_GALLERY_ITEMS = 10;
const MAX_URL_LEN = 2048;

const errors = [];
const warnings = [];

function checkUrl(raw, label) {
  if (typeof raw !== "string" || !raw) {
    errors.push(`${label}: thiếu URL.`);
    return;
  }
  if (raw.length > MAX_URL_LEN) {
    errors.push(`${label}: URL dài hơn ${MAX_URL_LEN} ký tự.`);
  }
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      errors.push(`${label}: URL phải dùng http hoặc https (${raw}).`);
    } else if (u.protocol !== "https:") {
      warnings.push(`${label}: nên dùng https (${raw}).`);
    }
  } catch {
    errors.push(`${label}: URL không hợp lệ (${raw}).`);
  }
}

// 1. Đọc index.html & tách <head>
const html = fs.readFileSync(INDEX_PATH, "utf8");
const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
if (!headMatch) {
  errors.push("public/index.html không có thẻ <head>.");
} else {
  const head = headMatch[1];
  const embedMatches = [
    ...head.matchAll(
      /<script\s+id="discord:component-embed"\s+type="(application\/json|application\/vnd\.discord\.component-embed\+json)"\s*>([\s\S]*?)<\/script>/gi
    ),
  ];

  if (embedMatches.length === 0) {
    errors.push('Không tìm thấy <script id="discord:component-embed" type="application/json"> trong <head>.');
  } else {
    if (embedMatches.length > 1) {
      warnings.push(`Có ${embedMatches.length} thẻ discord:component-embed trong <head>; chỉ nên giữ 1 thẻ.`);
    }

    const rawJson = embedMatches[0][2].trim();
    const bytes = Buffer.byteLength(rawJson, "utf8");
    if (bytes > MAX_BYTES) {
      errors.push(`Payload vượt giới hạn Discord ${MAX_BYTES} bytes (hiện tại: ${bytes} bytes).`);
    }
    if (rawJson.toLowerCase().includes("</script")) {
      errors.push("Payload chứa chuỗi </script chưa được escape.");
    }

    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch (err) {
      errors.push(`JSON của discord:component-embed không hợp lệ: ${err.message}`);
    }

    if (parsed && typeof parsed === "object") {
      const rootKeys = Object.keys(parsed);
      if (rootKeys.length !== 1 || rootKeys[0] !== "component") {
        errors.push(`Object gốc chỉ được chứa duy nhất khóa "component" (hiện có: ${rootKeys.join(", ")}).`);
      } else if (!parsed.component || parsed.component.type !== 17) {
        errors.push("component gốc bắt buộc có type: 17 (Container).");
      } else {
        let componentCount = 0;
        let galleryItems = 0;

        const walk = (node, isRoot = false) => {
          if (!node || typeof node !== "object") {
            errors.push("Phát hiện component không phải object.");
            return;
          }
          if (!ALLOWED_TYPES.has(node.type)) {
            errors.push(`Component type ${node.type} không được Discord Component Embed hỗ trợ.`);
            return;
          }
          if (!isRoot && node.type === 17) {
            errors.push("Không được lồng Container (type 17) bên trong Container.");
          }
          componentCount += 1;

          if (node.type === 2) {
            if (node.style !== 5) errors.push(`Button phải dùng style: 5 (link), hiện tại: ${node.style}.`);
            if (!node.label && !node.emoji) errors.push("Button phải có ít nhất label hoặc emoji.");
            for (const key of Object.keys(node)) {
              if (!ALLOWED_BUTTON_KEYS.has(key)) {
                errors.push(`Button chứa khóa không hợp lệ "${key}" (sẽ làm hỏng toàn bộ payload).`);
              }
            }
            checkUrl(node.url, "Button.url");
          }

          if (node.type === 11) {
            checkUrl(node.media?.url, "Thumbnail.media.url");
          }

          if (node.type === 12 && Array.isArray(node.items)) {
            galleryItems += node.items.length;
            node.items.forEach((item, idx) => checkUrl(item?.media?.url, `MediaGallery.items[${idx}].media.url`));
          }

          if (Array.isArray(node.components)) node.components.forEach((c) => walk(c, false));
          if (node.accessory) walk(node.accessory, false);
        };

        walk(parsed.component, true);

        if (componentCount > MAX_COMPONENTS) {
          errors.push(`Vượt giới hạn ${MAX_COMPONENTS} components (hiện có: ${componentCount}).`);
        }
        if (galleryItems > MAX_GALLERY_ITEMS) {
          errors.push(`Vượt giới hạn ${MAX_GALLERY_ITEMS} Media Gallery items (hiện có: ${galleryItems}).`);
        }

        console.log(`✓ discord:component-embed: ${bytes}/${MAX_BYTES} bytes, ${componentCount}/${MAX_COMPONENTS} components`);
      }
    }
  }

  // 2. Open Graph fallback tags
  for (const prop of ["og:title", "og:description", "og:image", "og:url"]) {
    if (!new RegExp(`<meta\\s+property="${prop}"\\s+content="[^"]+"`, "i").test(head)) {
      errors.push(`Thiếu thẻ Open Graph fallback: ${prop}`);
    }
  }
  console.log("✓ Open Graph fallback tags đầy đủ (og:title, og:description, og:image, og:url)");
}

// 3. Kiểm tra ảnh tham chiếu trong embed tồn tại tại public/assets/tea-cat.webp
const teaCat = path.join(PUBLIC, "assets", "tea-cat.webp");
if (!fs.existsSync(teaCat)) {
  errors.push("Thiếu file public/assets/tea-cat.webp (được tham chiếu bởi thumbnail embed).");
} else {
  const sizeKb = (fs.statSync(teaCat).size / 1024).toFixed(1);
  console.log(`✓ public/assets/tea-cat.webp tồn tại (${sizeKb} KB)`);
}

// 3b. Kiểm tra nhạc nền MP3 & giới hạn 25 MiB/file của Cloudflare Workers Static Assets
const bgmPath = path.join(PUBLIC, "assets", "bau-troi-moi.mp3");
if (!fs.existsSync(bgmPath)) {
  warnings.push("Chưa thấy file nhạc nền public/assets/bau-troi-moi.mp3.");
} else {
  const sizeBytes = fs.statSync(bgmPath).size;
  const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(2);
  if (sizeBytes > 25 * 1024 * 1024) {
    errors.push(`public/assets/bau-troi-moi.mp3 vượt giới hạn 25 MiB của Cloudflare Workers (${sizeMb} MiB).`);
  } else {
    console.log(`✓ public/assets/bau-troi-moi.mp3 tồn tại (${sizeMb} MiB / 25 MiB)`);
  }
}

// 4. Kiểm tra giới hạn _headers của Cloudflare Workers Static Assets
if (fs.existsSync(HEADERS_PATH)) {
  const headersRaw = fs.readFileSync(HEADERS_PATH, "utf8");
  const lines = headersRaw.split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (line.length > 2000) {
      errors.push(`public/_headers dòng ${idx + 1} vượt quá 2.000 ký tự.`);
    }
  });
  if (lines.length > 100) {
    warnings.push(`public/_headers có ${lines.length} dòng (Cloudflare giới hạn 100 rule).`);
  }
  if (/content-disposition:\s*attachment/i.test(headersRaw)) {
    errors.push("public/_headers không được đặt Content-Disposition: attachment.");
  }
  if (!/media-src\s+[^;\n]*'self'/i.test(headersRaw)) {
    errors.push("public/_headers thiếu media-src 'self' trong CSP nên nhạc nền MP3 sẽ bị chặn.");
  }
  console.log(`✓ public/_headers hợp lệ (${headersRaw.length} ký tự, ${lines.length} dòng)`);
}

if (warnings.length) {
  console.warn("\nCảnh báo:");
  warnings.forEach((w) => console.warn(`  ! ${w}`));
}

if (errors.length) {
  console.error("\nPhát hiện lỗi:");
  errors.forEach((e) => console.error(`  ✗ ${e}`));
  process.exit(1);
}

console.log("\nTất cả kiểm tra đều đạt!");

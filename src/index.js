/**
 * Discord-Bio — Cloudflare Worker (Static Assets router)
 *
 * Worker làm ba việc:
 *   1. Chuẩn hoá host: chỉ phục vụ ĐÚNG MỘT domain chính (vars.ALLOWED_HOST).
 *      Mọi host khác — www, *.workers.dev, *.pages.dev, subdomain — trả 404 gọn.
 *   2. Đưa URL không tồn tại (và mọi lỗi khi đọc Assets) về public/404.html
 *      với HTTP 404 thật, header no-store + noindex.
 *   3. Điểm cuối /Library: trả thư viện Luau dạng text/plain cho client API
 *      (game:HttpGet, curl, HttpService) và trả trang mô phỏng giao diện cho
 *      trình duyệt / bot xem trước / công cụ ghi log.
 *
 * File tĩnh có thật do Cloudflare phục vụ trực tiếp qua env.ASSETS.
 */

import librarySource from "./library.lua";

const DEFAULT_ALLOWED_HOST = "meo-mate.site";
const NOT_FOUND_PAGE = "/404.html";
const LIBRARY_PREVIEW_PAGE = "/library.html";
const DEV_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);

const LUA_CONTENT_TYPE = "text/plain; charset=utf-8";

/** UA của bot xem trước / công cụ ghi log — coi như "trang web". */
const BOT_UA =
  /bot\b|bot\/|crawler|spider|preview|unfurl|embedly|facebookexternalhit|discordbot|telegram|slack|twitter|whatsapp|linkedin|pinterest|reddit|skype|vkshare|headless|phantomjs|python-requests|go-http-client|java\/|libwww|node-fetch|axios|okhttp/i;

function allowedHost(env) {
  const fromEnv = env && env.ALLOWED_HOST;
  return String(typeof fromEnv === "string" && fromEnv.trim() ? fromEnv.trim() : DEFAULT_ALLOWED_HOST)
    .toLowerCase();
}

function isDevPreview(env) {
  return Boolean(env && env.DEV_PREVIEW === "1");
}

function isAllowedHost(hostname, env) {
  const host = hostname.toLowerCase();
  if (host === allowedHost(env) || DEV_HOSTS.has(host)) return true;
  if (isDevPreview(env) && (host.endsWith(".e2b.app") || host.endsWith(".e2b.dev"))) return true;
  return false;
}

function adaptPreviewHeaders(response, env) {
  if (!isDevPreview(env)) return response;
  const headers = new Headers(response.headers);
  headers.delete("X-Frame-Options");
  headers.delete("Cross-Origin-Opener-Policy");
  headers.delete("Cross-Origin-Resource-Policy");
  const csp = headers.get("Content-Security-Policy");
  if (csp) {
    headers.set("Content-Security-Policy", csp.replace(/frame-ancestors\s+'none';\s*/i, ""));
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function plainNotFound(message) {
  return new Response(message, {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function textResponse(body, status, extraHeaders) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": LUA_CONTENT_TYPE,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

/**
 * Đoán xem request này có phải "một trang web" hay không.
 *
 * Client API thật (Roblox HttpGet, curl, HttpService, fetch trong script) gửi
 * Accept: *\/* hoặc không gửi gì, không Referer, không Sec-Fetch-*. Trình duyệt
 * thì luôn gửi Sec-Fetch-Mode: navigate khi mở link, Accept có text/html, và
 * thường kèm Referer. Bot xem trước (Discord, Telegram, Slack…) lộ UA.
 *
 * Trả về { preview: boolean, reason: string }.
 */
function classifyClient(request, url) {
  const headers = request.headers;
  const mode = (headers.get("Sec-Fetch-Mode") || "").toLowerCase();
  const dest = (headers.get("Sec-Fetch-Dest") || "").toLowerCase();
  const accept = (headers.get("Accept") || "").toLowerCase();
  const referer = headers.get("Referer") || "";
  const ua = headers.get("User-Agent") || "";

  if (url.searchParams.get("preview") === "1") return { preview: true, reason: "query:preview" };
  if (mode === "navigate" || mode === "nested-navigate") return { preview: true, reason: "sec-fetch-mode:navigate" };
  if (["document", "iframe", "frame", "embed", "object"].includes(dest)) {
    return { preview: true, reason: "sec-fetch-dest:" + dest };
  }
  if (accept.includes("text/html")) return { preview: true, reason: "accept:text/html" };
  if (referer) {
    try {
      if (new URL(referer).origin !== url.origin) return { preview: true, reason: "referer:external" };
    } catch {
      return { preview: true, reason: "referer:invalid" };
    }
    return { preview: true, reason: "referer:same-origin" };
  }
  if (BOT_UA.test(ua)) return { preview: true, reason: "user-agent:bot" };
  return { preview: false, reason: "api" };
}

/** /Library → thư viện Luau. Trình duyệt hoặc bot xem trước nhận trang mô phỏng. */
async function serveLibrary(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return textResponse("Method Not Allowed", 405, { Allow: "GET, HEAD" });
  }

  const forcedRaw =
    url.searchParams.get("raw") === "1" ||
    url.searchParams.get("format") === "lua" ||
    (request.headers.get("X-Library-Client") || "").toLowerCase() === "api";

  const { preview, reason } = forcedRaw
    ? { preview: false, reason: "query:raw" }
    : classifyClient(request, url);

  if (preview) {
    let page;
    const pageUrl = new URL(url.toString());
    pageUrl.pathname = LIBRARY_PREVIEW_PAGE;
    pageUrl.search = "";
    try {
      page = await env.ASSETS.fetch(new Request(pageUrl.toString(), { method: "GET" }));
    } catch {
      return plainNotFound("Preview unavailable");
    }
    if (!page.ok) return plainNotFound("Preview unavailable");

    console.log(
      JSON.stringify({
        event: "library.preview",
        reason,
        country: request.cf && request.cf.country,
        ua: (request.headers.get("User-Agent") || "").slice(0, 120),
      }),
    );

    const headers = new Headers(page.headers);
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set("Cache-Control", "no-store");
    headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("X-Library-Format", "preview");
    headers.delete("ETag");
    return new Response(request.method === "HEAD" ? null : page.body, { status: 200, headers });
  }

  console.log(JSON.stringify({ event: "library.lua", reason }));
  return textResponse(request.method === "HEAD" ? null : librarySource, 200, {
    "X-Library-Format": "lua",
    "Content-Disposition": 'inline; filename="Library.lua"',
  });
}

function isLibraryRoute(pathname) {
  return /^\/library\/?$/i.test(pathname);
}

/** Trả nội dung 404.html nhưng giữ đúng HTTP 404 cho URL hiện tại. */
async function renderNotFound(request, env) {
  const pageUrl = new URL(request.url);
  pageUrl.pathname = NOT_FOUND_PAGE;
  pageUrl.search = "";

  let page;
  try {
    page = await env.ASSETS.fetch(new Request(pageUrl.toString(), { method: "GET" }));
  } catch {
    return plainNotFound("Not Found");
  }
  if (!page.ok) return plainNotFound("Not Found");

  const headers = new Headers(page.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.delete("ETag");
  return new Response(request.method === "HEAD" ? null : page.body, {
    status: 404,
    statusText: "Not Found",
    headers,
  });
}

export default {
  async fetch(request, env) {
    const { hostname } = new URL(request.url);
    if (!isAllowedHost(hostname, env)) return plainNotFound("Not Found");

    const url = new URL(request.url);
    if (isLibraryRoute(url.pathname)) return adaptPreviewHeaders(await serveLibrary(request, env, url), env);

    let response;
    try {
      response = await env.ASSETS.fetch(request);
    } catch {
      return adaptPreviewHeaders(await renderNotFound(request, env), env);
    }
    if (response.status !== 404) return adaptPreviewHeaders(response, env);

    // /404.html truy cập trực tiếp: Cloudflare đã xử lý redirect/trailing slash.
    if (new URL(request.url).pathname === NOT_FOUND_PAGE) return adaptPreviewHeaders(response, env);
    return adaptPreviewHeaders(await renderNotFound(request, env), env);
  },
};

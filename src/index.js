const DEFAULT_ALLOWED_HOST = "meo-mate.site";
const NOT_FOUND_PATH = "/404.html";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);
const ALLOWED_METHODS = new Set(["GET", "HEAD"]);

function isAllowedHost(hostname, env) {
  const configured = typeof env?.ALLOWED_HOST === "string" && env.ALLOWED_HOST.trim()
    ? env.ALLOWED_HOST.trim().toLowerCase()
    : DEFAULT_ALLOWED_HOST;
  const host = hostname.toLowerCase();
  if (host === configured || LOCAL_HOSTS.has(host)) return true;
  return env?.DEV_PREVIEW === "1" && (host.endsWith(".e2b.app") || host.endsWith(".e2b.dev"));
}

function secureHeaders(headers = {}) {
  const output = new Headers(headers);
  output.set("Content-Security-Policy", "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; style-src-attr 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://cdn.discordapp.com https://i.scdn.co; connect-src 'self' https://api.lanyard.rest; media-src 'self'; manifest-src 'self'; worker-src 'self'; upgrade-insecure-requests");
  output.set("Cross-Origin-Opener-Policy", "same-origin");
  output.set("Cross-Origin-Resource-Policy", "same-origin");
  output.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()");
  output.set("Strict-Transport-Security", "max-age=31536000");
  output.set("X-Content-Type-Options", "nosniff");
  output.set("X-Frame-Options", "DENY");
  output.set("Referrer-Policy", "strict-origin-when-cross-origin");
  output.set("Cache-Control", "no-store");
  return output;
}

function notFoundText() {
  return new Response("Not Found", {
    status: 404,
    headers: secureHeaders({ "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" }),
  });
}

async function renderNotFound(request, env) {
  const pageUrl = new URL(request.url);
  pageUrl.pathname = NOT_FOUND_PATH;
  pageUrl.search = "";
  let page;
  try {
    page = await env.ASSETS.fetch(new Request(pageUrl.toString(), { method: "GET" }));
  } catch {
    return notFoundText();
  }
  if (!page.ok) return notFoundText();
  const headers = secureHeaders(page.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.delete("ETag");
  return new Response(request.method === "HEAD" ? null : page.body, { status: 404, statusText: "Not Found", headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!isAllowedHost(url.hostname, env)) return notFoundText();
    if (!ALLOWED_METHODS.has(request.method)) {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: secureHeaders({ "Content-Type": "text/plain; charset=utf-8", Allow: "GET, HEAD" }),
      });
    }
    if (url.pathname === NOT_FOUND_PATH) return renderNotFound(request, env);
    if (url.pathname === "/vibexloom") {
      return new Response(null, {
        status: 308,
        headers: secureHeaders({ Location: `/vibexloom/${url.search}#/` }),
      });
    }
    let response;
    try {
      response = await env.ASSETS.fetch(request);
    } catch {
      return renderNotFound(request, env);
    }
    if (response.status === 404) return renderNotFound(request, env);
    return response;
  },
};

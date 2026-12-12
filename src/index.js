const DEFAULT_ALLOWED_HOST = "meo-mate.site";
const NOT_FOUND_PATH = "/404.html";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);
const ALLOWED_METHODS = new Set(["GET", "HEAD"]);

// Strict baseline — same posture as the site today (personal site + React app).
const STRICT_CSP =
  "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; " +
  "script-src 'self'; frame-src 'self'; style-src 'self' https://fonts.googleapis.com; style-src-attr 'unsafe-inline'; " +
  "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://cdn.discordapp.com https://i.scdn.co; " +
  "connect-src 'self' https://api.lanyard.rest; media-src 'self'; manifest-src 'self'; worker-src 'self'; " +
  "upgrade-insecure-requests";

// Pyodide loader page CSP. Loader is the only page that may load a CDN runtime
// (Pyodide) and run eval / wasm. It is framed by the React VibeXloom app only,
// so frame-ancestors is 'self' — not 'none'. Deliberate, documented trade-off;
// everything else keeps the strict CSP above.
const PYODIDE_CSP =
  "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'; form-action 'none'; " +
  "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; " +
  "style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; " +
  "connect-src 'self' https://cdn.jsdelivr.net; worker-src 'self' blob:; media-src 'self'; " +
  "manifest-src 'self'; upgrade-insecure-requests";

function isAllowedHost(hostname, env) {
  const configured = typeof env?.ALLOWED_HOST === "string" && env.ALLOWED_HOST.trim()
    ? env.ALLOWED_HOST.trim().toLowerCase()
    : DEFAULT_ALLOWED_HOST;
  const host = hostname.toLowerCase();
  if (host === configured || LOCAL_HOSTS.has(host)) return true;
  return env?.DEV_PREVIEW === "1" && (host.endsWith(".e2b.app") || host.endsWith(".e2b.dev"));
}

function secureHeaders(headers = {}, csp = STRICT_CSP) {
  const output = new Headers(headers);
  output.set("Content-Security-Policy", csp);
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

function isLoaderPath(pathname) {
  return (
    pathname === "/vibexloom-loader" ||
    pathname === "/vibexloom-loader/" ||
    pathname.startsWith("/vibexloom-loader/")
  );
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
    if (url.pathname === "/vibexloom-loader") {
      return new Response(null, {
        status: 308,
        headers: secureHeaders({ Location: `/vibexloom-loader/${url.search}#/` }, PYODIDE_CSP),
      });
    }
    let response;
    try {
      response = await env.ASSETS.fetch(request);
    } catch {
      return renderNotFound(request, env);
    }
    if (response.status === 404) return renderNotFound(request, env);

    // Loader page: replace the strict CSP with the Pyodide-permitting one.
    // Hashed payload artifacts may be cached forever; shell + manifest revalidate.
    if (isLoaderPath(url.pathname)) {
      const headers = new Headers(response.headers);
      headers.set("Content-Security-Policy", PYODIDE_CSP);
      // The loader is framed by the React app — do not send X-Frame-Options.
      headers.delete("X-Frame-Options");
      // Same-origin embed does not need cross-origin opener/resource policy; keep
      // COOP same-origin (framed page must not leak handles) but allow framing.
      if (/^\/vibexloom-loader\/payload\..+\.py$/.test(url.pathname)) {
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
      } else {
        headers.set("Cache-Control", "public, max-age=0, must-revalidate");
      }
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      headers.set("Strict-Transport-Security", "max-age=31536000");
      headers.set(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"
      );
      return new Response(response.body, { status: response.status, headers });
    }

    return response;
  },
};

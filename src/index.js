const DEFAULT_ALLOWED_HOST = "meo-mate.site";
const NOT_FOUND_PATH = "/404.html";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);

function isAllowedHost(hostname, env) {
  const configured = typeof env?.ALLOWED_HOST === "string" && env.ALLOWED_HOST.trim()
    ? env.ALLOWED_HOST.trim().toLowerCase()
    : DEFAULT_ALLOWED_HOST;
  const host = hostname.toLowerCase();
  if (host === configured || LOCAL_HOSTS.has(host)) return true;
  return env?.DEV_PREVIEW === "1" && (host.endsWith(".e2b.app") || host.endsWith(".e2b.dev"));
}

function notFoundText() {
  return new Response("Not Found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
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
  const headers = new Headers(page.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.delete("ETag");
  return new Response(request.method === "HEAD" ? null : page.body, { status: 404, statusText: "Not Found", headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!isAllowedHost(url.hostname, env)) return notFoundText();
    if (url.pathname === NOT_FOUND_PATH) return renderNotFound(request, env);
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

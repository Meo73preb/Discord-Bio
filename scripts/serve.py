#!/usr/bin/env python3
"""Local Python preview server for the meo-mate.site static assets.

Build the app first with ``npm run build``. This server is for local preview,
not a production replacement for the Cloudflare Worker deployment.
"""

from __future__ import annotations

import argparse
import mimetypes
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

STRICT_CSP = (
    "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; "
    "script-src 'self'; frame-src 'self'; style-src 'self' https://fonts.googleapis.com; "
    "style-src-attr 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; "
    "img-src 'self' data: https://cdn.discordapp.com https://i.scdn.co; "
    "connect-src 'self' https://api.lanyard.rest; media-src 'self'; manifest-src 'self'; "
    "worker-src 'self'; upgrade-insecure-requests"
)
PYODIDE_CSP = (
    "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'; form-action 'none'; "
    "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; "
    "connect-src 'self' https://cdn.jsdelivr.net; worker-src 'self' blob:; media-src 'self'; "
    "manifest-src 'self'; upgrade-insecure-requests"
)
PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"
BYTE_RANGE = re.compile(r"^bytes=(\d*)-(\d*)$")


def _is_loader_path(path: str) -> bool:
    return path == "/vibexloom-loader" or path.startswith("/vibexloom-loader/")


def make_handler(public_dir: str | Path):
    """Create a request handler rooted at public_dir (also useful for tests)."""
    root = Path(public_dir).resolve(strict=True)
    if not root.is_dir():
        raise NotADirectoryError(root)

    class SiteHandler(BaseHTTPRequestHandler):
        server_version = "MeoMatePreview"
        sys_version = ""

        def do_GET(self):  # noqa: N802 - BaseHTTPRequestHandler API
            self._serve(send_body=True)

        def do_HEAD(self):  # noqa: N802 - BaseHTTPRequestHandler API
            self._serve(send_body=False)

        def do_POST(self):  # noqa: N802 - BaseHTTPRequestHandler API
            self._method_not_allowed()

        def do_PUT(self):  # noqa: N802 - BaseHTTPRequestHandler API
            self._method_not_allowed()

        def do_DELETE(self):  # noqa: N802 - BaseHTTPRequestHandler API
            self._method_not_allowed()

        def do_OPTIONS(self):  # noqa: N802 - BaseHTTPRequestHandler API
            self._method_not_allowed()

        def _security_headers(self, path: str) -> None:
            loader = _is_loader_path(path)
            self.send_header("Content-Security-Policy", PYODIDE_CSP if loader else STRICT_CSP)
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("Permissions-Policy", PERMISSIONS_POLICY)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
            self.send_header("Cache-Control", "no-store")
            if loader:
                self.send_header("X-Frame-Options", "SAMEORIGIN")
            else:
                self.send_header("X-Frame-Options", "DENY")

        def _method_not_allowed(self) -> None:
            body = b"Method Not Allowed\n"
            self.send_response(405)
            self._security_headers(urlsplit(self.path).path)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Allow", "GET, HEAD")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _not_found(self, path: str, send_body: bool) -> None:
            page = root / "404.html"
            try:
                content = page.read_bytes()
            except OSError:
                content = b"Not Found\n"
            self.send_response(404)
            self._security_headers(path)
            self.send_header("X-Robots-Tag", "noindex, nofollow")
            self.send_header("Content-Type", "text/html; charset=utf-8" if page.is_file() else "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            if send_body:
                self.wfile.write(content)

        def _redirect(self, location: str, path: str) -> None:
            self.send_response(308)
            self._security_headers(path)
            self.send_header("Location", location)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def _serve(self, send_body: bool) -> None:
            parsed = urlsplit(self.path)
            try:
                path = unquote(parsed.path, errors="strict")
            except (UnicodeDecodeError, ValueError):
                self._not_found("/", send_body)
                return

            if "\x00" in path or "\\" in path:
                self._not_found(path, send_body)
                return
            if path == "/vibexloom":
                suffix = ("?" + parsed.query if parsed.query else "") + "#/"
                self._redirect("/vibexloom/" + suffix, path)
                return
            if path == "/vibexloom-loader":
                suffix = ("?" + parsed.query if parsed.query else "") + "#/"
                self._redirect("/vibexloom-loader/" + suffix, path)
                return

            relative = path.lstrip("/")
            candidate = (root / relative).resolve()
            if candidate != root and root not in candidate.parents:
                self._not_found(path, send_body)
                return
            if path == "/":
                candidate = root / "index.html"
            elif candidate.is_dir():
                if not path.endswith("/"):
                    suffix = "?" + parsed.query if parsed.query else ""
                    self._redirect(path + "/" + suffix, path)
                    return
                candidate = candidate / "index.html"

            if not candidate.is_file():
                self._not_found(path, send_body)
                return

            try:
                size = candidate.stat().st_size
            except OSError:
                self._not_found(path, send_body)
                return

            status = 404 if path == "/404.html" else 200
            start, end = 0, max(0, size - 1)
            range_header = self.headers.get("Range")
            if range_header:
                match = BYTE_RANGE.fullmatch(range_header.strip())
                if match and size > 0:
                    first, last = match.groups()
                    if not first and not last:
                        match = None
                    elif not first:
                        suffix_length = int(last)
                        start = max(0, size - suffix_length)
                    else:
                        start = int(first)
                        end = min(int(last), size - 1) if last else size - 1
                    if match and start < size and start <= end:
                        status = 206
                    else:
                        self.send_response(416)
                        self._security_headers(path)
                        self.send_header("Content-Range", f"bytes */{size}")
                        self.send_header("Content-Length", "0")
                        self.end_headers()
                        return
                else:
                    self.send_response(416)
                    self._security_headers(path)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return

            content_type = mimetypes.guess_type(candidate.name)[0] or "application/octet-stream"
            if candidate.suffix.lower() in {".js", ".mjs"}:
                content_type = "text/javascript"
            elif candidate.suffix.lower() == ".py":
                content_type = "text/plain"
            elif candidate.suffix.lower() == ".wasm":
                content_type = "application/wasm"
            content_length = max(0, end - start + 1) if size else 0

            self.send_response(status)
            self._security_headers(path)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(content_length))
            self.send_header("Accept-Ranges", "bytes")
            if status == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            if status == 404:
                self.send_header("X-Robots-Tag", "noindex, nofollow")
            self.end_headers()

            if send_body and content_length:
                try:
                    with candidate.open("rb") as file_obj:
                        file_obj.seek(start)
                        remaining = content_length
                        while remaining:
                            chunk = file_obj.read(min(64 * 1024, remaining))
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                            remaining -= len(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    return

        def log_message(self, format: str, *args) -> None:
            # Keep the standard concise request log without disclosing query values.
            request_target = urlsplit(self.path).path
            message = format % args if args else format
            if self.log_requests:
                print(f"{self.client_address[0]} - {message.replace(self.path, request_target)}")

        log_requests = True

    return SiteHandler


def main() -> None:
    parser = argparse.ArgumentParser(description="Chạy preview website meo-mate.site bằng Python.")
    parser.add_argument("--host", default="127.0.0.1", help="Mặc định chỉ lắng nghe trên máy này.")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--directory", type=Path, default=Path(__file__).resolve().parents[1] / "public")
    parser.add_argument("--quiet", action="store_true", help="Tắt access log.")
    args = parser.parse_args()
    handler = make_handler(args.directory)
    handler.log_requests = not args.quiet
    server = ThreadingHTTPServer((args.host, args.port), handler)
    server.daemon_threads = True
    print(f"Preview: http://{args.host}:{args.port}/  (Ctrl+C để dừng)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nĐã dừng preview.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

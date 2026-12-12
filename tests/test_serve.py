from __future__ import annotations

import importlib.util
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from http.server import ThreadingHTTPServer


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "serve.py"
SPEC = importlib.util.spec_from_file_location("meomate_python_serve", SCRIPT)
serve = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(serve)


class PythonPreviewServerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / "index.html").write_text("home", encoding="utf-8")
        (self.root / "404.html").write_text("not found page", encoding="utf-8")
        (self.root / "vibexloom").mkdir()
        (self.root / "vibexloom" / "index.html").write_text("app", encoding="utf-8")
        (self.root / "vibexloom-loader").mkdir()
        (self.root / "vibexloom-loader" / "index.html").write_text("loader", encoding="utf-8")
        (self.root / "assets").mkdir()
        (self.root / "assets" / "music.mp3").write_bytes(b"0123456789")
        handler = serve.make_handler(self.root)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_address[1]

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.temp.cleanup()

    def request(self, method="GET", path="/", headers=None):
        connection = HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request(method, path, headers=headers or {})
        response = connection.getresponse()
        result = response.status, dict(response.getheaders()), response.read()
        connection.close()
        return result

    def test_home_and_app_are_served(self):
        status, headers, body = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertEqual(body, b"home")
        self.assertIn("script-src 'self'", headers["Content-Security-Policy"])
        status, _, body = self.request("GET", "/vibexloom/#/")
        self.assertEqual((status, body), (200, b"app"))

    def test_loader_has_its_narrower_csp_and_same_origin_frame_policy(self):
        status, headers, body = self.request("GET", "/vibexloom-loader/")
        self.assertEqual((status, body), (200, b"loader"))
        self.assertIn("unsafe-eval", headers["Content-Security-Policy"])
        self.assertEqual(headers["X-Frame-Options"], "SAMEORIGIN")

    def test_app_short_route_redirects(self):
        status, headers, body = self.request("GET", "/vibexloom?from=test")
        self.assertEqual(status, 308)
        self.assertEqual(headers["Location"], "/vibexloom/?from=test#/")
        self.assertEqual(body, b"")

    def test_missing_path_uses_real_404_page_and_noindex(self):
        status, headers, body = self.request("GET", "/does-not-exist")
        self.assertEqual(status, 404)
        self.assertEqual(body, b"not found page")
        self.assertEqual(headers["X-Robots-Tag"], "noindex, nofollow")

    def test_rejects_non_read_methods(self):
        status, headers, _ = self.request("POST", "/")
        self.assertEqual(status, 405)
        self.assertEqual(headers["Allow"], "GET, HEAD")

    def test_encoded_path_traversal_is_not_served(self):
        outside = self.root.parent / f"{self.root.name}-outside-secret.txt"
        outside.write_text("secret", encoding="utf-8")
        try:
            status, _, body = self.request("GET", "/%2e%2e/" + outside.name)
            self.assertEqual(status, 404)
            self.assertNotIn(b"secret", body)
        finally:
            outside.unlink(missing_ok=True)

    def test_head_and_range_requests_support_audio_clients(self):
        status, headers, body = self.request("GET", "/assets/music.mp3", {"Range": "bytes=2-5"})
        self.assertEqual((status, body), (206, b"2345"))
        self.assertEqual(headers["Content-Range"], "bytes 2-5/10")
        self.assertEqual(headers["Content-Length"], "4")
        status, headers, body = self.request("HEAD", "/assets/music.mp3", {"Range": "bytes=2-5"})
        self.assertEqual((status, body), (206, b""))
        self.assertEqual(headers["Content-Length"], "4")


if __name__ == "__main__":
    unittest.main()

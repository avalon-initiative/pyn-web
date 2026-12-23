#!/usr/bin/env python3
"""Stub pyn-server for the image smoke test. /readyz answers 503 while /tmp/unready exists, else 200; /healthz answers 200;
everything else answers 404. Every reply names the stub in X-Stub and echoes the forwarded proto, host and request id in its body.
With STUB_CERT and STUB_KEY it speaks TLS on 8443 and echoes the SNI name; STUB_TLS12=1 limits it to TLS 1.2."""
import json
import os
import ssl
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        path = self.path.split("?")[0]
        status = 200 if path == "/healthz" else 404
        if path == "/readyz":
            status = 503 if os.path.exists("/tmp/unready") else 200
        body = json.dumps({
            "path": path,
            "stub": True,
            "proto": self.headers.get("X-Forwarded-Proto"),
            "host": self.headers.get("X-Forwarded-Host"),
            "request_id": self.headers.get("X-Request-Id"),
            "sni": getattr(self.connection, "sni", None),
        }).encode()
        self.send_response(status)
        self.send_header("X-Stub", "1")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    cert = os.environ.get("STUB_CERT")
    server = ThreadingHTTPServer(("0.0.0.0", 8443 if cert else 8080), Handler)
    if cert:
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(cert, os.environ["STUB_KEY"])
        if os.environ.get("STUB_TLS12") == "1":
            tls.maximum_version = ssl.TLSVersion.TLSv1_2
        tls.sni_callback = lambda conn, name, _: setattr(conn, "sni", name)
        server.socket = tls.wrap_socket(server.socket, server_side=True)
    server.serve_forever()

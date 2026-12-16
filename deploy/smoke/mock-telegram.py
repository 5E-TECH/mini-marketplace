#!/usr/bin/env python3
"""Lokal sinov: Telegram Bot API oʻrniga (ALERT_TELEGRAM_API_URL=http://127.0.0.1:18081).

    python3 deploy/smoke/mock-telegram.py 18081 /tmp/.../telegram.log

Har bir sendMessage soʻrovi faylga bitta JSON qator boʻlib yoziladi (tokensiz): {"chat_id": …, "text": …}.
"""

import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18081
LOG = sys.argv[2] if len(sys.argv) > 2 else "telegram.log"


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        fields = parse_qs(self.rfile.read(length).decode("utf-8"))
        record = {
            "method": self.path.rsplit("/", 1)[-1],
            "chat_id": fields.get("chat_id", [""])[0],
            "text": fields.get("text", [""])[0],
        }
        with open(LOG, "a", encoding="utf-8") as log:
            log.write(json.dumps(record, ensure_ascii=False) + "\n")
        body = b'{"ok":true,"result":{}}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

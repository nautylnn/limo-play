"""Read network counters once per Docker cgroup on Docker Desktop."""
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import re


def counters():
    seen = set()
    for proc in Path('/hostproc').glob('[0-9]*'):
        try:
            match = re.search(r'(?:/docker/|docker-)([a-f0-9]{64})', (proc/'cgroup').read_text())
            if not match or match[1] in seen:
                continue
            rows = (proc/'net/dev').read_text().splitlines()[2:]
            data = [r.split(':')[1].split() for r in rows if r.strip().startswith('eth')]
            if not data:
                continue
            seen.add(match[1])
            for key, index in [('rx', 0), ('tx', 8)]:
                value = sum(int(fields[index]) for fields in data)
                yield f'lp_{key}_bytes_total{{cid="{match[1][:12]}"}} {value}\n'
        except (OSError, IndexError, ValueError):
            continue


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = ''.join(counters()).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain; version=0.0.4')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


HTTPServer(('0.0.0.0', 9109), Handler).serve_forever()

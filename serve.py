"""Tiny dev server for eqra2: serves this folder with caching disabled.
Run:  python3 serve.py   then open http://localhost:5173
"""
import http.server, functools, os, sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5173

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript',
                      '.webmanifest': 'application/manifest+json'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        super().end_headers()

    def send_head(self):
        # never serve hidden files or folders (.git, .claude, .env ...)
        parts = self.path.split('?', 1)[0].split('#', 1)[0].split('/')
        if any(p.startswith('.') and p not in ('.', '..') for p in parts) or '..' in parts:
            self.send_error(404)
            return None
        return super().send_head()

os.chdir(os.path.dirname(os.path.abspath(__file__)))
with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler) as httpd:
    print(f'eqra2 running at http://localhost:{PORT}')
    httpd.serve_forever()

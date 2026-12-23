"""PhotoStudio - browser-based raster image editor in a desktop window.

Developed by CA Randal Rodrigues

Run:  python PhotoStudio.py      (Python 3.8+, no extra packages)

The editor interface is embedded below. It is served only to this computer
(127.0.0.1) and opened in a Microsoft Edge or Google Chrome app window, so
images never leave the machine. Editable UI source is in the source zip.
"""
import base64
import gzip
import http.server
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser

APP_NAME = "PhotoStudio"
CREDIT = "Developed by CA Randal Rodrigues"

PAGE_B85 = """
__PAGE__
"""


def load_page():
    return gzip.decompress(base64.b85decode("".join(PAGE_B85.split())))


def start_server(page):
    """Serve the single page on a random local port behind a random path."""
    path = "/" + secrets.token_urlsafe(16) + "/"

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path != path:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(page)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(page)

        def log_message(self, *args):  # no console in the .exe
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, "http://127.0.0.1:%d%s" % (server.server_address[1], path)


def find_browser():
    """Return the path of Edge, Chrome or Chromium, or None."""
    candidates = []
    if sys.platform == "win32":
        for var in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"):
            root = os.environ.get(var)
            if root:
                candidates.append(os.path.join(root, "Microsoft", "Edge", "Application", "msedge.exe"))
                candidates.append(os.path.join(root, "Google", "Chrome", "Application", "chrome.exe"))
    elif sys.platform == "darwin":
        candidates += [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        ]
    for path in candidates:
        if os.path.isfile(path):
            return path
    for name in ("msedge", "microsoft-edge", "google-chrome", "chromium", "chromium-browser", "chrome"):
        found = shutil.which(name)
        if found:
            return found
    return None


def wait_for_user(url):
    """Keep the server alive when we cannot tell when the window closes."""
    message = "%s is open in your browser.\n%s\n\nPress OK to quit (save your work first)." % (APP_NAME, CREDIT)
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, message, APP_NAME, 0x40)
    else:
        print(message + "\n" + url)
        try:
            input("Press Enter to quit...")
        except (EOFError, KeyboardInterrupt):
            pass


def claim_profile(base):
    """Each open window needs its own browser profile, or the browser merges them."""
    for n in range(1, 20):
        folder = os.path.join(base, APP_NAME, "profile%d" % n)
        os.makedirs(folder, exist_ok=True)
        handle = open(os.path.join(folder, "app.lock"), "a+")
        try:
            if sys.platform == "win32":
                import msvcrt
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return folder, handle
        except OSError:
            handle.close()
    return tempfile.mkdtemp(), None


def main():
    server, url = start_server(load_page())
    print("%s - %s" % (APP_NAME, CREDIT))
    try:
        browser = find_browser()
        if browser:
            # A separate profile keeps this window's process tied to the app.
            base = os.environ.get("LOCALAPPDATA") or tempfile.gettempdir()
            profile, lock = claim_profile(base)  # lock is held until exit
            started = time.monotonic()
            subprocess.run([
                browser, "--app=" + url, "--user-data-dir=" + profile,
                "--no-first-run", "--no-default-browser-check",
                "--disable-sync", "--disable-background-mode", "--window-size=1400,900",
            ])
            # An instant exit means an already-running copy took the window over.
            if time.monotonic() - started < 5:
                wait_for_user(url)
        else:
            webbrowser.open(url)
            wait_for_user(url)
    finally:
        server.shutdown()


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        import urllib.request
        server, url = start_server(load_page())
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        body = opener.open(url, timeout=10).read()
        ok = CREDIT.encode() in body
        server.shutdown()
        sys.exit(0 if ok else 1)
    main()

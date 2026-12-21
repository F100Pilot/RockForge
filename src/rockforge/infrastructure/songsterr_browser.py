"""A Songsterr window the user passes its "are you a person" check in.

Songsterr can answer its API with 429 ``challenge_required`` (2026-12-14): a
check a browser passes by running Songsterr's page, which no program asking the
API directly can pass — and a 403 "Access declined" refusing programs
(2026-12-21) is treated the same. So, when that happens, RockForge opens Songsterr in a
window of its own (pywebview, the ``[desktop]`` extra — the same webview the
``.exe``'s main window uses), the user passes the check there, and every later
request of that import is made BY THAT PAGE (``fetch`` in the page, with its
cookies), until the import ends and the window closes.

The window lives in a child process — the ``.exe`` started again with
``--songsterr-browser``, or ``python -m`` this module — because pywebview
must own its process's main thread, which in the ``.exe`` is the main window's
and under ``start.bat`` is uvicorn's. The two talk over a local socket
(``multiprocessing.connection``, an authentication key in the child's
environment), JSON both ways — never stdin/stdout, which a windowed ``.exe``
does not have.

Only URLs RockForge built (Songsterr's API, its part distributions) are ever
fetched; the page itself is the user's link on songsterr.com or its home page.
Never seen against the real Songsterr from here (blocked).
"""

from __future__ import annotations

import contextlib
import json
import os
import secrets
import subprocess
import sys
import threading
import time
from importlib.util import find_spec
from multiprocessing.connection import Client, Connection, Listener
from pathlib import Path
from typing import Any

#: The child is started with this flag (the ``.exe``) or as ``-m`` this module.
FLAG = "--songsterr-browser"
TOKEN_ENV = "ROCKFORGE_SONGSTERR_BROWSER_KEY"
#: How long the user has to pass the check.
CHALLENGE_WAIT_S = 300.0
#: How long one fetch in the page may take (a navigation can swallow it).
FETCH_TIMEOUT_S = 25.0
CONNECT_TIMEOUT_S = 60.0

_one_window = threading.Lock()


def available() -> bool:
    """Whether a window can be opened here: pywebview installed and a screen."""
    try:
        if find_spec("webview") is None:
            return False
    except (ImportError, ValueError):
        return False
    if sys.platform in ("win32", "darwin"):
        return True
    return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))


def helper_command(port: int) -> list[str]:
    if getattr(sys, "frozen", False):
        return [sys.executable, FLAG, str(port)]
    return [sys.executable, "-m", "rockforge.infrastructure.songsterr_browser", str(port)]


class BrowserClosed(Exception):
    """The window was closed, or never opened."""


class BrowserSession:
    """The parent's end: one window, one fetch at a time."""

    def __init__(self, conn: Connection, proc: subprocess.Popen[bytes]) -> None:
        self._conn = conn
        self._proc = proc

    @classmethod
    def open(cls, page: str, title: str, storage: Path) -> BrowserSession:
        if not _one_window.acquire(timeout=1):
            raise BrowserClosed("busy")
        try:
            key = secrets.token_bytes(32)
            listener = Listener(("127.0.0.1", 0), authkey=key)
            port = int(listener.address[1])
            env = {**os.environ, TOKEN_ENV: key.hex()}
            proc = subprocess.Popen(
                helper_command(port), env=env, stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            box: dict[str, Any] = {}

            def accept() -> None:
                try:
                    box["conn"] = listener.accept()
                except Exception as exc:  # the child died, or a stranger knocked
                    box["error"] = exc

            t = threading.Thread(target=accept, daemon=True)
            t.start()
            t.join(CONNECT_TIMEOUT_S)
            listener.close()
            conn = box.get("conn")
            if conn is None:
                proc.kill()
                raise BrowserClosed(str(box.get("error") or "the window did not start"))
            conn.send_bytes(json.dumps(
                {"page": page, "title": title, "storage": str(storage)}).encode())
            return cls(conn, proc)
        except BaseException:
            _one_window.release()
            raise

    def fetch(self, url: str, headers: dict[str, str] | None = None) -> dict[str, Any]:
        """``{"status", "text"}`` from the page, or ``{"error"}``; raises
        BrowserClosed once the window is gone."""
        try:
            self._conn.send_bytes(json.dumps({"url": url, "headers": headers or {}}).encode())
            if not self._conn.poll(FETCH_TIMEOUT_S + 10):
                return {"error": "timeout"}
            answer = json.loads(self._conn.recv_bytes())
        except (EOFError, OSError) as exc:
            raise BrowserClosed(str(exc)) from exc
        return answer if isinstance(answer, dict) else {"error": "unreadable"}

    def close(self) -> None:
        with contextlib.suppress(OSError, ValueError):
            self._conn.send_bytes(b'{"close": true}')
        self._conn.close()
        try:
            self._proc.wait(10)
        except subprocess.TimeoutExpired:
            self._proc.kill()
        _one_window.release()


# --- the child: the window itself -------------------------------------------

_FETCH_JS = (
    "fetch({url}, {{headers: {headers}}}).then(function (r) {{ return r.text().then(function (t) {{"
    " return {{status: r.status, text: t}}; }}); }})"
    ".catch(function (e) {{ return {{error: String(e)}}; }})"
)


def _fetch_in_page(window: Any, url: str,
                   headers: dict[str, str] | None = None) -> dict[str, Any]:
    done = threading.Event()
    box: dict[str, Any] = {}

    def callback(value: Any) -> None:
        box["value"] = value
        done.set()

    try:
        window.evaluate_js(_FETCH_JS.format(
            url=json.dumps(url), headers=json.dumps(headers or {})), callback)
    except Exception as exc:  # mid-navigation, or the window is going
        return {"error": str(exc)}
    if not done.wait(FETCH_TIMEOUT_S):
        return {"error": "timeout"}
    value = box.get("value")
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return {"error": value}
    if isinstance(value, dict) and isinstance(value.get("status"), int):
        return {"status": value["status"], "text": str(value.get("text") or "")}
    if isinstance(value, dict) and value.get("error"):
        return {"error": str(value["error"])}
    return {"error": "unreadable"}


def helper_main(argv: list[str]) -> None:
    import webview  # the [desktop] extra; only this child imports it

    port = int(argv[0])
    conn = Client(("127.0.0.1", port), authkey=bytes.fromhex(os.environ[TOKEN_ENV]))
    first = json.loads(conn.recv_bytes())
    window = webview.create_window(first["title"], first["page"], width=1100, height=800)

    def serve() -> None:
        window.events.loaded.wait(60)
        while True:
            try:
                msg = json.loads(conn.recv_bytes())
            except (EOFError, OSError, ValueError):
                break
            if not isinstance(msg, dict) or "url" not in msg:
                break
            headers = msg.get("headers")
            headers = {str(k): str(v) for k, v in headers.items()} \
                if isinstance(headers, dict) else {}
            conn.send_bytes(json.dumps(
                _fetch_in_page(window, str(msg["url"]), headers)).encode())
        window.destroy()

    storage = Path(first["storage"])
    storage.mkdir(parents=True, exist_ok=True)
    # A profile of its own that persists, so a check passed once may hold for
    # the next import too.
    webview.start(serve, private_mode=False, storage_path=str(storage))
    conn.close()
    os._exit(0)  # the serve thread may still be waiting on the socket


def wait_until_passed(session: BrowserSession, probe_url: str,
                      headers: dict[str, str] | None = None,
                      deadline_s: float = CHALLENGE_WAIT_S) -> dict[str, Any]:
    """Ask ``probe_url`` through the page until it is no longer the check;
    returns that answer. BrowserClosed when the window goes or time runs out."""
    end = time.monotonic() + deadline_s
    while True:
        answer = session.fetch(probe_url, headers) if headers else session.fetch(probe_url)
        if "status" in answer and not is_challenge(answer["status"], answer["text"]) \
                and not is_refused(answer["status"], answer["text"]):
            return answer
        if time.monotonic() > end:
            raise BrowserClosed("timeout")
        time.sleep(2)


def is_challenge(status: int, text: str) -> bool:
    return status == 429 and "challenge_required" in text


def is_refused(status: int, text: str) -> bool:
    """A 403 the user may get past in the window (a login, a protection page) —
    never Songsterr's final "this tab is unpublished"."""
    return status == 403 and "ERR_UNPUBLISHED" not in text


if __name__ == "__main__":
    helper_main(sys.argv[1:])

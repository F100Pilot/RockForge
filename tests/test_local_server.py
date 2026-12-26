"""Which port RockForge serves on, and finding one already running: real
sockets on this computer, on ports of the test's own."""

from __future__ import annotations

import http.server
import json
import socket
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest

from rockforge import local_server
from rockforge.build_info import build_info

SCRIPT = Path(local_server.__file__)


@pytest.fixture
def base(monkeypatch: pytest.MonkeyPatch) -> int:
    """The first of a run of free ports; the search covers only that run."""
    monkeypatch.setattr(local_server, "PORT_COUNT", 4)
    for first in range(20000, 32000, 7):
        if all(local_server.is_free(p) for p in range(first, first + 4)):
            return first
    raise AssertionError("no free ports")


Serve = Callable[..., list[str]]


@pytest.fixture
def serve() -> Iterator[Serve]:
    """serve(port, body, status, headers, slow): an HTTP server; the list it
    returns fills with the requests it gets."""
    servers: list[http.server.HTTPServer] = []

    def start(
        port: int, body: object = None, *, status: int = 200,
        headers: dict[str, str] | None = None, slow: list[float] | None = None,
    ) -> list[str]:
        seen: list[str] = []

        class Handler(http.server.BaseHTTPRequestHandler):
            def _answer(self) -> None:
                seen.append(f"{self.command} {self.path}")
                if slow:
                    time.sleep(slow.pop(0))
                data = json.dumps(body).encode()
                try:
                    self.send_response(status)
                    for k, v in {"Content-Length": str(len(data)), **(headers or {})}.items():
                        self.send_header(k, v)
                    self.end_headers()
                    self.wfile.write(data)
                except OSError:
                    pass  # it gave up waiting

            do_GET = do_POST = _answer

            def log_message(self, *_a: object) -> None:
                pass

        httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
        servers.append(httpd)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        return seen

    yield start
    for httpd in servers:
        httpd.shutdown()
        httpd.server_close()


def test_the_first_port_is_used_while_it_is_free(base: int) -> None:
    assert local_server.free_port(base) == base
    assert local_server.find_running(base) is None


def test_another_programs_port_is_skipped_not_taken_for_rockforge(
    base: int, serve: Serve
) -> None:
    serve(base, {"version": "1.2.3"})  # answers /version too, but is not ours
    serve(base + 1, [1, 2])
    assert local_server.find_running(base) is None
    assert local_server.free_port(base) == base + 2


def test_a_program_that_never_answers_is_not_waited_for_for_ever(base: int) -> None:
    with socket.create_server(("127.0.0.1", base)):
        t0 = time.monotonic()
        assert local_server.find_running(base, patience_s=0) is None
        assert time.monotonic() - t0 < 2 * local_server.ANSWER_TIMEOUT_S
        assert local_server.free_port(base) == base + 1


def test_a_running_rockforge_is_found_and_kept_open(base: int, serve: Serve) -> None:
    """On the port it moved to, with another program on the first; the visible
    heartbeat takes back the shutdown a window just closed had armed."""
    serve(base, {"hello": 1})
    seen = serve(base + 1, build_info())
    assert local_server.find_running(base) == base + 1
    assert seen == ["GET /version", "POST /heartbeat"]


def test_a_busy_rockforge_is_asked_again(
    base: int, serve: Serve, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(local_server, "ANSWER_TIMEOUT_S", 0.2)
    serve(base, build_info(), slow=[0.6, 0.6])
    assert local_server.find_running(base) == base


def test_the_real_api_is_recognised_with_and_without_a_token(
    base: int, serve: Serve, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """What the app really answers, with its real headers."""
    from fastapi.testclient import TestClient

    from rockforge.interfaces.api import app as app_module

    client = TestClient(app_module.app, base_url="http://localhost")
    open_ = client.get("/version")
    assert open_.status_code == 200
    serve(base, open_.json())
    assert local_server.find_running(base) == base

    monkeypatch.setattr(app_module.settings, "api_token", "x")
    refused = client.get("/version")
    assert refused.status_code == 401
    names = ("X-Request-ID", "Content-Security-Policy")
    serve(base + 1, {}, status=401, headers={n: refused.headers[n] for n in names})
    assert local_server.find_running(base + 1) == base + 1
    serve(base + 2, {}, status=401)
    assert local_server.find_running(base + 2) is None


def test_a_port_held_only_on_ipv6_counts_as_in_use(base: int) -> None:
    """"localhost" can reach ::1 first: the browser would open the other program."""
    if not local_server._has_ipv6():
        pytest.skip("no IPv6 here")
    with socket.create_server(("::1", base), family=socket.AF_INET6):
        assert local_server.free_port(base) == base + 1


@pytest.mark.parametrize("held", [None, 9000])
def test_ipv6_is_looked_at_only_where_there_is_one(
    monkeypatch: pytest.MonkeyPatch, held: int | None
) -> None:
    """The rule above, also where the test machine has no IPv6."""
    def can_bind(family: int, _address: str, port: int) -> bool:
        if family == socket.AF_INET6:
            return held is not None and port != held
        return True

    monkeypatch.setattr(local_server, "_can_bind", can_bind)
    assert local_server.free_port(9000) == (9000 if held is None else 9001)


def test_every_port_in_use_is_said(base: int, serve: Serve) -> None:
    for p in range(base, base + 4):
        serve(p, {})
    assert local_server.free_port(base) is None


def test_start_bat_can_run_it_by_its_path_before_anything_is_installed(
    base: int, serve: Serve
) -> None:
    def run(what: str) -> tuple[int, str]:
        # -S: no site-packages, so neither rockforge nor anything else is there.
        r = subprocess.run([sys.executable, "-S", str(SCRIPT), what, str(base)],
                           capture_output=True, text=True, timeout=60)
        assert r.stderr == ""
        return r.returncode, r.stdout.strip()

    assert run("running") == (1, "")
    assert run("free") == (0, str(base))
    serve(base, build_info())
    assert run("running") == (0, str(base))
    assert run("free") == (0, str(base + 1))

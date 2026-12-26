"""Which port to serve on, and whether a RockForge is already running here.

Both launchers ask (``start.bat`` and ``start_standalone.py``). A port another
program holds only moves RockForge to the next free one; a port a RockForge
holds means there is nothing to start: a second one on the same projects would
mark the first one's running build as interrupted (``_recover_interrupted_work``)
and, on closing, stop its Celery worker.

Standard library only, and nothing from ``rockforge``: start.bat runs this file
by its path before the packages are installed::

    python src/rockforge/local_server.py running 8000   # prints its port, exit 0; else 1
    python src/rockforge/local_server.py free 8000      # prints a free port, exit 0; else 1
"""

from __future__ import annotations

import http.client
import json
import re
import socket
import sys
import time

HOST = "127.0.0.1"
PORT_COUNT = 20  # the first port and the 19 after it
ANSWER_TIMEOUT_S = 2.0
# A RockForge in the middle of heavy work can be slow to answer: a port that
# takes the connection and says nothing is asked again for this long.
PATIENCE_S = 6.0

_OURS = frozenset({"version", "display", "full", "commit_short", "build_id"})


def _ports(base: int) -> range:
    return range(base, min(base + PORT_COUNT, 65536))


def _can_bind(family: socket.AddressFamily, address: str, port: int) -> bool:
    try:
        with socket.socket(family, socket.SOCK_STREAM) as s:
            # Windows lets a second program bind a port in use unless told not
            # to; elsewhere a port just closed (TIME_WAIT) still counts as free.
            exclusive = getattr(socket, "SO_EXCLUSIVEADDRUSE", None)
            if exclusive is not None:
                s.setsockopt(socket.SOL_SOCKET, exclusive, 1)
            else:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind((address, port))
            s.listen(1)
    except OSError:  # in use, reserved, or no such address family here
        return False
    return True


def _has_ipv6() -> bool:
    return socket.has_ipv6 and _can_bind(socket.AF_INET6, "::1", 0)


def is_free(port: int) -> bool:
    """Free on both addresses "localhost" can mean: the browser may try ::1
    first, and would reach another program listening only there."""
    if not _can_bind(socket.AF_INET, HOST, port):
        return False
    return not _has_ipv6() or _can_bind(socket.AF_INET6, "::1", port)


def free_port(base: int) -> int | None:
    return next((p for p in _ports(base) if is_free(p)), None)


def _is_rockforge(port: int, patience_s: float) -> bool:
    deadline = time.monotonic() + patience_s
    while True:
        conn = http.client.HTTPConnection(HOST, port, timeout=ANSWER_TIMEOUT_S)
        try:
            conn.request("GET", "/version")
            answer = conn.getresponse()
            if answer.status == 401:  # ROCKFORGE_API_TOKEN: known by its headers
                return (
                    bool(re.fullmatch(r"[0-9a-f]{8}", answer.getheader("X-Request-ID", "")))
                    and answer.getheader("Content-Security-Policy") == "frame-ancestors 'none'"
                )
            if answer.status != 200:
                return False
            body = json.loads(answer.read(65536))
            return isinstance(body, dict) and body.keys() >= _OURS
        except TimeoutError:
            if time.monotonic() >= deadline:
                return False
        except (OSError, http.client.HTTPException, ValueError):
            return False  # nobody there after all, or not our kind of answer
        finally:
            conn.close()


def _keep_open(port: int) -> None:
    """Its window may have been closed a second ago: a visible heartbeat takes
    back the shutdown that armed, so the page we open finds it alive."""
    conn = http.client.HTTPConnection(HOST, port, timeout=ANSWER_TIMEOUT_S)
    try:
        conn.request("POST", "/heartbeat", headers={"Content-Length": "0"})
        conn.getresponse().read()
    except (OSError, http.client.HTTPException):
        pass
    finally:
        conn.close()


def find_running(base: int, *, patience_s: float = PATIENCE_S) -> int | None:
    """The port of a RockForge already running on this computer, or None. Every
    port one could have moved to is looked at, not only the first."""
    for port in _ports(base):
        if not is_free(port) and _is_rockforge(port, patience_s):
            _keep_open(port)
            return port
    return None


def main(argv: list[str]) -> int:
    what, base = argv[0], int(argv[1])
    port = find_running(base) if what == "running" else free_port(base)
    if port is None:
        return 1
    print(port)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

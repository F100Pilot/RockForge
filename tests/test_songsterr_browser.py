"""The Songsterr window for its "are you a person" check.

The window itself (pywebview, Songsterr's page) cannot run here; the child
process, its socket and the in-page fetch are driven with a fake ``webview``
module, and the import flow with a fake session.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import textwrap
from pathlib import Path
from typing import Any

import pytest

from rockforge.infrastructure import songsterr
from rockforge.infrastructure import songsterr_browser as sb
from rockforge.infrastructure.songsterr import SongsterrError

CHALLENGE = {"status": 429, "text": '{"reason":"challenge_required"}'}


class _Answer:
    def __init__(self, status: int, body: Any) -> None:
        self.status_code = status
        self._body = body

    def json(self) -> Any:
        if isinstance(self._body, Exception):
            raise self._body
        return self._body


class _Session:
    """The page: a check for the first ``checks`` asks, then answers."""

    def __init__(self, answers: dict[str, Any], checks: int = 2) -> None:
        self.answers = answers
        self.checks = checks
        self.asked: list[str] = []
        self.closed = False

    def fetch(self, url: str) -> dict[str, Any]:
        self.asked.append(url)
        if self.checks:
            self.checks -= 1
            return dict(CHALLENGE)
        if url not in self.answers:
            return {"error": "TypeError: Failed to fetch"}
        return {"status": 200, "text": json.dumps(self.answers[url])}

    def close(self) -> None:
        self.closed = True


def _challenged_requests(monkeypatch: pytest.MonkeyPatch, calls: list[str]) -> None:
    import requests

    def fake_get(url: str, **_k: Any) -> _Answer:
        calls.append(url)
        if "cloudfront" in url:
            return _Answer(200, {"measures": [], "from": "requests"})
        return _Answer(429, {"reason": "challenge_required"})

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(sb.time, "sleep", lambda _s: None)


def test_after_the_check_the_rest_is_asked_through_the_songsterr_window(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[str] = []
    _challenged_requests(monkeypatch, calls)
    meta = songsterr.BASE_URL + "/api/meta/42"
    points = songsterr.BASE_URL + "/api/video-points/42/7/list"
    session = _Session({meta: {"revisionId": 7, "title": "T", "artist": "A"},
                        points: [{"videoId": "abcdefghijk", "points": [0.5, 1.5]}]})
    opened: list[str] = []

    def open_session(page: str) -> _Session:
        opened.append(page)
        return session

    link = "https://www.songsterr.com/a/wsa/x-tab-s42"
    with songsterr.asked_through_a_browser_when_challenged(
            link, open_session=open_session) as get_json:
        song = songsterr.fetch_song(link, get_json=get_json)
    assert opened == [link]  # the user's own link is the page
    assert song.revision_id == 7 and song.videos[0].points == (0.5, 1.5)
    # asked until the check passed, then each URL once through the page
    assert session.asked == [meta, meta, meta, points]
    assert session.closed


def test_what_the_page_cannot_ask_is_asked_as_usual(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []
    _challenged_requests(monkeypatch, calls)
    meta = songsterr.BASE_URL + "/api/meta/42"
    session = _Session({meta: {"revisionId": 7}}, checks=0)
    part = "https://d3d3l6a6rcgkaf.cloudfront.net/part/7/0"
    with songsterr.asked_through_a_browser_when_challenged(
            "42", open_session=lambda _p: session) as get_json:
        get_json(meta)
        assert get_json(part)["from"] == "requests"
    assert part in calls


def test_a_window_closed_before_the_check_passed_says_so(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _challenged_requests(monkeypatch, [])

    class Gone(_Session):
        def fetch(self, url: str) -> dict[str, Any]:
            raise sb.BrowserClosed("closed")

    session = Gone({})
    with pytest.raises(SongsterrError, match="janela do Songsterr fechou") as info, \
            songsterr.asked_through_a_browser_when_challenged(
                "42", open_session=lambda _p: session) as get_json:
        get_json(songsterr.BASE_URL + "/api/meta/42")
    assert info.value.challenge and session.closed


def test_without_a_window_to_open_the_check_is_explained(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _challenged_requests(monkeypatch, [])
    monkeypatch.setattr(sb, "available", lambda: False)
    with pytest.raises(SongsterrError, match="só o browser consegue passar"), \
            songsterr.asked_through_a_browser_when_challenged("42") as get_json:
        get_json(songsterr.BASE_URL + "/api/meta/42")


def test_no_window_opens_when_songsterr_answers(monkeypatch: pytest.MonkeyPatch) -> None:
    import requests

    monkeypatch.setattr(requests, "get", lambda *_a, **_k: _Answer(200, {"ok": 1}))

    def never(_p: str) -> Any:
        raise AssertionError("no window")

    with songsterr.asked_through_a_browser_when_challenged("42", open_session=never) as gj:
        assert gj(songsterr.BASE_URL + "/api/meta/42") == {"ok": 1}


def _declined_requests(monkeypatch: pytest.MonkeyPatch, code: str = "") -> None:
    import requests

    body = {"reason": "Access declined"}
    if code:
        body["code"] = code
    monkeypatch.setattr(requests, "get", lambda *_a, **_k: _Answer(403, body))
    monkeypatch.setattr(sb.time, "sleep", lambda _s: None)


def test_a_tab_refused_to_programs_is_asked_through_the_songsterr_window(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 2026-12-21: "o Songsterr recusou (403): Access declined" both ways.
    _declined_requests(monkeypatch)
    meta = songsterr.BASE_URL + "/api/meta/8563050"

    class Refusing(_Session):
        def fetch(self, url: str) -> dict[str, Any]:
            if self.checks:  # the page is refused until the user gets past it
                self.checks -= 1
                self.asked.append(url)
                return {"status": 403, "text": '{"reason":"Access declined"}'}
            return super().fetch(url)

    session = Refusing({meta: {"revisionId": 7}}, checks=1)
    opened: list[str] = []
    with songsterr.asked_through_a_browser_when_challenged(
            "8563050", open_session=lambda p: opened.append(p) or session) as get_json:
        assert get_json(meta) == {"revisionId": 7}
    assert opened and session.asked == [meta, meta] and session.closed


def test_an_unpublished_tab_never_opens_a_window(monkeypatch: pytest.MonkeyPatch) -> None:
    _declined_requests(monkeypatch, code="ERR_UNPUBLISHED")

    def never(_p: str) -> Any:
        raise AssertionError("no window")

    with pytest.raises(SongsterrError, match="não está publicada"), \
            songsterr.asked_through_a_browser_when_challenged("42", open_session=never) as gj:
        gj(songsterr.BASE_URL + "/api/meta/42")


def test_a_part_distribution_refusing_never_opens_a_window(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # A CloudFront 403 means "not on this distribution": fetch_tab tries the
    # next one; only Songsterr's own refusal opens the window.
    _declined_requests(monkeypatch)

    def never(_p: str) -> Any:
        raise AssertionError("no window")

    with pytest.raises(SongsterrError) as info, \
            songsterr.asked_through_a_browser_when_challenged("42", open_session=never) as gj:
        gj("https://d3d3l6a6rcgkaf.cloudfront.net/part/7/0")
    assert info.value.status == 403


FAKE_WEBVIEW = textwrap.dedent('''
    import json, re, threading

    class _Event:
        def __init__(self):
            self.e = threading.Event(); self.e.set()
        def wait(self, t=None):
            return True

    class _Events:
        loaded = _Event()

    class _Window:
        events = _Events()
        def __init__(self, title, url):
            self.title, self.url = title, url
        def evaluate_js(self, script, callback):
            m = re.search(r'fetch\\(("[^"]*"), \\{headers: (.*?)\\}\\)\\.then', script)
            url, sent = json.loads(m.group(1)), json.loads(m.group(2))
            if "fail" in url:
                callback({"error": "TypeError: Failed to fetch"})
            else:
                body = {"url": url, "page": self.url, "title": self.title}
                if sent:
                    body["headers"] = sent
                callback(json.dumps({"status": 200, "text": json.dumps(body)}))
        def destroy(self):
            pass

    _win = []
    def create_window(title, url, **_k):
        _win.append(_Window(title, url)); return _win[-1]

    def start(func, **kw):
        assert kw["private_mode"] is False and kw["storage_path"]
        t = threading.Thread(target=func); t.start(); t.join()
''')


def test_the_window_process_fetches_in_its_page_over_the_local_socket(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = tmp_path / "fake"
    (fake / "webview").mkdir(parents=True)
    (fake / "webview" / "__init__.py").write_text(FAKE_WEBVIEW)
    src = Path(sb.__file__).resolve().parents[2]
    monkeypatch.setenv("PYTHONPATH", os.pathsep.join([str(fake), str(src)]))
    session = sb.BrowserSession.open(
        "https://www.songsterr.com/", "Songsterr check", tmp_path / "profile")
    try:
        got = session.fetch("https://www.songsterr.com/api/meta/42")
        assert got["status"] == 200
        assert json.loads(got["text"]) == {
            "url": "https://www.songsterr.com/api/meta/42",
            "page": "https://www.songsterr.com/", "title": "Songsterr check"}
        assert "error" in session.fetch("https://fail.example/part")
        # the video points' token reaches the page's own fetch
        got = session.fetch("https://www.songsterr.com/api/video-points/42/7/list",
                            {"X-Sr-Token": "abc"})
        assert json.loads(got["text"])["headers"] == {"X-Sr-Token": "abc"}
    finally:
        session.close()
    assert session._proc.returncode == 0
    # one window at a time, and it can open again once closed
    sb.BrowserSession.open("https://www.songsterr.com/", "again", tmp_path / "p").close()


def test_the_exe_starts_the_window_with_its_flag(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    assert sb.helper_command(5000) == [sys.executable, "--songsterr-browser", "5000"]
    monkeypatch.delattr(sys, "frozen")
    assert sb.helper_command(5000)[1:3] == ["-m", "rockforge.infrastructure.songsterr_browser"]


def test_the_launcher_hands_the_flag_to_the_window_before_anything_else() -> None:
    src = (Path(__file__).resolve().parents[1] / "start_standalone.py").read_text()
    body = src.split("def main() -> None:", 1)[1]
    assert body.index("--songsterr-browser") < body.index("hide_child_consoles()")
    assert subprocess is not None

"""Songsterr per-measure timestamps.

The API is undocumented and unreachable from CI (and from the development
sandbox), so these drive the client with a fake ``get_json`` shaped like the
responses teaqu/guitar-pro-youtube-sync reads in production: ``/api/meta/{id}``
carries ``revisionId``/``title``/``artist``; ``/api/video-points/{id}/{rev}/list``
is a list of entries with ``videoId``, ``points``, ``feature``, ``status`` and
``countries``. What is pinned is our side of the contract — and that every way
the API can change reads as a clear SongsterrError, never a crash.
"""

from __future__ import annotations

from typing import Any

import pytest

from rockforge.infrastructure.songsterr import SongsterrError, fetch_song, parse_song_id


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("23063", 23063),
        (" 23063 ", 23063),
        ("https://www.songsterr.com/a/wsa/gary-moore-parisienne-walkways-tab-s23063", 23063),
        ("https://www.songsterr.com/a/wsa/metallica-enter-sandman-tab-s19?track=2", 19),
        # A slug that happens to contain "-s<digits>" earlier: the LAST one is the id.
        ("https://www.songsterr.com/a/wsa/band-s2-song-tab-s777", 777),
    ],
)
def test_the_song_id_is_read_from_a_link_or_a_number(text: str, expected: int) -> None:
    assert parse_song_id(text) == expected


def test_an_unreadable_link_says_what_to_paste() -> None:
    with pytest.raises(SongsterrError, match="-s<número>"):
        parse_song_id("https://www.youtube.com/watch?v=abc")


def _fake(meta: Any, entries: Any) -> Any:
    seen: list[str] = []

    def get_json(url: str) -> Any:
        seen.append(url)
        return meta if "/api/meta/" in url else entries

    get_json.seen = seen  # type: ignore[attr-defined]
    return get_json


def test_videos_come_back_most_useful_first_with_their_bar_times() -> None:
    """Songsterr's default video first, then alternatives (worldwide first),
    then everything else — the order the reference tool picks by. Entries not
    marked done, without usable points, or repeated, are left out."""
    get = _fake(
        {"revisionId": 555, "title": "Ocean Eyes", "artist": "Billie"},
        [
            {"videoId": "bk", "feature": "backing", "status": "done", "points": [1.0, 3.0]},
            {"videoId": "alt-pt", "feature": "alternative", "status": "done",
             "countries": ["PT"], "points": [0.5, 2.0]},
            {"videoId": "main", "feature": None, "points": [1.37, 2.77, 4.17]},
            {"videoId": "alt-all", "feature": "alternative", "status": "done",
             "countries": ["All"], "points": [2.0, 4.0]},
            {"videoId": "pending", "feature": "solo", "status": "processing", "points": [0, 1]},
            {"videoId": "nopoints", "feature": "playthrough", "status": "done", "points": []},
            {"videoId": "garbage", "feature": "solo", "status": "done", "points": ["x", 1]},
            {"videoId": "main", "feature": None, "points": [9.0, 10.0]},  # duplicate
        ],
    )
    song = fetch_song("https://www.songsterr.com/a/wsa/x-tab-s1234", get_json=get)
    assert (song.song_id, song.revision_id, song.title) == (1234, 555, "Ocean Eyes")
    assert [v.video_id for v in song.videos] == ["main", "alt-all", "alt-pt", "bk"]
    assert song.videos[0].points == (1.37, 2.77, 4.17)
    assert song.videos[0].url == "https://youtu.be/main"
    # Revision comes from meta; the points are asked for THAT revision.
    assert get.seen == [
        "https://www.songsterr.com/api/meta/1234",
        "https://www.songsterr.com/api/video-points/1234/555/list",
    ]


@pytest.mark.parametrize(
    ("meta", "entries", "match"),
    [
        ({"title": "no revision"}, [], "revisão"),
        ({"revisionId": "abc"}, [], "revisão"),
        ({"revisionId": 1}, {"not": "a list"}, "lista de vídeos"),
        ({"revisionId": 1}, [{"videoId": "v", "points": [1.0]}], "nenhum vídeo sincronizado"),
    ],
)
def test_an_api_that_changed_shape_is_a_clear_error(meta: Any, entries: Any, match: str) -> None:
    with pytest.raises(SongsterrError, match=match):
        fetch_song("1", get_json=_fake(meta, entries))


class _Answer:
    def __init__(self, status: int, body: Any = None) -> None:
        self.status_code, self._body = status, body

    def json(self) -> Any:
        if isinstance(self._body, Exception):
            raise self._body
        return self._body


def test_songsterr_is_asked_as_a_browser_asks(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The reference tool's call since its v1.2.4 (a plain client User-Agent).
    import requests

    from rockforge.infrastructure import songsterr

    calls: list[tuple[tuple[Any, ...], dict[str, Any]]] = []

    def fake_get(*a: Any, **k: Any) -> _Answer:
        calls.append((a, k))
        return _Answer(200, {"ok": True})

    monkeypatch.setattr(requests, "get", fake_get)
    assert songsterr._http_get_json("https://www.songsterr.com/api/meta/1") == {"ok": True}
    assert calls == [(
        ("https://www.songsterr.com/api/meta/1",),
        {"timeout": songsterr.TIMEOUT_S, "headers": songsterr.CLIENT_HEADERS},
    )]
    ua = songsterr.CLIENT_HEADERS["User-Agent"]
    assert ua == "HTTP-Client/1.0"  # neither python-requests nor a browser


@pytest.mark.parametrize(
    ("answer", "match", "status"),
    [
        (_Answer(403, {
            "error": "Tab is not published!",
            "reason": "This tab is unpublished. Only authors can view their own unpublished tabs.",
            "code": "ERR_UNPUBLISHED",
        }), "não está publicada", 403),
        (_Answer(403, {"reason": "Something new"}), "recusou \\(403\\): Something new", 403),
        (_Answer(403, ValueError("html page")), "não veio da API", 403),
        (_Answer(404), "respondeu 404", 404),
        (_Answer(200, ValueError("not json")), "ilegível", None),
    ],
)
def test_a_refusal_or_an_unreadable_answer_is_a_clear_error(
    monkeypatch: pytest.MonkeyPatch, answer: _Answer, match: str, status: int | None
) -> None:
    import requests

    from rockforge.infrastructure import songsterr

    monkeypatch.setattr(requests, "get", lambda *_a, **_k: answer)
    with pytest.raises(SongsterrError, match=match) as info:
        songsterr._http_get_json("https://www.songsterr.com/api/meta/1")
    assert info.value.status == status


def test_a_403_page_in_front_of_the_api_is_not_met_asking_as_a_browser(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # GitHub issue #22: every tab refused with a 403 that was not Songsterr's
    # JSON, while the same address opened in the user's browser.
    import requests

    from rockforge.infrastructure import songsterr

    calls: list[dict[str, Any]] = []

    def fake_get(_url: str, **k: Any) -> _Answer:
        calls.append(k)
        if k["headers"] is songsterr.BROWSER_HEADERS or "Mozilla" in k["headers"]["User-Agent"]:
            return _Answer(403, ValueError("<html>blocked</html>"))
        return _Answer(200, {"ok": True})

    monkeypatch.setattr(requests, "get", fake_get)
    url = "https://www.songsterr.com/api/meta/1"
    assert songsterr._http_get_json(url) == {"ok": True}
    assert [k["headers"]["User-Agent"] for k in calls] == ["HTTP-Client/1.0"]


def test_a_403_to_the_client_is_asked_once_more_with_a_browsers_headers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import requests

    from rockforge.infrastructure import songsterr

    calls: list[dict[str, Any]] = []

    def fake_get(_url: str, **k: Any) -> _Answer:
        calls.append(k)
        if "Mozilla" not in k["headers"]["User-Agent"]:
            return _Answer(403, ValueError("<html>blocked</html>"))
        return _Answer(200, {"ok": True})

    monkeypatch.setattr(requests, "get", fake_get)
    assert songsterr._http_get_json("https://www.songsterr.com/api/meta/1") == {"ok": True}
    assert [k["headers"] for k in calls] == [songsterr.CLIENT_HEADERS,
                                             songsterr.BROWSER_HEADERS]


def test_songsterrs_own_refusal_is_not_asked_again(monkeypatch: pytest.MonkeyPatch) -> None:
    import requests

    from rockforge.infrastructure import songsterr

    calls: list[dict[str, Any]] = []

    def fake_get(_url: str, **k: Any) -> _Answer:
        calls.append(k)
        return _Answer(403, {"code": "ERR_UNPUBLISHED", "reason": "unpublished"})

    monkeypatch.setattr(requests, "get", fake_get)
    with pytest.raises(SongsterrError, match="não está publicada"):
        songsterr._http_get_json("https://www.songsterr.com/api/meta/1")
    assert len(calls) == 1


def test_a_403_page_that_refuses_the_browser_too_says_so(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import requests

    from rockforge import i18n
    from rockforge.infrastructure import songsterr

    calls: list[dict[str, Any]] = []

    def fake_get(_url: str, **k: Any) -> _Answer:
        calls.append(k)
        return _Answer(403, ValueError("<html>blocked</html>"))

    monkeypatch.setattr(requests, "get", fake_get)
    token = i18n.use("en")
    try:
        with pytest.raises(SongsterrError, match="refusing automated requests") as info:
            songsterr._http_get_json("https://www.songsterr.com/api/meta/1")
    finally:
        i18n.reset(token)
    assert info.value.status == 403
    assert len(calls) == 2


def test_an_unreachable_songsterr_is_a_clear_error(monkeypatch: pytest.MonkeyPatch) -> None:
    import requests

    def refuse(*_a: Any, **_k: Any) -> Any:
        raise requests.ConnectionError("connection refused")

    monkeypatch.setattr(requests, "get", refuse)
    with pytest.raises(SongsterrError, match="não consegui contactar o Songsterr"):
        fetch_song("1")


def test_a_refused_certificate_is_explained(monkeypatch: pytest.MonkeyPatch) -> None:
    import requests

    def refuse(*_a: Any, **_k: Any) -> Any:
        raise requests.exceptions.SSLError(
            "[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: certificate has expired"
        )

    monkeypatch.setattr(requests, "get", refuse)
    with pytest.raises(SongsterrError, match="ligação segura ao Songsterr"):
        fetch_song("1")


# --- the tab itself (fetch_tab) ---------------------------------------------

def _tab_fetcher(answers: dict[str, Any], seen: list[str] | None = None):  # noqa: ANN202
    def get_json(url: str) -> Any:
        if seen is not None:
            seen.append(url)
        answer = answers.get(url)
        if isinstance(answer, Exception):
            raise answer
        if answer is None:
            raise SongsterrError(f"o Songsterr respondeu 403 a {url}", 403)
        return answer
    return get_json


_META = {"revisionId": 55, "title": "T", "artist": "A", "image": "abc123",
         "tracks": [{"name": "Lead", "instrument": "Distortion Guitar",
                     "tuning": [64, 59, 55, 50, 45, 40]},
                    {"name": "Drums", "instrument": "Drums"}]}


def test_the_tab_parts_are_fetched_trying_each_distribution_in_turn() -> None:
    from rockforge.infrastructure.songsterr import fetch_tab, part_urls

    lead_urls = part_urls(9, 55, "abc123", 0)
    drum_urls = part_urls(9, 55, "abc123", 1)
    seen: list[str] = []
    tab = fetch_tab("https://www.songsterr.com/a/wsa/x-tab-s9", get_json=_tab_fetcher({
        "https://www.songsterr.com/api/meta/9": _META,
        lead_urls[1]: {"measures": [{}]},            # the first distribution says 403
        drum_urls[0]: {"measures": [{}]},
    }, seen))
    assert (tab.song_id, tab.revision_id, tab.title, tab.artist) == (9, 55, "T", "A")
    assert [p["name"] for p in tab.parts] == ["Lead", "Drums"]
    # The meta's tuning/instrument reach the part when the part lacks them.
    assert tab.parts[0]["tuning"] == [64, 59, 55, 50, 45, 40]
    assert lead_urls[0] in seen and lead_urls[1] in seen
    assert lead_urls[0] == "https://dqsljvtekg760.cloudfront.net/9/55/abc123/0.json"


def test_a_part_is_fetched_by_its_part_id_on_both_distributions() -> None:
    """GitHub issue #26: only the bass came in, so the song took the bass's tempo
    map. The reporter's exporter fetches each part by the meta's ``partId`` and
    tries both distributions; a part on the stage one under a plain image, and a
    part stored under another number than its place, now come in too."""
    from rockforge.infrastructure.songsterr import fetch_tab, part_urls

    main = part_urls(9, 55, "abc123", 0)
    assert main[0] == "https://dqsljvtekg760.cloudfront.net/9/55/abc123/0.json"
    assert main[-1] == "https://d3d3l6a6rcgkaf.cloudfront.net/9/55/abc123/0.json"
    assert part_urls(9, 55, "abc-stage", 0)[0] == \
        "https://d3d3l6a6rcgkaf.cloudfront.net/9/55/abc-stage/0.json"
    meta = {**_META, "tracks": [{**_META["tracks"][0], "partId": 3},
                                {**_META["tracks"][1], "partId": 0}]}
    tab = fetch_tab("9", get_json=_tab_fetcher({
        "https://www.songsterr.com/api/meta/9": meta,
        part_urls(9, 55, "abc123", 3)[-1]: {"measures": [{}], "id": "lead"},
        part_urls(9, 55, "abc123", 0)[0]: {"measures": [{}], "id": "drums"},
    }))
    assert [(p["name"], p["id"]) for p in tab.parts] == [("Lead", "lead"), ("Drums", "drums")]
    assert tab.missing == ()


def test_an_older_revision_without_an_image_uses_the_legacy_addresses() -> None:
    from rockforge.infrastructure.songsterr import part_urls

    assert part_urls(9, 55, None, 2)[0] == "https://d3rrfvx08uyjp1.cloudfront.net/part/55/2"


def test_a_track_that_will_not_download_is_named_not_fatal() -> None:
    from rockforge.infrastructure.songsterr import fetch_tab, part_urls

    tab = fetch_tab("9", get_json=_tab_fetcher({
        "https://www.songsterr.com/api/meta/9": _META,
        part_urls(9, 55, "abc123", 0)[0]: {"measures": [{}]},
    }))
    assert [p["name"] for p in tab.parts] == ["Lead"] and tab.missing == ("Drums",)


def test_no_track_at_all_or_a_real_failure_is_an_error() -> None:
    from rockforge.infrastructure.songsterr import fetch_tab, part_urls

    with pytest.raises(SongsterrError, match="nenhuma pista"):
        fetch_tab("9", get_json=_tab_fetcher({"https://www.songsterr.com/api/meta/9": _META}))
    boom = SongsterrError("não consegui contactar o Songsterr (timeout)")
    with pytest.raises(SongsterrError, match="timeout"):
        fetch_tab("9", get_json=_tab_fetcher({
            "https://www.songsterr.com/api/meta/9": _META,
            part_urls(9, 55, "abc123", 0)[0]: boom,
        }))
    with pytest.raises(SongsterrError, match="pistas"):
        fetch_tab("9", get_json=_tab_fetcher({
            "https://www.songsterr.com/api/meta/9": {"revisionId": 1, "tracks": []}}))


def test_the_access_declined_to_requests_default_client_is_not_met(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 2026-11-11 and 2026-12-21: "Songsterr refused (403): Access declined" on
    # /api/meta — Songsterr's nginx refusing requests' default User-Agent, and
    # (since mid-December) meeting a browser's with its check; the reference
    # tool's 01c85fd asks with a plain client identifier, which is answered.
    import requests

    from rockforge.infrastructure import songsterr

    calls: list[dict[str, Any]] = []

    def fake_get(_url: str, **k: Any) -> _Answer:
        calls.append(k)
        ua = k["headers"]["User-Agent"]
        if "python-requests" in ua:
            return _Answer(403, {"reason": "Access declined"})
        if "Mozilla" in ua:
            return _Answer(429, {"reason": "challenge_required"})
        return _Answer(200, {"ok": True})

    monkeypatch.setattr(requests, "get", fake_get)
    assert songsterr._http_get_json("https://www.songsterr.com/api/meta/1") == {"ok": True}
    assert len(calls) == 1


def test_a_json_403_refused_both_ways_says_where_and_what_to_try(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import requests

    from rockforge import i18n
    from rockforge.infrastructure import songsterr

    calls: list[dict[str, Any]] = []

    def fake_get(_url: str, **k: Any) -> _Answer:
        calls.append(k)
        return _Answer(403, {"reason": "Access declined"})

    monkeypatch.setattr(requests, "get", fake_get)
    url = "https://www.songsterr.com/api/meta/7"
    token = i18n.use("en")
    try:
        with pytest.raises(SongsterrError) as info:
            songsterr._http_get_json(url)
    finally:
        i18n.reset(token)
    message = str(info.value)
    assert "Access declined" in message and url in message and ".gp file" in message
    assert info.value.status == 403
    assert len(calls) == 2


def test_a_challenge_says_what_it_is_and_what_to_do_instead(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 2026-12-14: "Songsterr refused (429): challenge_required", with no word
    # on what that means or where. Shape seen in the user's screenshot only.
    import requests

    from rockforge import i18n
    from rockforge.infrastructure import songsterr

    calls: list[dict[str, Any]] = []

    def fake_get(_url: str, **k: Any) -> _Answer:
        calls.append(k)
        return _Answer(429, {"reason": "challenge_required"})

    monkeypatch.setattr(requests, "get", fake_get)
    url = "https://www.songsterr.com/api/meta/8468216"
    token = i18n.use("en")
    try:
        with pytest.raises(SongsterrError, match="only a browser can pass") as info:
            songsterr._http_get_json(url)
    finally:
        i18n.reset(token)
    assert url in str(info.value) and ".gp" in str(info.value)
    assert info.value.status == 429
    # asked as a client, then once more with a browser's headers
    assert [k["headers"] for k in calls] == [songsterr.CLIENT_HEADERS,
                                             songsterr.BROWSER_HEADERS]


def test_a_plain_429_says_to_wait(monkeypatch: pytest.MonkeyPatch) -> None:
    import requests

    from rockforge.infrastructure import songsterr

    calls: list[dict[str, Any]] = []

    def fake_get(_url: str, **k: Any) -> _Answer:
        calls.append(k)
        return _Answer(429, ValueError("<html>slow down</html>"))

    monkeypatch.setattr(requests, "get", fake_get)
    with pytest.raises(SongsterrError, match="demasiados pedidos"):
        songsterr._http_get_json("https://www.songsterr.com/api/meta/1")
    assert len(calls) == 1


def test_x_gate_challenge_counts_as_the_check(monkeypatch: pytest.MonkeyPatch) -> None:
    # The reference tool reads Songsterr's check from this header too (01c85fd).
    import requests

    from rockforge.infrastructure import songsterr

    class _Gated(_Answer):
        headers = {"X-Gate": "challenge"}

    monkeypatch.setattr(requests, "get", lambda *_a, **_k: _Gated(429, ValueError("page")))
    with pytest.raises(SongsterrError) as info:
        songsterr._http_get_json("https://www.songsterr.com/api/meta/1")
    assert info.value.challenge


class _Headed(_Answer):
    def __init__(self, status: int, body: Any, headers: dict[str, str] | None = None) -> None:
        super().__init__(status, body)
        self.headers = headers or {}


def _video_song(monkeypatch: pytest.MonkeyPatch, points: list[Any]) -> list[dict[str, Any]]:
    """Meta hands out a new dataToken on every read; ``points`` answers the
    video-points asks in turn. Returns every request made."""
    import requests

    calls: list[dict[str, Any]] = []
    metas = iter(range(1, 10))

    def fake_get(url: str, **k: Any) -> Any:
        calls.append({"url": url, **k})
        if "/api/meta/" in url:
            return _Headed(200, {"revisionId": 7, "dataToken": f"t{next(metas)}"})
        return points.pop(0)

    monkeypatch.setattr(requests, "get", fake_get)
    return calls


VIDEO = [{"videoId": "abcdefghijk", "points": [0.5, 1.5]}]


def test_the_video_points_are_asked_with_the_revisions_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The reference tool's 1d45ccc (v1.2.5): X-Sr-Token = meta's dataToken,
    # redirects not followed.
    from rockforge.infrastructure import songsterr

    calls = _video_song(monkeypatch, [_Headed(200, VIDEO)])
    song = songsterr.fetch_song("42")
    assert song.videos[0].points == (0.5, 1.5)
    asked = calls[1]
    assert asked["headers"]["X-Sr-Token"] == "t1"
    assert asked["headers"]["User-Agent"] == "HTTP-Client/1.0"
    assert asked["allow_redirects"] is False
    assert "allow_redirects" not in calls[0]  # meta is asked as before


def test_an_expired_token_reads_meta_again_once(monkeypatch: pytest.MonkeyPatch) -> None:
    from rockforge.infrastructure import songsterr

    expired = _Headed(200, [], {"X-Sr-Dt": "expired"})
    calls = _video_song(monkeypatch, [expired, _Headed(200, VIDEO)])
    assert songsterr.fetch_song("42").videos
    assert [c["headers"].get("X-Sr-Token") for c in calls] == [None, "t1", None, "t2"]

    _video_song(monkeypatch, [expired, _Headed(200, [], {"X-Sr-Dt": "expired"})])
    with pytest.raises(SongsterrError, match="expirou"):
        songsterr.fetch_song("42")


def test_a_redirected_video_points_request_is_an_error(monkeypatch: pytest.MonkeyPatch) -> None:
    from rockforge.infrastructure import songsterr

    _video_song(monkeypatch, [_Headed(302, ValueError("moved"))])
    with pytest.raises(SongsterrError, match="redirecionou"):
        songsterr.fetch_song("42")

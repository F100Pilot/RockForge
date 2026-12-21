"""Per-measure timestamps from Songsterr — human-marked sync, fetched, not guessed.

Songsterr stores, for each song, the instant EVERY MEASURE starts in one or
more YouTube videos, marked by people. That is what makes a chart line up with
a recording "perfectly": nobody estimated anything. It is the principle behind
``teaqu/guitar-pro-youtube-sync``, which this module follows for the API shape
(``/api/meta/{id}`` for the latest revision, then
``/api/video-points/{id}/{revision}/list`` for the timestamps), and for which
video to prefer.

What this module takes is ONLY the timestamps (and, in ``fetch_tab``, the tab).
The recording must be that same YouTube video's audio — Songsterr's own audio
is a different recording and does not match these times — which
``youtube_audio`` fetches, or the user converts; nothing HERE downloads audio.

Honest limits, stated where they bite:

- **Undocumented API.** Songsterr publishes no API; these endpoints are what
  its own site uses. They can change or disappear without notice, and every
  failure here is a clear ``SongsterrError``, never a crash.
- **The times belong to ONE video.** A recording that is not that video's
  audio (a different upload, a trimmed copy) needs its start adjusted, and a
  different edit will drift.
- **Measure N must be measure N.** The times are per measure of Songsterr's
  tab, so the Guitar Pro file has to be that tab (exported from Songsterr, or
  built from it). The parser reports a bar-count mismatch.
"""

from __future__ import annotations

import contextlib
import json
import math
import re
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import requests

from rockforge.domain.errors import IngestionError
from rockforge.i18n import tr
from rockforge.infrastructure._https import network_error_message

BASE_URL = "https://www.songsterr.com"
TIMEOUT_S = 20.0


class SongsterrError(IngestionError):
    """Songsterr could not be reached, or answered in a shape we do not know."""

    def __init__(self, message: str, status: int | None = None,
                 challenge: bool = False, blocked: bool = False,
                 expired: bool = False) -> None:
        super().__init__(message)
        #: The HTTP status when the failure was an HTTP answer (403, 404…).
        self.status = status
        #: Songsterr asked for its "are you a person" check (429).
        self.challenge = challenge
        #: Songsterr refused the program with a 403 that is not one of its
        #: final refusals ("Access declined"): a page in a window may get through.
        self.blocked = blocked
        #: The video points' revision token expired (``X-Sr-Dt: expired``).
        self.expired = expired


@dataclass(frozen=True)
class SongsterrVideo:
    video_id: str
    #: None for Songsterr's default video; otherwise e.g. "alternative",
    #: "backing", "solo", "playthrough".
    feature: str | None
    points: tuple[float, ...]

    @property
    def url(self) -> str:
        return f"https://youtu.be/{self.video_id}"


@dataclass(frozen=True)
class SongsterrSong:
    song_id: int
    revision_id: int
    title: str
    artist: str
    #: Most useful first — the same preference order the reference tool uses.
    videos: tuple[SongsterrVideo, ...]


def parse_song_id(text: str) -> int:
    """The numeric id from a Songsterr link (``…-tab-s23063``) or a bare number."""
    text = text.strip()
    if text.isdigit():
        return int(text)
    # The LAST "-s<digits>" — a slug may contain an earlier one by accident.
    found = re.findall(r"-s(\d+)", text)
    if found:
        return int(found[-1])
    raise SongsterrError(tr(
        "não percebi o link do Songsterr — cola o endereço da música "
        "(termina em -s<número>, ex. …-tab-s23063) ou só o número",
        "could not read the Songsterr link — paste the song's address "
        "(it ends in -s<number>, e.g. …-tab-s23063) or just the number",
    ))


# What Songsterr's API says when it refuses a song, in the user's language.
# It answers JSON with a ``code`` (seen: ERR_UNPUBLISHED on a 403 for a tab
# only its author may view); anything else is shown with its own ``reason``.
# A function, not a table built at import, so it reads the language of the
# request asking.
def _refusal_code(code: str, url: str = "") -> str | None:
    if code == "challenge_required":
        # 429 {"…": "challenge_required"} (2026-12-14, on /api/meta of a
        # published tab): Songsterr wants the "are you a person" check a browser
        # passes by running its page. A program asking its API cannot pass it,
        # and the reference tool has no answer for it either.
        return tr(
            f"o Songsterr pediu uma verificação de que és uma pessoa "
            f"(challenge_required) em {url}, que só o browser consegue passar. "
            "Espera uns minutos e tenta outra vez; se continuar, abre a tab no "
            "Songsterr, exporta o ficheiro Guitar Pro (.gp) e carrega-o aqui",
            f"Songsterr asked for a check that you are a person "
            f"(challenge_required) at {url}, which only a browser can pass. "
            "Wait a few minutes and try again; if it keeps happening, open the "
            "tab on Songsterr, export the Guitar Pro file (.gp) and load it here",
        )
    if code == "ERR_UNPUBLISHED":
        return tr(
            "esta tab do Songsterr não está publicada — só o autor a pode ver. "
            "Usa o link de uma tab publicada da mesma música",
            "this Songsterr tab is not published — only its author can see it. "
            "Use the link of a published tab of the same song",
        )
    return None


def _json_or_none(response: Any) -> Any:
    try:
        return response.json()
    except ValueError:
        return None


def _refusal(response: Any, url: str) -> str:
    body = _json_or_none(response)
    if isinstance(body, dict):
        reason = body.get("reason") or body.get("error")
        for code in (body.get("code"), reason):
            known = _refusal_code(str(code or "").strip(), url)
            if known:
                return known
        if isinstance(reason, str) and reason.strip():
            if response.status_code == 403:
                # Refused in JSON for a reason we have no words of our own for
                # ("Access declined", 2026-11-11, on a tab the user imported
                # before) — also after asking as a browser asks.
                return tr(
                    f"o Songsterr recusou ({response.status_code}): {reason.strip()} "
                    f"— em {url}. Se o endereço abre no teu browser, o Songsterr "
                    "está a recusar pedidos automáticos; tenta mais tarde ou usa o "
                    "ficheiro .gp exportado do Songsterr",
                    f"Songsterr refused ({response.status_code}): {reason.strip()} "
                    f"— at {url}. If the address opens in your browser, Songsterr "
                    "is refusing automated requests; try again later or use the "
                    ".gp file exported from Songsterr",
                )
            return tr(
                f"o Songsterr recusou ({response.status_code}): {reason.strip()}",
                f"Songsterr refused ({response.status_code}): {reason.strip()}",
            )
    if response.status_code == 403:
        # Not Songsterr's API speaking (it answers JSON): a page in front of
        # it that refused the request, even asked as a browser asks.
        return tr(
            f"o Songsterr recusou o pedido do RockForge (403) a {url} — a resposta "
            "não veio da API (que responde em JSON), mas de uma página de proteção "
            "à frente dela. Se o endereço abre no teu browser, o Songsterr está a "
            "recusar pedidos automáticos; tenta mais tarde ou usa o ficheiro .gp "
            "exportado do Songsterr",
            f"Songsterr refused RockForge's request (403) to {url} — the answer did "
            "not come from its API (which answers JSON) but from a protection page "
            "in front of it. If the address opens in your browser, Songsterr is "
            "refusing automated requests; try again later or use the .gp file "
            "exported from Songsterr",
        )
    if response.status_code == 429:
        return tr(
            f"o Songsterr recusou por agora (429, demasiados pedidos) em {url}. "
            "Espera uns minutos e tenta outra vez; se continuar, exporta o "
            "ficheiro .gp no Songsterr e carrega-o aqui",
            f"Songsterr refused for now (429, too many requests) at {url}. "
            "Wait a few minutes and try again; if it keeps happening, export "
            "the .gp file on Songsterr and load it here",
        )
    return tr(
        f"o Songsterr respondeu {response.status_code} a {url}",
        f"Songsterr answered {response.status_code} to {url}",
    )


def _revision(meta: Any) -> int:
    if not isinstance(meta, dict) or "revisionId" not in meta:
        raise SongsterrError(tr(
            "o Songsterr não devolveu a revisão da música (a API mudou?)",
            "Songsterr did not return the song's revision (did the API change?)",
        ))
    try:
        return int(meta["revisionId"])
    except (TypeError, ValueError) as exc:
        raise SongsterrError(tr(
            "revisão da música ilegível (a API mudou?)",
            "unreadable song revision (did the API change?)",
        )) from exc


# How Songsterr's API is asked — what the reference tool sends since its v1.2.4
# (teaqu/guitar-pro-youtube-sync 01c85fd, "Fix Songsterr 429 errors by sending a
# generic client User-Agent", 2026-12-17): requests' default ``python-requests``
# User-Agent is refused with a 403 "Access declined" (2026-11-11, again
# 2026-12-21), and a browser's User-Agent now meets the 429 "are you a person"
# check; a plain client identifier is answered.
CLIENT_HEADERS = {
    "User-Agent": "HTTP-Client/1.0",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
}

# The retry: a browser's headers, which the reference tool sent from 2026-11
# (dfb48c2) until 2026-12-17 — answered then, met with the check since.
BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
}


def _get(url: str, headers: dict[str, str], *, redirects: bool = True) -> Any:
    try:
        if redirects:
            return requests.get(url, timeout=TIMEOUT_S, headers=headers)
        return requests.get(url, timeout=TIMEOUT_S, headers=headers, allow_redirects=False)
    except requests.RequestException as exc:
        raise SongsterrError(network_error_message(exc, "Songsterr")) from exc


#: Songsterr's own refusals that say why for good: asking again changes nothing.
FINAL_REFUSALS = frozenset({"ERR_UNPUBLISHED"})


def _header(response: Any, name: str) -> str:
    headers = getattr(response, "headers", None)
    try:
        return str(headers.get(name) or "") if headers is not None else ""
    except AttributeError:
        return ""


def _is_challenge(response: Any) -> bool:
    if response.status_code != 429:
        return False
    if _header(response, "X-Gate").strip().lower() == "challenge":
        return True
    body = _json_or_none(response)
    return isinstance(body, dict) and "challenge_required" in (
        str(body.get("code") or ""), str(body.get("reason") or ""),
        str(body.get("error") or ""))


def _blocked(response: Any) -> bool:
    """A 403 worth asking again: anything but a refusal of the API's that says
    why for good (a protection page, a JSON "Access declined") — and a 429
    challenge."""
    if response.status_code == 429:
        # A challenge may be aimed at the browser's headers; the plain request
        # costs one more call. Whether it gets through has not been seen.
        return _is_challenge(response)
    body = _json_or_none(response)
    if response.status_code != 403:
        return False
    return not (isinstance(body, dict) and str(body.get("code") or "") in FINAL_REFUSALS)


def _http_get_json(url: str, headers: dict[str, str] | None = None) -> Any:
    """Songsterr's JSON at ``url``: asked with ``CLIENT_HEADERS`` (plus
    ``headers``, e.g. the video points' token), once more with a browser's
    headers when refused; a refusal both ways is raised (``blocked`` or
    ``challenge``) for the Songsterr window to take over."""
    extra = dict(headers or {})
    # With a token Songsterr answers in place; a redirect means it did not take
    # it (the reference tool refuses one too).
    redirects = not extra
    response = _get(url, {**CLIENT_HEADERS, **extra}, redirects=redirects)
    if _blocked(response):
        retry = _get(url, {**BROWSER_HEADERS, **extra}, redirects=redirects)
        if not _blocked(retry):
            response = retry
    if 300 <= response.status_code < 400:
        raise SongsterrError(tr(
            f"o Songsterr redirecionou o pedido a {url} (a API mudou?)",
            f"Songsterr redirected the request to {url} (did the API change?)",
        ), response.status_code)
    if _header(response, "X-Sr-Dt").strip().lower() == "expired":
        raise SongsterrError(tr(
            f"o Songsterr disse que o código da revisão expirou em {url}; "
            "tenta outra vez",
            f"Songsterr said the revision's token expired at {url}; try again",
        ), response.status_code, expired=True)
    if response.status_code >= 400:
        raise SongsterrError(_refusal(response, url), response.status_code,
                             challenge=_is_challenge(response),
                             blocked=response.status_code == 403 and _blocked(response))
    try:
        return response.json()
    except ValueError as exc:
        raise SongsterrError(tr(
            f"resposta do Songsterr ilegível em {url}",
            f"unreadable answer from Songsterr at {url}",
        )) from exc


def _points(raw: Any) -> tuple[float, ...]:
    if not isinstance(raw, list):
        return ()
    out: list[float] = []
    for value in raw:
        try:
            f = float(value)
        except (TypeError, ValueError):
            return ()
        if not math.isfinite(f):
            return ()
        out.append(f)
    return tuple(out)


def _order(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Default video first, then alternatives (worldwide first), then the rest
    — guitar-pro-youtube-sync's ``select_video_entry`` order. Only entries
    Songsterr marks done count once past the default."""

    def rank(e: dict[str, Any]) -> tuple[int, int]:
        feature = e.get("feature")
        if feature is None:
            return (0, 0)
        if feature == "alternative":
            return (1, 0 if e.get("countries") == ["All"] else 1)
        return (2, 0)

    usable = [e for e in entries if e.get("feature") is None or e.get("status") == "done"]
    return sorted(usable, key=rank)


def _token_headers(meta: Any) -> dict[str, str] | None:
    """``X-Sr-Token`` from meta's ``dataToken`` — what Songsterr wants with the
    video points since 2026-12 (the reference tool's 1d45ccc, v1.2.5)."""
    token = meta.get("dataToken") if isinstance(meta, dict) else None
    return {"X-Sr-Token": token} if isinstance(token, str) and token else None


def fetch_song(
    song: str, *, get_json: Callable[..., Any] = _http_get_json
) -> SongsterrSong:
    """Look a song up and return its videos with per-measure timestamps."""
    song_id = parse_song_id(song)
    meta_url = f"{BASE_URL}/api/meta/{song_id}"
    meta = get_json(meta_url)
    for attempt in range(2):
        revision_id = _revision(meta)
        points_url = f"{BASE_URL}/api/video-points/{song_id}/{revision_id}/list"
        token = _token_headers(meta)
        try:
            entries = get_json(points_url, token) if token else get_json(points_url)
            break
        except SongsterrError as exc:
            if not exc.expired or attempt:
                raise
            meta = get_json(meta_url)  # a fresh token, once
    if not isinstance(entries, list):
        raise SongsterrError(tr(
            "o Songsterr não devolveu a lista de vídeos (a API mudou?)",
            "Songsterr did not return the list of videos (did the API change?)",
        ))

    videos: list[SongsterrVideo] = []
    seen: set[tuple[str, str | None]] = set()
    for e in _order([e for e in entries if isinstance(e, dict)]):
        video_id = str(e.get("videoId") or "")
        points = _points(e.get("points"))
        feature = e.get("feature")
        key = (video_id, feature if isinstance(feature, str) else None)
        if not video_id or len(points) < 2 or key in seen:
            continue
        seen.add(key)
        videos.append(SongsterrVideo(video_id=video_id, feature=key[1], points=points))
    if not videos:
        raise SongsterrError(tr(
            "esta música não tem tempos por compasso no Songsterr (nenhum vídeo sincronizado)",
            "this song has no per-bar times on Songsterr (no synced video)",
        ))
    return SongsterrSong(
        song_id=song_id,
        revision_id=revision_id,
        title=str(meta.get("title") or ""),
        artist=str(meta.get("artist") or ""),
        videos=tuple(videos),
    )


# The tab itself — the JSON "parts" Songsterr's own player draws each track
# from. They are served from CloudFront, not www.songsterr.com; these are the
# distributions the player's bundle names (read from guitar-pro-youtube-sync,
# which found them there). A revision with an ``image`` hash uses the first
# list, an older one without it the second; each list is tried in turn because
# a distribution answers 403 for revisions it does not hold. If Songsterr moves
# them, every attempt fails and the error says so — nothing is guessed.
_PART_CDNS = ("dqsljvtekg760", "d34shlm8p2ums2", "d3cqchs6g3b5ew")
_PART_CDNS_STAGE = ("d3d3l6a6rcgkaf",)
_PART_CDNS_LEGACY = ("d3rrfvx08uyjp1", "dodkcbujl0ebx", "dj1usja78sinh")


@dataclass(frozen=True)
class SongsterrTab:
    song_id: int
    revision_id: int
    title: str
    artist: str
    #: One JSON part per track, in Songsterr's order; None for a track that
    #: could not be fetched (named in ``missing``).
    parts: tuple[dict[str, Any], ...]
    missing: tuple[str, ...]


def part_urls(song_id: int, revision_id: int, image: str | None, index: int) -> list[str]:
    """Every address a track's part may be at, in the order to try them.

    With an ``image`` both distributions are tried, the one its suffix points at
    first: a part is not always where the suffix says (GitHub issue #26 — the
    reporter's exporter, which tries both, got every part where only the bass
    came here, so the song took the bass's tempo map)."""
    if image:
        stage = image.endswith("-stage")
        cdns = (_PART_CDNS_STAGE + _PART_CDNS) if stage else (_PART_CDNS + _PART_CDNS_STAGE)
        return [f"https://{c}.cloudfront.net/{song_id}/{revision_id}/{image}/{index}.json"
                for c in cdns]
    return [f"https://{c}.cloudfront.net/part/{revision_id}/{index}" for c in _PART_CDNS_LEGACY]


def _part_id(info: Any, index: int) -> int:
    """The number a track's part is stored under: the meta's ``partId`` when it
    gives one (the reporter's exporter fetches by it), else the track's place."""
    pid = info.get("partId") if isinstance(info, dict) else None
    return pid if isinstance(pid, int) and not isinstance(pid, bool) and pid >= 0 else index


def fetch_tab(
    song: str, *, get_json: Callable[..., Any] = _http_get_json
) -> SongsterrTab:
    """The tab of a Songsterr song — every track's part, for writing a GP file."""
    song_id = parse_song_id(song)
    meta = get_json(f"{BASE_URL}/api/meta/{song_id}")
    revision_id = _revision(meta)
    tracks = meta.get("tracks")
    if not isinstance(tracks, list) or not tracks:
        raise SongsterrError(tr(
            "o Songsterr não devolveu as pistas da música (a API mudou?)",
            "Songsterr did not return the song's tracks (did the API change?)",
        ))
    image = meta.get("image") if isinstance(meta.get("image"), str) else None

    parts: list[dict[str, Any]] = []
    missing: list[str] = []
    for index, info in enumerate(tracks):
        fallback = tr(f"Pista {index + 1}", f"Track {index + 1}")
        name = str(info.get("name") or info.get("instrument") or fallback) \
            if isinstance(info, dict) else fallback
        part: dict[str, Any] | None = None
        for url in part_urls(song_id, revision_id, image, _part_id(info, index)):
            try:
                got = get_json(url)
            except SongsterrError as exc:
                if exc.status in (403, 404):
                    continue  # not on this distribution — try the next one
                raise
            if isinstance(got, dict):
                part = got
                break
        if part is None:
            missing.append(name)
            continue
        part.setdefault("name", name)
        if isinstance(info, dict):
            for key in ("instrument", "instrumentId", "tuning", "strings"):
                if key in info:
                    part.setdefault(key, info[key])
        parts.append(part)
    if not parts:
        raise SongsterrError(tr(
            "não consegui descarregar nenhuma pista desta tab — o Songsterr pode ter "
            "mudado onde as guarda",
            "could not download any track of this tab — Songsterr may have "
            "changed where it keeps them",
        ))
    return SongsterrTab(
        song_id=song_id,
        revision_id=revision_id,
        title=str(meta.get("title") or ""),
        artist=str(meta.get("artist") or ""),
        parts=tuple(parts),
        missing=tuple(missing),
    )


# --- when Songsterr asks for its check: the Songsterr window -----------------


class _PageAnswer:
    """What the page's ``fetch`` answered, shaped like a requests response."""

    def __init__(self, status: int, text: str) -> None:
        self.status_code = status
        self.text = text

    def json(self) -> Any:
        return json.loads(self.text)


def _page_for(song: str) -> str:
    """The user's own link when it is on songsterr.com, else the home page."""
    text = song.strip()
    if re.match(r"^https://(www\.)?songsterr\.com/", text):
        return text
    return f"{BASE_URL}/"


@contextlib.contextmanager
def asked_through_a_browser_when_challenged(
    song: str, *, open_session: Callable[[str], Any] | None = None,
) -> Iterator[Callable[[str], Any]]:
    """A ``get_json`` for ``fetch_tab``/``fetch_song``: asked as usual until
    Songsterr answers its check or refuses the program (a non-final 403);
    then a Songsterr window opens (``songsterr_browser``), the user passes the
    check there, and the rest is
    asked by that page. Without a window to open, the check's own message."""
    from rockforge.infrastructure import songsterr_browser as sb

    session: Any = None

    def through_page(url: str, headers: dict[str, str] | None) -> Any:
        answer = session.fetch(url, headers) if headers else session.fetch(url)
        if "status" not in answer:
            # The page could not ask (a part distribution's CORS): as usual.
            return _http_get_json(url, headers)
        page = _PageAnswer(answer["status"], answer["text"])
        if page.status_code >= 400:
            raise SongsterrError(_refusal(page, url), page.status_code,
                                 challenge=_is_challenge(page))
        try:
            return page.json()
        except ValueError as exc:
            raise SongsterrError(tr(
                f"resposta do Songsterr ilegível em {url}",
                f"unreadable answer from Songsterr at {url}",
            )) from exc

    def get_json(url: str, headers: dict[str, str] | None = None) -> Any:
        nonlocal session
        if session is not None:
            return through_page(url, headers)
        try:
            return _http_get_json(url, headers)
        except SongsterrError as exc:
            # The check (429) or a refusal of programs (a 403 "Access declined",
            # 2026-12-21, refused both ways) by Songsterr itself: a Songsterr
            # page in a window may get through where no program does. A part
            # distribution's 403 is only "not here" (fetch_tab tries the next).
            on_songsterr = url.startswith(BASE_URL + "/")
            if not (exc.challenge or (exc.blocked and on_songsterr)):
                raise
            opener = open_session or _open_window
            if open_session is None and not sb.available():
                raise
            try:
                session = opener(_page_for(song))
                first = sb.wait_until_passed(session, url, headers)
            except sb.BrowserClosed as closed:
                raise SongsterrError(tr(
                    "a janela do Songsterr fechou antes de a verificação passar "
                    f"({closed}). {exc}",
                    "the Songsterr window closed before the check passed "
                    f"({closed}). {exc}",
                ), exc.status, challenge=True) from exc
            page = _PageAnswer(first["status"], first["text"])
            if page.status_code >= 400:
                raise SongsterrError(_refusal(page, url), page.status_code) from exc
            return page.json()

    try:
        yield get_json
    finally:
        if session is not None:
            session.close()


def _open_window(page: str) -> Any:
    from rockforge.config import settings
    from rockforge.infrastructure import songsterr_browser as sb

    return sb.BrowserSession.open(
        page,
        tr("Songsterr — faz a verificação; o RockForge continua sozinho",
           "Songsterr — pass the check; RockForge carries on by itself"),
        Path(settings.work_dir) / "songsterr_browser",
    )

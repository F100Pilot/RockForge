"""Lyrics from a YouTube video's subtitles, fetched with yt-dlp.

A song's video often carries its lyrics as subtitles: written by people
(``subtitles``) or YouTube's automatic captions (``automatic_captions``, the
original language marked ``-orig``), which time every word. This finds videos
by the song's name and reads one video's subtitles into the editor's rows.

Same rules as ``youtube_audio``: yt-dlp is the optional ``[youtube]`` extra,
run as a subprocess with no stdin, only an 11-character id (or a search text
after ``ytsearch``) goes in, and the files read back are only ours, in a folder
made for this request. Never run against YouTube from here (the sandbox blocks
it) — tested with a fake runner and invented subtitle files.
"""

from __future__ import annotations

import html
import json
import re
import subprocess
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from rockforge.i18n import tr
from rockforge.infrastructure.youtube_audio import (
    VIDEO_ID,
    YouTubeAudioError,
    YtDlpMissingError,
    classify_failure,
    js_runtime_args,
    ytdlp_command,
)

RUN_TIMEOUT_S = 90
SEARCH_RESULTS = 6
MAX_QUERY = 200
MAX_WORD_S = 4.0
LINE_SPREAD_MAX_S = 8.0  # a line with no word times spreads over this at most

_TIMESTAMP = re.compile(r"(\d+):(\d\d):(\d\d)[.,](\d{3})|(\d+):(\d\d)[.,](\d{3})")
_CUE = re.compile(r"^\s*(\S+)\s+-->\s+(\S+)")
_WORD_TAG = re.compile(r"<(\d+:\d\d:\d\d\.\d{3}|\d+:\d\d\.\d{3})>")
_ANY_TAG = re.compile(r"</?[^>]+>")
# Captions for what is not sung: [Music], [Applause], ♪ marks.
_NOT_SUNG = re.compile(r"\[[^\]]*\]|\([^)]*(music|música|applause|aplausos)[^)]*\)|[♪♫]",
                       re.IGNORECASE)


class NoSubtitlesError(YouTubeAudioError):
    """The video has no subtitles to read."""


@dataclass(frozen=True)
class Video:
    id: str
    title: str
    channel: str
    duration: float | None


@dataclass(frozen=True)
class Subtitles:
    events: list[dict[str, Any]]  # the editor's rows: {time, length, lyric}
    kind: str  # "manual" | "auto"
    language: str


def _seconds(stamp: str) -> float | None:
    m = _TIMESTAMP.fullmatch(stamp.strip())
    if not m:
        return None
    if m.group(1) is not None:
        h, mi, s, ms = (int(g) for g in m.group(1, 2, 3, 4))
    else:
        h, (mi, s, ms) = 0, (int(g) for g in m.group(5, 6, 7))
    return h * 3600 + mi * 60 + s + ms / 1000


def _clean(text: str) -> str:
    text = html.unescape(_ANY_TAG.sub("", text))
    return " ".join(_NOT_SUNG.sub(" ", text).split())


def parse_vtt(text: str) -> list[dict[str, Any]]:
    """WebVTT → sung lines ``{time, text, words: [(time, word)]}``.

    YouTube's automatic captions roll: each cue repeats the line before and
    types the new one with a ``<time>`` before each word, with 10 ms cues in
    between that only repeat. Of such a cue only its LAST line is new, and a
    line equal to the one just kept is a repeat. Captions written by people are
    one line per cue (their lines joined)."""
    lines: list[dict[str, Any]] = []
    # Only an EMPTY line ends a cue: YouTube's automatic captions put a line
    # holding one space between a cue's time and its words.
    blocks = re.split(r"\r?\n\r?\n", text.replace("\ufeff", ""))
    for block in blocks:
        rows = block.splitlines()
        at = next((i for i, r in enumerate(rows) if _CUE.match(r)), None)
        if at is None:
            continue
        m = _CUE.match(rows[at])
        assert m is not None
        start = _seconds(m.group(1))
        if start is None:
            continue
        body = [r for r in rows[at + 1:] if r.strip()]
        if not body:
            continue
        rolling = any(_WORD_TAG.search(r) for r in body)
        repeat = len(body) > 1 and _is_rolling_repeat(body, lines)
        raw = body[-1] if rolling or repeat else " ".join(body)
        cleaned = _clean(raw)
        if not cleaned or (lines and lines[-1]["text"] == cleaned):
            continue
        lines.append({"time": start, "text": cleaned, "words": _word_times(raw, start)})
    return lines


def _is_rolling_repeat(body: list[str], kept: list[dict[str, Any]]) -> bool:
    """A two-line cue whose first line is the line just kept (YouTube's rolling
    captions after the word tags are gone): only its last line is new."""
    return bool(kept) and _clean(body[0]) == kept[-1]["text"]


def _word_times(raw: str, start: float) -> list[tuple[float, str]]:
    """Each word with its time, when the line carries ``<time>`` tags."""
    if not _WORD_TAG.search(raw):
        return []
    out: list[tuple[float, str]] = []
    t = start
    for piece in _WORD_TAG.split(raw):
        stamp = _seconds(piece)
        if stamp is not None:
            t = stamp
            continue
        for word in _clean(piece).split():
            out.append((t, word))
    return out


def lines_to_events(lines: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The editor's rows: each word at its own time when the captions time it,
    else a line's words spread up to the next line (``LINE_SPREAD_MAX_S`` at
    most); the last word of each line ends it (``+``)."""
    events: list[dict[str, Any]] = []
    for i, line in enumerate(lines):
        nxt = lines[i + 1]["time"] if i + 1 < len(lines) else line["time"] + LINE_SPREAD_MAX_S
        end = min(nxt, line["time"] + LINE_SPREAD_MAX_S)
        words: list[tuple[float, str]] = list(line.get("words") or [])
        if not words:
            ws = line["text"].split()
            step = max(0.1, (end - line["time"]) / max(1, len(ws)))
            words = [(line["time"] + k * step, w) for k, w in enumerate(ws)]
        row: list[dict[str, Any]] = []
        for k, (t, w) in enumerate(words):
            until = words[k + 1][0] if k + 1 < len(words) else max(end, t + 0.1)
            length = min(MAX_WORD_S, max(0.1, until - t))
            row.append({"time": round(t, 3), "length": round(length, 3), "lyric": w})
        if row:
            row[-1]["lyric"] = f"{row[-1]['lyric']}+"
            events.extend(row)
    return events


def _run(args: list[str], run: Callable[..., Any]) -> str:
    try:
        proc = run(args, capture_output=True, text=True, encoding="utf-8", errors="replace",
                   stdin=subprocess.DEVNULL, timeout=RUN_TIMEOUT_S)
    except subprocess.TimeoutExpired as exc:
        raise YouTubeAudioError(tr("o YouTube demorou demasiado a responder",
                                   "YouTube took too long to answer")) from exc
    except OSError as exc:
        raise YtDlpMissingError(tr(f"não consegui executar o yt-dlp ({exc})",
                                   f"could not run yt-dlp ({exc})")) from exc
    if proc.returncode != 0:
        raise classify_failure(proc.stderr or "", proc.returncode)
    return str(proc.stdout or "")


def _base(command: list[str] | None) -> list[str]:
    base = command if command is not None else ytdlp_command()
    if base is None:
        raise YtDlpMissingError(tr(
            "o yt-dlp não está instalado — instala com pip install -U \"yt-dlp[default]\" "
            "(ou pip install -e \".[youtube]\") e tenta de novo",
            "yt-dlp is not installed — install it with pip install -U \"yt-dlp[default]\" "
            "(or pip install -e \".[youtube]\") and try again",
        ))
    return [*base, "--no-playlist", "--no-progress", *js_runtime_args()]


def search(query: str, *, command: list[str] | None = None,
           run: Callable[..., Any] = subprocess.run) -> list[Video]:
    """Videos for a search text, as YouTube ranks them (no download)."""
    query = " ".join(query.split())[:MAX_QUERY]
    if not query:
        return []
    args = [*_base(command), "--flat-playlist", "-J",
            f"ytsearch{SEARCH_RESULTS}:{query}"]
    data = json.loads(_run(args, run) or "{}")
    out: list[Video] = []
    for e in data.get("entries") or []:
        vid = str(e.get("id") or "")
        if not VIDEO_ID.match(vid):
            continue
        dur = e.get("duration")
        out.append(Video(vid, str(e.get("title") or ""),
                         str(e.get("channel") or e.get("uploader") or ""),
                         float(dur) if isinstance(dur, (int, float)) else None))
    return out


def pick_track(info: dict[str, Any], language: str = "") -> tuple[str, str] | None:
    """Which subtitles to read: ``(kind, language key)``.

    Written by people first (in ``language`` when given, else the first),
    then the automatic captions of the video's own language (``-orig``), else
    those in ``language``; never a machine translation into another language."""
    manual = {k: v for k, v in (info.get("subtitles") or {}).items() if k != "live_chat" and v}
    if manual:
        keys = sorted(manual)
        if language:
            match = [k for k in keys if k == language or k.startswith(language + "-")]
            if match:
                return "manual", match[0]
        else:
            return "manual", keys[0]
    auto = info.get("automatic_captions") or {}
    orig = [k for k in auto if k.endswith("-orig")]
    if orig and (not language or orig[0].startswith(language)):
        return "auto", orig[0]
    if language and language in auto:
        return "auto", language
    if orig:
        return "auto", orig[0]
    if manual:  # a language was asked for that only people's captions miss
        return "manual", sorted(manual)[0]
    return None


def fetch(video_id: str, language: str = "", *, command: list[str] | None = None,
          run: Callable[..., Any] = subprocess.run) -> Subtitles:
    """A video's subtitles as the editor's rows."""
    if not VIDEO_ID.match(video_id):
        raise YouTubeAudioError(tr("identificador de vídeo do YouTube inválido",
                                   "invalid YouTube video id"))
    base = _base(command)
    url = f"https://youtu.be/{video_id}"
    info = json.loads(_run([*base, "--skip-download", "-J", url], run) or "{}")
    track = pick_track(info, language)
    if track is None:
        raise NoSubtitlesError(tr("este vídeo não tem legendas",
                                  "this video has no subtitles"))
    kind, key = track
    with tempfile.TemporaryDirectory(prefix="rf-subs-") as tmp:
        folder = Path(tmp)
        _run([*base, "--skip-download",
              "--write-subs" if kind == "manual" else "--write-auto-subs",
              "--sub-langs", key, "--sub-format", "vtt",
              "-o", str(folder / "subs.%(ext)s"), url], run)
        files = [f for f in sorted(folder.glob("subs*.vtt")) if f.parent == folder]
        if not files:
            raise NoSubtitlesError(tr("o yt-dlp não entregou as legendas",
                                      "yt-dlp did not deliver the subtitles"))
        text = files[0].read_text(encoding="utf-8", errors="replace")
    events = lines_to_events(parse_vtt(text))
    if not events:
        raise NoSubtitlesError(tr("as legendas deste vídeo não têm letra",
                                  "this video's subtitles hold no lyrics"))
    return Subtitles(events, kind, key.removesuffix("-orig"))

"""Lyrics from a YouTube video's subtitles — invented VTT and a fake yt-dlp."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from rockforge.infrastructure import youtube_lyrics as yl

MANUAL = """WEBVTT
Kind: captions
Language: en

00:00:01.000 --> 00:00:03.000
[Music]

00:00:12.500 --> 00:00:15.000
I walk alone
through the city

00:00:15.000 --> 00:00:18.000
♪ under the lights &amp; rain ♪
"""

# YouTube's automatic captions: each cue repeats the line before and types the
# new one word by word; the 10 ms cues only repeat.
AUTO = """WEBVTT
Kind: captions
Language: en

00:00:10.000 --> 00:00:12.000 align:start position:0%
 
hello<00:00:10.400><c> my</c><00:00:10.900><c> friend</c>

00:00:12.000 --> 00:00:12.010 align:start position:0%
hello my friend


00:00:12.010 --> 00:00:14.000 align:start position:0%
hello my friend
good<00:00:12.600><c> night</c>

00:00:14.000 --> 00:00:14.010 align:start position:0%
good night

"""


def test_written_subtitles_become_one_line_per_cue_without_what_is_not_sung() -> None:
    lines = yl.parse_vtt(MANUAL)
    assert [(ln["time"], ln["text"]) for ln in lines] == [
        (12.5, "I walk alone through the city"),
        (15.0, "under the lights & rain"),
    ]


def test_automatic_captions_keep_each_new_line_once_with_its_word_times() -> None:
    lines = yl.parse_vtt(AUTO)
    assert [ln["text"] for ln in lines] == ["hello my friend", "good night"]
    assert lines[0]["words"] == [(10.0, "hello"), (10.4, "my"), (10.9, "friend")]
    events = yl.lines_to_events(lines)
    assert [(e["time"], e["lyric"]) for e in events] == [
        (10.0, "hello"), (10.4, "my"), (10.9, "friend+"), (12.01, "good"), (12.6, "night+")]
    assert events[2]["length"] == pytest.approx(1.11)


def test_a_line_without_word_times_spreads_up_to_the_next_line() -> None:
    events = yl.lines_to_events([{"time": 1.0, "text": "a b", "words": []},
                                 {"time": 3.0, "text": "c", "words": []}])
    assert [(e["time"], e["lyric"]) for e in events] == [(1.0, "a"), (2.0, "b+"), (3.0, "c+")]


def test_people_s_subtitles_first_then_the_videos_own_automatic_ones() -> None:
    info = {"subtitles": {"live_chat": [{}], "pt": [{}], "en": [{}]},
            "automatic_captions": {"en-orig": [{}], "en": [{}], "fr": [{}]}}
    assert yl.pick_track(info) == ("manual", "en")
    assert yl.pick_track(info, "pt") == ("manual", "pt")
    auto = {"automatic_captions": {"en-orig": [{}], "en": [{}], "pt": [{}]}}
    assert yl.pick_track(auto) == ("auto", "en-orig")
    assert yl.pick_track(auto, "pt") == ("auto", "pt")  # never "en" read as Portuguese
    assert yl.pick_track({"automatic_captions": {}}) is None


def _fake_ytdlp(info: dict, vtt: str | None):
    calls: list[list[str]] = []

    def run(args, **kwargs):  # type: ignore[no-untyped-def]
        calls.append(list(args))
        assert kwargs["stdin"] is not None
        if "-J" in args:
            return SimpleNamespace(returncode=0, stdout=json.dumps(info), stderr="")
        out = Path(args[args.index("-o") + 1]).parent
        if vtt is not None:
            (out / "subs.en.vtt").write_text(vtt, encoding="utf-8")
        return SimpleNamespace(returncode=0, stdout="", stderr="")

    return calls, run


def test_a_videos_subtitles_are_fetched_by_its_id_only() -> None:
    calls, run = _fake_ytdlp({"automatic_captions": {"en-orig": [{}]}}, AUTO)
    subs = yl.fetch("dQw4w9WgXcQ", command=["yt-dlp"], run=run)
    assert subs.kind == "auto" and subs.language == "en"
    assert subs.events[0]["lyric"] == "hello"
    download = calls[1]
    assert "--write-auto-subs" in download
    assert download[download.index("--sub-langs") + 1] == "en-orig"
    assert download[-1] == "https://youtu.be/dQw4w9WgXcQ"
    with pytest.raises(yl.YouTubeAudioError):
        yl.fetch("not an id", command=["yt-dlp"], run=run)


def test_a_video_with_no_subtitles_says_so() -> None:
    _calls, run = _fake_ytdlp({"subtitles": {}, "automatic_captions": {}}, None)
    with pytest.raises(yl.NoSubtitlesError):
        yl.fetch("dQw4w9WgXcQ", command=["yt-dlp"], run=run)
    music_only = "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n[Music]\n"
    _calls, run = _fake_ytdlp({"subtitles": {"en": [{}]}}, music_only)
    with pytest.raises(yl.NoSubtitlesError):
        yl.fetch("dQw4w9WgXcQ", command=["yt-dlp"], run=run)


def test_a_search_lists_the_videos_youtube_finds() -> None:
    found = {"entries": [
        {"id": "dQw4w9WgXcQ", "title": "Song (Lyrics)", "channel": "Band", "duration": 213},
        {"id": "bad", "title": "not a video"},
    ]}
    calls, run = _fake_ytdlp(found, None)
    videos = yl.search("  Band   Song lyrics ", command=["yt-dlp"], run=run)
    assert videos == [yl.Video("dQw4w9WgXcQ", "Song (Lyrics)", "Band", 213.0)]
    assert calls[0][-1] == f"ytsearch{yl.SEARCH_RESULTS}:Band Song lyrics"
    assert yl.search("   ", command=["yt-dlp"], run=run) == []


def test_without_yt_dlp_it_says_how_to_install_it(monkeypatch) -> None:
    monkeypatch.setattr(yl, "ytdlp_command", lambda: None)
    with pytest.raises(yl.YtDlpMissingError):
        yl.search("x")

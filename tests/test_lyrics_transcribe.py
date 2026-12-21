"""WhisperX adapter unit tests — pure mapping/gating logic, no model needed."""

from __future__ import annotations

import pytest

from rockforge.infrastructure.lyrics.whisperx_adapter import segments_to_vocal_events


def seg(words: list[dict], **extra: object) -> dict:
    return {"words": words, **extra}


def test_words_become_events_with_line_break_suffix() -> None:
    events = segments_to_vocal_events(
        [
            seg([
                {"word": "Hello", "start": 1.0, "end": 1.4, "score": 0.9},
                {"word": "world", "start": 1.5, "end": 1.9, "score": 0.8},
            ]),
            seg([{"word": "again", "start": 3.0, "end": 3.3, "score": 0.9}]),
        ]
    )
    assert [e.lyric for e in events] == ["Hello", "world+", "again+"]
    assert events[0].time == 1.0
    assert events[0].length == pytest.approx(0.4)


def test_low_confidence_words_are_dropped() -> None:
    events = segments_to_vocal_events(
        [
            seg([
                {"word": "real", "start": 1.0, "end": 1.2, "score": 0.9},
                {"word": "hallucinated", "start": 1.3, "end": 1.5, "score": 0.1},
            ])
        ],
        min_word_score=0.35,
    )
    assert [e.lyric for e in events] == ["real+"]


def test_words_without_timestamps_are_dropped() -> None:
    events = segments_to_vocal_events(
        [seg([{"word": "ghost", "start": None, "score": 0.9}])]
    )
    assert events == []


def test_empty_segments_yield_no_events() -> None:
    assert segments_to_vocal_events([]) == []
    assert segments_to_vocal_events([seg([])]) == []


def test_length_is_capped_and_has_floor() -> None:
    events = segments_to_vocal_events(
        [
            seg([
                {"word": "loong", "start": 0.0, "end": 30.0, "score": 0.9},
                {"word": "blip", "start": 31.0, "end": 31.001, "score": 0.9},
            ])
        ]
    )
    assert events[0].length == pytest.approx(4.0)  # MAX_WORD_LENGTH_S cap
    assert events[1].length == pytest.approx(0.1)  # floor


def test_long_segment_is_split_into_lines_by_word_cap() -> None:
    """A long, gapless segment must not scroll as one wall of text — it breaks
    every LINE_MAX_WORDS words."""
    words = [
        {"word": f"w{i}", "start": float(i) * 0.3, "end": float(i) * 0.3 + 0.2, "score": 0.9}
        for i in range(16)
    ]
    events = segments_to_vocal_events([seg(words)])
    breaks = [i for i, e in enumerate(events) if e.lyric.endswith("+")]
    # 16 words, cap 7 → line breaks after words 7, 14, and the final word (16).
    assert breaks == [6, 13, 15]


def test_segment_breaks_on_a_sung_pause() -> None:
    """A gap between words (a sung pause) ends a line even under the word cap."""
    events = segments_to_vocal_events(
        [
            seg([
                {"word": "stay", "start": 1.0, "end": 1.3, "score": 0.9},
                {"word": "with", "start": 1.4, "end": 1.6, "score": 0.9},
                # 1.5s gap here → line break after "me"
                {"word": "me", "start": 1.7, "end": 2.0, "score": 0.9},
                {"word": "tonight", "start": 3.5, "end": 3.9, "score": 0.9},
            ])
        ]
    )
    assert [e.lyric for e in events] == ["stay", "with", "me+", "tonight+"]


def test_add_cuda_dll_dirs_is_noop_off_windows(monkeypatch) -> None:
    """The CUDA DLL-path shim (which lets ctranslate2 find cuDNN 9 in torch/lib
    on Windows) must be a safe no-op on non-Windows so CI/Linux is unaffected."""
    from rockforge.infrastructure.lyrics import _whisperx_runner as runner

    monkeypatch.setattr(runner.sys, "platform", "linux")
    assert runner._add_cuda_dll_dirs() == []


def test_rms_gate_rejects_silence(tmp_path) -> None:
    np = pytest.importorskip("numpy")
    sf = pytest.importorskip("soundfile")
    from rockforge.infrastructure.lyrics.whisperx_adapter import vocals_has_signal

    sr = 22050
    silent = tmp_path / "silent.wav"
    sf.write(silent, np.zeros(sr, dtype="float32"), sr)
    assert not vocals_has_signal(silent)

    loud = tmp_path / "loud.wav"
    t = np.linspace(0, 1, sr, dtype="float32")
    sf.write(loud, (0.5 * np.sin(2 * np.pi * 220 * t)).astype("float32"), sr)
    assert vocals_has_signal(loud)


def test_known_lines_are_aligned_in_windows_around_their_timestamps() -> None:
    from rockforge.infrastructure.lyrics.whisperx_adapter import (
        ALIGN_LAST_LINE_S,
        ALIGN_MARGIN_S,
        alignment_segments,
    )

    segs = alignment_segments(
        [{"time": 20.0, "text": "second line"}, {"time": 10.0, "text": "first line"},
         {"time": 30.0, "text": "  "}],
        duration=40.0,
    )
    assert segs == [
        {"start": 10.0 - ALIGN_MARGIN_S, "end": 20.0 + ALIGN_MARGIN_S, "text": "first line"},
        {"start": 20.0 - ALIGN_MARGIN_S,
         "end": min(40.0, 20.0 + ALIGN_LAST_LINE_S + ALIGN_MARGIN_S), "text": "second line"},
    ]


def test_plain_lyrics_are_aligned_over_the_whole_recording() -> None:
    from rockforge.infrastructure.lyrics.whisperx_adapter import alignment_segments

    segs = alignment_segments(
        [{"time": None, "text": "hello darkness"}, {"time": None, "text": "my old friend"}], 180.0)
    assert segs == [{"start": 0.0, "end": 180.0, "text": "hello darkness my old friend"}]
    assert alignment_segments([], 180.0) == []


def test_aligned_known_lyrics_keep_every_word_and_their_lines() -> None:
    from rockforge.infrastructure.lyrics.whisperx_adapter import aligned_lines_to_events

    events = aligned_lines_to_events([
        {"start": 9.0, "words": [
            {"word": "hello", "start": 10.0, "end": 10.4, "score": 0.1},  # low score: kept
            {"word": "99"},                                             # unplaceable: kept
            {"word": "friends", "start": 11.0, "end": 11.5},
        ]},
        {"start": 12.0, "words": [{"word": "again", "start": 12.2, "end": 12.8}]},
    ], one_line_per_segment=True)
    assert [(e.lyric, round(e.time, 2)) for e in events] == [
        ("hello", 10.0), ("99", 10.4), ("friends+", 11.0), ("again+", 12.2)]


def test_the_cudnn_folders_go_first_in_path_and_cudnn_8_is_reported(tmp_path) -> None:
    """cudnn64_8.dll loads its parts with a plain LoadLibrary, which reads PATH and
    not the add_dll_directory folders (the user's log: "Could not locate
    cudnn_ops_infer64_8.dll" with the wheel in place), so the folders go in PATH too."""
    import os

    from rockforge.infrastructure.lyrics import _whisperx_runner as runner

    sep = os.pathsep
    assert runner.prepend_path(["a", "b"], sep.join(["c", "a", "", "d"])) == sep.join(
        ["a", "b", "c", "d"])
    assert runner.prepend_path([], "c") == "c"
    cudnn = tmp_path / "cudnn" / "bin"
    cudnn.mkdir(parents=True)
    assert "not found" in runner.cudnn8_report([str(cudnn)])
    (cudnn / "cudnn_ops_infer64_8.dll").write_bytes(b"")
    assert runner.cudnn8_report([str(tmp_path), str(cudnn)]) == f"cuDNN 8: {cudnn}"


def test_on_windows_the_cudnn_folder_is_added_both_ways(tmp_path, monkeypatch) -> None:
    import importlib.util
    import os
    from types import SimpleNamespace

    from rockforge.infrastructure.lyrics import _whisperx_runner as runner

    (tmp_path / "nvidia" / "cudnn" / "bin").mkdir(parents=True)
    added: list[str] = []
    monkeypatch.setattr(runner.sys, "platform", "win32")
    monkeypatch.setattr(os, "add_dll_directory", added.append, raising=False)
    monkeypatch.setenv("PATH", "C:/other")
    real = importlib.util.find_spec

    def fake(name: str, *a: object) -> object:
        if name == "nvidia.cudnn":
            return SimpleNamespace(submodule_search_locations=[str(tmp_path / "nvidia" / "cudnn")])
        if name in ("torch", "nvidia.cublas"):
            return None
        return real(name, *a)

    monkeypatch.setattr(importlib.util, "find_spec", fake)
    want = str(tmp_path / "nvidia" / "cudnn" / "bin")
    assert runner._add_cuda_dll_dirs() == [want] and added == [want]
    assert os.environ["PATH"].split(os.pathsep)[0] == want


def test_the_language_is_guessed_on_the_loudest_30_seconds() -> None:
    """The user's song came out "nn": Whisper guessed on the first 30 s of the
    vocal stem, an instrumental intro."""
    from rockforge.infrastructure.lyrics import _whisperx_runner as runner

    intro = [0.0] * 40
    singing = [1.0] * 30
    assert runner.loudest_window_start(intro + singing + [0.1] * 20) == 40
    assert runner.loudest_window_start([1.0] * 10) == 0
    assert runner.loudest_window_start([0.0] * 5 + [2.0] + [0.0] * 60, window=3) == 3


def _fake_whisperx_module(monkeypatch, *, align_error: Exception | None = None):
    import sys
    from types import SimpleNamespace

    seen: dict = {}

    class Model:
        def detect_language(self, audio):  # type: ignore[no-untyped-def]
            seen["detected_on"] = audio
            return "en"

        def transcribe(self, audio, batch_size, language):  # type: ignore[no-untyped-def]
            seen["language"] = language
            return {"language": language,
                    "segments": [{"start": 10.0, "end": 12.0, "text": "hello there"}]}

    def load_align_model(language_code, device):  # type: ignore[no-untyped-def]
        if align_error is not None:
            raise align_error
        return ("model", "meta")

    def align(segments, model, meta, audio, device):  # type: ignore[no-untyped-def]
        return {"segments": [{"words": [{"word": "hello", "start": 10.0, "end": 10.4},
                                        {"word": "there", "start": 10.5, "end": 11.0}]}]}

    fake = SimpleNamespace(load_model=lambda *a, **k: Model(), load_audio=lambda p: "AUDIO",
                           load_align_model=load_align_model, align=align)
    monkeypatch.setitem(sys.modules, "whisperx", fake)
    return seen


def test_the_guess_is_made_on_the_loudest_slice_unless_a_language_is_chosen(monkeypatch) -> None:
    from rockforge.infrastructure.lyrics import _whisperx_runner as runner

    seen = _fake_whisperx_module(monkeypatch)
    monkeypatch.setattr(runner, "vocals_has_signal", lambda *a: True)
    monkeypatch.setattr(runner, "_loudest_slice", lambda audio: "LOUDEST")
    events = runner.transcribe("v.wav", "small", "cpu")
    assert seen["detected_on"] == "LOUDEST" and seen["language"] == "en"
    assert [e["lyric"] for e in events] == ["hello", "there+"]

    seen.clear()
    runner.transcribe("v.wav", "small", "cpu", language="pt")
    assert "detected_on" not in seen and seen["language"] == "pt"


def test_a_language_without_an_alignment_model_still_gives_the_words(monkeypatch) -> None:
    from rockforge.infrastructure.lyrics import _whisperx_runner as runner

    _fake_whisperx_module(monkeypatch, align_error=ValueError('align_model "x" could not be found'))
    monkeypatch.setattr(runner, "vocals_has_signal", lambda *a: True)
    monkeypatch.setattr(runner, "_loudest_slice", lambda audio: audio)
    events = runner.transcribe("v.wav", "small", "cpu")
    assert [(e["time"], e["lyric"]) for e in events] == [(10.0, "hello"), (11.0, "there+")]

    _fake_whisperx_module(monkeypatch, align_error=RuntimeError("CUDA error: out of memory"))
    with pytest.raises(RuntimeError):
        runner.transcribe("v.wav", "small", "cuda")


def test_known_lines_with_no_alignment_model_keep_their_own_times() -> None:
    from rockforge.infrastructure.lyrics import _whisperx_runner as runner

    segs = runner.known_line_segments(
        [{"time": 20.0, "text": "b c"}, {"time": 5.0, "text": "a"}], duration=60.0)
    assert segs == [{"start": 5.0, "end": 17.0, "text": "a"},
                    {"start": 20.0, "end": 32.0, "text": "b c"}]
    events = runner.unaligned_segments_to_events(segs)
    assert [(e["time"], e["lyric"]) for e in events] == [(5.0, "a+"), (20.0, "b"), (26.0, "c+")]


def test_a_failure_that_is_not_the_gpus_exits_with_its_own_code(monkeypatch, tmp_path) -> None:
    """The worker retries a GPU crash on another compute type and on the CPU; a
    language with no alignment model would only fail again, so it says so."""
    import sys

    from rockforge.infrastructure.lyrics import _whisperx_runner as runner

    def boom(*a, **k):  # type: ignore[no-untyped-def]
        raise ValueError("no alignment model")

    monkeypatch.setattr(runner, "transcribe", boom)
    monkeypatch.setattr(sys, "argv", ["r", "--vocals", "v", "--output", str(tmp_path / "o")])
    with pytest.raises(SystemExit) as exit_:
        runner.main()
    assert exit_.value.code == runner.NOT_GPU_EXIT

    def cuda(*a, **k):  # type: ignore[no-untyped-def]
        raise RuntimeError("CUDA error: an illegal memory access")

    monkeypatch.setattr(runner, "transcribe", cuda)
    with pytest.raises(RuntimeError):
        runner.main()

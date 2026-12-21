"""Subprocess runner for WhisperX transcription.

Runs WhisperX in a **fresh process** — not inside the Celery worker. This
avoids the known hang where faster-whisper / ctranslate2 deadlocks during
CUDA initialisation inside a Celery child process (faster-whisper #907,
celery #3402). The Celery task spawns this script via ``subprocess.run``
with a timeout, collects the JSON output, and continues.

Usage:
    python -m rockforge.infrastructure.lyrics._whisperx_runner \
        --vocals /path/to/vocals.wav \
        --output /path/to/events.json \
        --model small --device cuda \
        [--align-json /path/to/lines.json]   # align known lyrics instead
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any


def _add_cuda_dll_dirs() -> list[str]:
    """Windows: put the CUDA 12 / cuDNN 9 DLLs on the process DLL search path.

    ctranslate2 4.x crashes NATIVELY (Windows exit 0xC0000409) when it can't
    load ``cudnn_ops64_9.dll`` / ``cublas64_12.dll`` — even a matching cuDNN 9
    isn't found if it only lives in ``torch/lib`` (torch's cu12x wheels bundle
    it there, but that dir is not on the DLL search path). Add torch's lib dir,
    and any standalone ``nvidia-cudnn``/``nvidia-cublas`` pip packages, via
    ``os.add_dll_directory`` so ctranslate2 resolves them instead of crashing.
    No-op off Windows or when the dirs are absent. Returns the dirs added (for
    logging)."""
    if sys.platform != "win32":
        return []
    import importlib.util
    from pathlib import Path

    candidates: list[Path] = []
    torch_spec = importlib.util.find_spec("torch")
    if torch_spec and torch_spec.submodule_search_locations:
        candidates.append(Path(next(iter(torch_spec.submodule_search_locations))) / "lib")
    for pkg in ("nvidia.cudnn", "nvidia.cublas"):
        try:
            spec = importlib.util.find_spec(pkg)
        except ModuleNotFoundError:
            spec = None
        if spec and spec.submodule_search_locations:
            candidates.append(Path(next(iter(spec.submodule_search_locations))) / "bin")

    added: list[str] = []
    for d in candidates:
        if d.is_dir():
            try:
                os.add_dll_directory(str(d))
                added.append(str(d))
            except OSError:
                pass
    # cuDNN 8's own cudnn64_8.dll (ctranslate2 < 4.5 ships it) loads its parts
    # (cudnn_ops_infer64_8.dll…) with a plain LoadLibrary, which never looks in
    # the add_dll_directory folders, only in PATH: "Could not locate
    # cudnn_ops_infer64_8.dll" with the nvidia-cudnn-cu12 8 wheel installed.
    os.environ["PATH"] = prepend_path(added, os.environ.get("PATH", ""))
    return added


def prepend_path(dirs: list[str], path: str) -> str:
    """``dirs`` first in a PATH string, in their order, each once."""
    rest = [p for p in path.split(os.pathsep) if p and p not in dirs]
    return os.pathsep.join([*dirs, *rest])


def cudnn8_report(dirs: list[str]) -> str:
    """Where cuDNN 8's operations library is, or that it is missing — ctranslate2
    below 4.5 cannot run on the GPU without it."""
    from pathlib import Path

    for d in dirs:
        if (Path(d) / "cudnn_ops_infer64_8.dll").is_file():
            return f"cuDNN 8: {d}"
    return "cuDNN 8: not found (pip install nvidia-cudnn-cu12==8.9.7.29)"


# ---------------------------------------------------------------------------
# The implementation. It lives HERE, importing nothing from RockForge: in the
# .exe this file is run by the extra components' Python, which has whisperx but
# not the rockforge package (it used to import whisperx_adapter, so every lyric
# detection in the .exe failed after minutes of separation). Events are plain
# dicts {"time", "length", "lyric"}; whisperx_adapter wraps them for the app.
# ---------------------------------------------------------------------------

DEFAULT_MIN_WORD_SCORE = 0.35
DEFAULT_RMS_THRESHOLD = 0.01
MAX_WORD_LENGTH_S = 4.0
DEFAULT_WORD_LENGTH_S = 0.3
# WhisperX segments can be long sentences; Rocksmith shows lyrics a line at a
# time, so a long segment scrolls as one wall of text. Break each segment into
# shorter display lines on a sung pause (gap between words) or a word cap.
LINE_BREAK_GAP_S = 0.6
LINE_MAX_WORDS = 7
# Forced alignment of KNOWN lyrics (found on LRCLIB, or typed): each line is
# aligned inside a window around where it is believed to be sung. The margin
# lets a line whose timestamp is a little off (a different edit, a rough LRC)
# still find its words; overlapping windows are fine, each segment is aligned
# on its own.
ALIGN_MARGIN_S = 1.5
ALIGN_LAST_LINE_S = 12.0

# Whisper guesses the language from 30 s of audio. WhisperX hands it the FIRST
# 30 s, which on an isolated vocal stem is often an instrumental intro, near
# silence — a song in English came out "nn" (Norwegian Nynorsk), whose
# alignment model is no longer on Hugging Face. The guess is made on the
# loudest 30 s instead.
LANGUAGE_WINDOW_S = 30
# Exit code for a failure that is not the GPU's (a language without an
# alignment model, a bad file…): the worker must not retry it on another
# compute type or on the CPU, where it would fail the same way.
NOT_GPU_EXIT = 3
_GPU_WORDS = ("cuda", "cudnn", "cublas", "out of memory", "ctranslate2", "nccl")

Event = dict[str, Any]  # {"time": float, "length": float, "lyric": str}


def loudest_window_start(energies: list[float], window: int = LANGUAGE_WINDOW_S) -> int:
    """The second where the ``window`` seconds with the most energy start.

    ``energies`` holds one value per second; a song shorter than the window
    starts at 0."""
    n = len(energies)
    if n <= window:
        return 0
    total = sum(energies[:window])
    best, best_at = total, 0
    for i in range(1, n - window + 1):
        total += energies[i + window - 1] - energies[i - 1]
        if total > best:
            best, best_at = total, i
    return best_at


def is_gpu_error(exc: BaseException) -> bool:
    """Whether a Python error in the runner may be the GPU's fault."""
    text = f"{type(exc).__name__}: {exc}".lower()
    return any(w in text for w in _GPU_WORDS)


def unaligned_segments_to_events(segments: list[dict[str, Any]]) -> list[Event]:
    """Vocal events when no alignment model exists for the language: each
    segment's words spread evenly over the segment, the last one ending the
    line. Rougher than aligned words, but the lyrics are there to correct."""
    events: list[Event] = []
    for seg in segments:
        words = str(seg.get("text") or "").split()
        if not words or seg.get("start") is None:
            continue
        start = float(seg["start"])
        end = float(seg["end"]) if seg.get("end") is not None else start
        step = max(0.1, (end - start) / len(words)) if end > start else DEFAULT_WORD_LENGTH_S
        length = min(MAX_WORD_LENGTH_S, step)
        line: list[Event] = [{"time": start + i * step, "length": length, "lyric": w}
                             for i, w in enumerate(words)]
        line[-1] = {**line[-1], "lyric": f"{line[-1]['lyric']}+"}
        events.extend(line)
    return events


def vocals_has_signal(path: str, threshold: float = DEFAULT_RMS_THRESHOLD) -> bool:
    """Cheap RMS check — False for (near-)silent stems, where Whisper would
    hallucinate lyrics instead of returning nothing."""
    import numpy as np
    import soundfile as sf

    data, _sr = sf.read(str(path), dtype="float32", always_2d=True)
    if data.size == 0:
        return False
    rms = float(np.sqrt(np.mean(np.square(data))))
    return rms >= threshold


def break_into_lines(words: list[Event]) -> list[Event]:
    """Suffix `+` (Rocksmith line break) on the last word of each display line.

    A segment becomes several lines: break on a sung pause (gap to the next word
    > ``LINE_BREAK_GAP_S``) or once a line reaches ``LINE_MAX_WORDS``; the last
    word of the segment always ends a line."""
    out: list[Event] = []
    line_words = 0
    for i, w in enumerate(words):
        line_words += 1
        is_last = i == len(words) - 1
        gap_break = (
            not is_last
            and (words[i + 1]["time"] - (w["time"] + w["length"])) > LINE_BREAK_GAP_S
        )
        if is_last or gap_break or line_words >= LINE_MAX_WORDS:
            out.append({**w, "lyric": w["lyric"] + "+"})
            line_words = 0
        else:
            out.append(w)
    return out


def segments_to_events(
    segments: list[dict[str, Any]], min_word_score: float = DEFAULT_MIN_WORD_SCORE
) -> list[Event]:
    """Map WhisperX aligned segments to Rocksmith vocal events.

    One event per word; each display line's last word gets the Rocksmith `+`
    suffix (the line-break marker rendered by the game) — long segments are
    split into short lines by :func:`break_into_lines` so the in-game lyrics
    don't scroll as one wall of text. Words without timestamps (alignment
    failure) or below the confidence threshold are dropped.
    """
    events: list[Event] = []
    for seg in segments:
        kept: list[Event] = []
        for w in seg.get("words", []):
            word = str(w.get("word", "")).strip()
            start = w.get("start")
            if not word or start is None:
                continue
            score = w.get("score")
            if score is not None and float(score) < min_word_score:
                continue
            end = w.get("end")
            length = (
                min(MAX_WORD_LENGTH_S, max(0.1, float(end) - float(start)))
                if end is not None
                else DEFAULT_WORD_LENGTH_S
            )
            kept.append({"time": float(start), "length": length, "lyric": word})
        if kept:
            events.extend(break_into_lines(kept))
    return events


def alignment_segments(lines: list[dict[str, Any]], duration: float) -> list[dict[str, Any]]:
    """WhisperX segments for aligning known lyrics to a recording.

    ``lines`` are ``{"time": seconds | None, "text": str}``. With times, one
    segment per line spanning from a little before it to a little after the
    next line starts. Without them (plain lyrics), ONE segment over the whole
    recording — WhisperX can align that too, just less reliably, so the caller
    says so.
    """
    texts = [(ln.get("time"), str(ln.get("text") or "").strip()) for ln in lines]
    texts = [(t, x) for t, x in texts if x]
    if not texts:
        return []
    timed = [(float(t), x) for t, x in texts if isinstance(t, (int, float))]
    if len(timed) < len(texts):
        return [{"start": 0.0, "end": duration, "text": " ".join(x for _t, x in texts)}]
    timed.sort(key=lambda tx: tx[0])
    segs: list[dict[str, Any]] = []
    for i, (t, x) in enumerate(timed):
        nxt = timed[i + 1][0] if i + 1 < len(timed) else t + ALIGN_LAST_LINE_S
        segs.append({
            "start": max(0.0, t - ALIGN_MARGIN_S),
            "end": min(duration, max(nxt, t + 0.5) + ALIGN_MARGIN_S),
            "text": x,
        })
    return [s for s in segs if s["end"] > s["start"]]


def known_line_segments(lines: list[dict[str, Any]], duration: float) -> list[dict[str, Any]]:
    """Known lyric lines at their own times (no alignment margin): each runs to
    the next line, at most ``ALIGN_LAST_LINE_S``; untimed lyrics are one segment."""
    texts = [(ln.get("time"), str(ln.get("text") or "").strip()) for ln in lines]
    texts = [(t, x) for t, x in texts if x]
    if any(not isinstance(t, (int, float)) for t, _x in texts):
        return [{"start": 0.0, "end": duration, "text": " ".join(x for _t, x in texts)}]
    timed = sorted((float(t), x) for t, x in texts)  # type: ignore[arg-type]
    segs: list[dict[str, Any]] = []
    for i, (t, x) in enumerate(timed):
        end = t + ALIGN_LAST_LINE_S
        if i + 1 < len(timed):
            end = min(end, timed[i + 1][0])
        segs.append({"start": t, "end": min(duration, end), "text": x})
    return segs


def aligned_lines_to_events(
    segments: list[dict[str, Any]], *, one_line_per_segment: bool
) -> list[Event]:
    """Vocal events from aligned KNOWN lyrics — every word kept.

    Unlike transcription, the words are right by construction, so no
    confidence filter: a word the aligner could not place (a number, a symbol)
    is put right after the previous one instead of being dropped. With one
    segment per lyric line, each segment's last word ends the in-game line;
    a single whole-song segment falls back to the pause/word-count breaking.
    """
    events: list[Event] = []
    for seg in segments:
        words: list[Event] = []
        cursor = float(seg.get("start") or 0.0)
        for w in seg.get("words", []):
            word = str(w.get("word", "")).strip()
            if not word:
                continue
            start, end = w.get("start"), w.get("end")
            if start is None:
                t, length = cursor, DEFAULT_WORD_LENGTH_S
            else:
                t = float(start)
                length = (min(MAX_WORD_LENGTH_S, max(0.1, float(end) - t))
                          if end is not None else DEFAULT_WORD_LENGTH_S)
            words.append({"time": t, "length": length, "lyric": word})
            cursor = t + length
        if not words:
            continue
        if one_line_per_segment:
            words[-1] = {**words[-1], "lyric": words[-1]["lyric"] + "+"}
            events.extend(words)
        else:
            events.extend(break_into_lines(words))
    return events


def _stage(what: str) -> None:
    """A marker on stderr before each stage, so a native crash (no traceback)
    still says which stage it died in."""
    print(f"stage: {what}", file=sys.stderr, flush=True)


def _versions() -> str:
    """ctranslate2 / torch / cuDNN as this interpreter has them — what decides
    whether the GPU path can load (ctranslate2 < 4.5 needs cuDNN 8, >= 4.5 cuDNN 9)."""
    parts = []
    try:
        import ctranslate2
        parts.append(f"ctranslate2 {ctranslate2.__version__}")
    except Exception as exc:  # noqa: BLE001 - only a report
        parts.append(f"ctranslate2 ? ({type(exc).__name__})")
    try:
        import torch
        parts.append(f"torch {torch.__version__}")
        parts.append(f"torch cuDNN {torch.backends.cudnn.version()}")
    except Exception as exc:  # noqa: BLE001 - only a report
        parts.append(f"torch ? ({type(exc).__name__})")
    return ", ".join(parts)


def transcribe(vocals: str, model_size: str, device: str, compute_type: str | None = None,
               language: str = "",
               min_word_score: float = DEFAULT_MIN_WORD_SCORE,
               rms_threshold: float = DEFAULT_RMS_THRESHOLD) -> list[Event]:
    if not vocals_has_signal(vocals, rms_threshold):
        return []

    import whisperx

    compute_type = compute_type or ("int8" if device == "cpu" else "float16")
    _stage(f"loading the transcription model ({compute_type})")
    model = whisperx.load_model(model_size, device, compute_type=compute_type)
    audio = whisperx.load_audio(str(vocals))
    if language:
        print(f"language: {language} (chosen)", file=sys.stderr, flush=True)
    else:
        _stage("detecting the language on the loudest 30 s")
        language = str(model.detect_language(_loudest_slice(audio)))
        print(f"language: {language} (detected)", file=sys.stderr, flush=True)
    _stage("transcribing")
    result = model.transcribe(audio, batch_size=8, language=language)
    segments = list(result["segments"])
    aligner = _load_aligner(whisperx, str(result.get("language") or language), device)
    if aligner is None:
        return unaligned_segments_to_events(segments)
    _stage("aligning")
    aligned = whisperx.align(segments, aligner[0], aligner[1], audio, device)
    return segments_to_events(aligned["segments"], min_word_score)


def _loudest_slice(audio: Any) -> Any:
    """The loudest ``LANGUAGE_WINDOW_S`` of 16 kHz audio (numpy), for the guess."""
    import numpy as np

    sr = 16000  # whisperx.load_audio resamples to 16 kHz
    seconds = len(audio) // sr
    energies = [float(np.mean(np.square(audio[i * sr:(i + 1) * sr]))) for i in range(seconds)]
    start = loudest_window_start(energies) * sr
    return audio[start:start + LANGUAGE_WINDOW_S * sr]


def _load_aligner(whisperx: Any, language: str, device: str) -> tuple[Any, Any] | None:
    """The language's alignment model, or None (said on stderr) when there is none."""
    _stage("loading the alignment model")
    try:
        return whisperx.load_align_model(language_code=language, device=device)  # type: ignore[no-any-return]
    except Exception as exc:  # noqa: BLE001 - a GPU error is raised again below
        if is_gpu_error(exc):
            raise
        print(f"notice: no alignment model for language '{language}' ({exc}); "
              "the words are spread evenly over each line instead",
              file=sys.stderr, flush=True)
        return None


def align(vocals: str, lines: list[dict[str, Any]], language: str, device: str,
          rms_threshold: float = DEFAULT_RMS_THRESHOLD) -> list[Event]:
    """Place KNOWN lyrics on the recording (forced alignment, no transcription)."""
    if not vocals_has_signal(vocals, rms_threshold):
        return []

    import whisperx

    audio = whisperx.load_audio(str(vocals))
    duration = len(audio) / 16000  # whisperx.load_audio resamples to 16 kHz
    segments = alignment_segments(lines, duration)
    if not segments:
        return []
    aligner = _load_aligner(whisperx, language, device)
    if aligner is None:
        return unaligned_segments_to_events(known_line_segments(lines, duration))
    _stage("aligning")
    aligned = whisperx.align(segments, aligner[0], aligner[1], audio, device)
    return aligned_lines_to_events(aligned["segments"], one_line_per_segment=len(segments) > 1)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--vocals", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--model", default="small")
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--compute-type", default="")  # "" → pick by device
    # Align KNOWN lyrics instead of transcribing: a JSON file of
    # {"lines": [{"time", "text"}], "language": "pt"}.
    parser.add_argument("--align-json", default="")
    parser.add_argument("--language", default="")  # "" → detect
    args = parser.parse_args()

    # Must happen BEFORE whisperx/ctranslate2 load their CUDA libs (below).
    if args.device != "cpu":
        added = _add_cuda_dll_dirs()
        if added:
            print(f"CUDA DLL dirs added: {added}", file=sys.stderr)
        print(f"versions: {_versions()}", file=sys.stderr, flush=True)
        if sys.platform == "win32":
            print(cudnn8_report(added), file=sys.stderr, flush=True)

    from pathlib import Path

    try:
        if args.align_json:
            spec = json.loads(Path(args.align_json).read_text(encoding="utf-8"))
            result = align(args.vocals, list(spec.get("lines") or []),
                           str(args.language or spec.get("language") or "en"), args.device)
        else:
            result = transcribe(args.vocals, args.model, args.device,
                                args.compute_type or None, args.language)
    except Exception as exc:
        if is_gpu_error(exc):
            raise
        import traceback

        traceback.print_exc()
        print(f"error: {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
        sys.exit(NOT_GPU_EXIT)
    Path(args.output).write_text(
        json.dumps(result, ensure_ascii=False), encoding="utf-8"
    )
    print(f"OK: {len(result)} events", file=sys.stderr)


if __name__ == "__main__":
    main()

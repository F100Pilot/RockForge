"""Application settings (12-factor, env-driven)."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Where the projects used to live. Downloads is a folder people (and Windows'
# Storage Sense) empty, and a user lost every project that way (2026-12-20).
LEGACY_WORK_DIR_PARTS = ("Downloads", "RockForge")


def documents_dir() -> Path:
    """The user's Documents folder — on Windows the real one, which OneDrive or
    the user may have moved (FOLDERID_Documents), else ~/Documents."""
    if sys.platform == "win32":
        try:
            import ctypes
            from ctypes import wintypes

            class _Guid(ctypes.Structure):
                _fields_ = [("d1", wintypes.DWORD), ("d2", wintypes.WORD),
                            ("d3", wintypes.WORD), ("d4", ctypes.c_ubyte * 8)]

            guid = _Guid(0xFDD39AD0, 0x238F, 0x46AF,
                         (ctypes.c_ubyte * 8)(0xAD, 0xB4, 0x6C, 0x85, 0x48, 0x03, 0x69, 0xC7))
            out = ctypes.c_wchar_p()
            shell32 = ctypes.windll.shell32  # type: ignore[attr-defined]
            if shell32.SHGetKnownFolderPath(ctypes.byref(guid), 0, None, ctypes.byref(out)) == 0:
                path = out.value
                ctypes.windll.ole32.CoTaskMemFree(out)  # type: ignore[attr-defined]
                if path:
                    return Path(path)
        except Exception:  # noqa: BLE001 — fall back to the usual place
            pass
    return Path.home() / "Documents"


def default_work_dir(home: Path | None = None, documents: Path | None = None) -> Path:
    """Documents/RockForge. A work folder still in Downloads (where it used to
    be) is MOVED there the first time — a rename, so the files are not copied;
    the startup pass (`_rebase_moved_paths`) then points every project at its
    files. If the rename fails (another drive, a file in use) the old folder
    stays in use and the move is tried again on the next start."""
    new = (documents or documents_dir()) / "RockForge"
    old = (home or Path.home()).joinpath(*LEGACY_WORK_DIR_PARTS)
    if new.exists() or not old.is_dir():
        return new
    try:
        new.parent.mkdir(parents=True, exist_ok=True)
        os.rename(old, new)
    except OSError:
        return old
    return new


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ROCKFORGE_", env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./rockforge.db"  # PostgreSQL in production (docker-compose)
    broker_url: str = "redis://localhost:6379/0"
    result_backend: str = "redis://localhost:6379/1"
    # Documents/RockForge, never Downloads (see default_work_dir). Only resolved
    # (and the old folder moved) when ROCKFORGE_WORK_DIR is not set.
    work_dir: Path = Field(default_factory=default_work_dir)
    # ML device: "auto" (default) picks a CUDA GPU when one is usable and falls
    # back to CPU; force with "cpu" or "cuda". Resolution happens in the worker
    # (deferred torch import) — see celery_app._resolve_device.
    demucs_device: str = "auto"
    # Lyric detection (Demucs vocals + WhisperX). On CPU this is the slow path;
    # set both devices to "cuda" (or leave "auto" with a GPU present) for the
    # ~3-minute experience online tools get. whisperx_device defaults to
    # demucs_device when unset.
    whisperx_device: str | None = None
    # WhisperX model: "tiny"/"base"/"small"/"medium"/"large-v3". Bigger = more
    # accurate but slower; "small" is a good CPU default. Drop to "base"/"tiny"
    # to trade accuracy for speed.
    whisper_model: str = "small"
    # ctranslate2 compute type for WhisperX. None = pick by device (int8 on CPU,
    # float16 on CUDA). On some NVIDIA GPUs (notably Turing / RTX 20-series) the
    # float16 path crashes natively (Windows exit 0xC0000409) on a cuDNN mismatch;
    # set "int8_float16" (lower VRAM, more compatible) to try to make the GPU work
    # instead of falling back to CPU. See ROCKFORGE_WHISPERX_COMPUTE_TYPE.
    whisperx_compute_type: str | None = None
    # The technical log (rockforge/app_logging.py): DEBUG, INFO, WARNING or ERROR.
    log_level: str = "INFO"

    def lyrics_device(self) -> str:
        return self.whisperx_device or self.demucs_device

    # Stem-separation backend for POST /jobs/{id}/separate-stems:
    #   "demucs"  (default) — htdemucs_6s; one aggregated "guitar" stem.
    #   "banquet" — EXPERIMENTAL / IN TESTING: query-based finer separation
    #     (electric vs acoustic, clean vs distorted) via the query-bandit model
    #     (MIT). Needs the three paths below configured. See TESTING.md §Banquet.
    # Two guitars of the SAME class (both distorted) are still inseparable —
    # that limit is fundamental, not a backend gap.
    stem_separator: str = "demucs"
    banquet_repo: Path | None = None      # a cloned kwatcharasupat/query-bandit
    banquet_ckpt: Path | None = None      # checkpoint, e.g. ev-pre-aug.ckpt (Zenodo)
    banquet_queries: Path | None = None   # dir of <class>.wav reference clips
    banquet_device: str | None = None     # falls back to demucs_device
    banquet_batch_size: int = 4           # lower than the repo default (VRAM-safe)

    def banquet_stem_device(self) -> str:
        return self.banquet_device or self.demucs_device

    # The Python that runs the heavy ML stages (Demucs / WhisperX / librosa),
    # which all run as subprocesses anyway. Unset means "this one" — which is
    # right for a Python install and impossible for the frozen .exe, whose own
    # sys.executable is the .exe. Point it at a Python 3.11 carrying
    # [ml,lyrics] and the standalone build gains stem separation, tone and
    # lyric detection and the per-point tempo. See infrastructure/ml_python.py.
    ml_python: Path | None = None

    psarc_packer_cmd: str | None = None  # e.g. external DLC Builder CLI invocation
    psarc_mode: str = "native"  # "native" (default, always produces .psarc) | "dlcbuilder"
    # "celery" (default): tasks dispatched to the Celery worker (needs Redis).
    # "inprocess": tasks run in a background thread inside the API process (no
    # Redis needed). The standalone .exe sets this automatically.
    worker_mode: str = "celery"

    # Local single-user setups (start.bat): if > 0, the API process exits when
    # the web UI stops sending /heartbeat pings for this many seconds (i.e. the
    # browser tab was closed), so start.bat's cleanup also stops the worker and
    # any Redis it launched. 0 (default) disables this — required for shared
    # deployments (docker-compose) where closing one user's tab must not affect
    # others.
    idle_shutdown_s: float = 0.0

    # Local Wwise installation (NEVER bundled — Audiokinetic EULA). Falls back to
    # the standard WWISEROOT env var set by the Audiokinetic Launcher.
    wwise_root: Path | None = None

    # Optional shared-secret gate (HTTP Basic — the browser's native prompt
    # attaches it automatically to every subsequent request, no frontend code
    # needed) in front of EVERY route. None (default) = no auth, correct for the
    # single-user local setups (start.bat / the standalone .exe) that bind
    # 127.0.0.1. Any deployment that opens a network port (docker-compose) MUST
    # set this — see app._verify_api_auth and docker-compose.yml.
    api_token: str | None = None
    # RockForge's opt-in install counter (infrastructure/install_counter.py):
    # nothing is ever sent unless the user agrees. Empty = the counter is off
    # and the app does not even ask.
    install_counter_url: str = "https://rockforge-counter.netlify.app/install-ping"
    # The names this server answers to, comma-separated ("*" = any). A web page
    # on another site can point its own domain at 127.0.0.1 (DNS rebinding) and
    # then reach this API as if it were same-origin: the browser sends THAT
    # domain as the Host, so only a Host allowlist tells the two apart — see
    # app._verify_host. Local setups only ever reach it as localhost/127.0.0.1;
    # docker-compose, reached by the machine's own name or address, sets "*"
    # (its required api_token is per-origin, so a rebound page has none).
    allowed_hosts: str = "localhost,127.0.0.1,::1"

    def allowed_host_names(self) -> frozenset[str]:
        return frozenset(
            h.strip().lower().strip("[]") for h in self.allowed_hosts.split(",") if h.strip()
        )

    def resolved_wwise_root(self) -> Path | None:
        if self.wwise_root is not None:
            return self.wwise_root
        env = os.environ.get("WWISEROOT")
        return Path(env) if env else None


settings = Settings()

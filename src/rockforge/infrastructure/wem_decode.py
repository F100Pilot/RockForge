"""Turn a Wwise ``.wem`` (the audio inside a Rocksmith PSARC) into a WAV.

A ``.wem`` is Wwise's own Vorbis, which ffmpeg cannot read. vgmstream
(https://github.com/vgmstream/vgmstream, ISC-style licence) can, so the
importer hands the file to ``vgmstream-cli`` when the user has it — on the
PATH, or named by ``ROCKFORGE_VGMSTREAM``. It is an external program, like
ffmpeg and Wwise: RockForge only runs an installed copy, and without one the
importer asks for the recording instead.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from rockforge.infrastructure._subprocess import HARDENED_RUN_KWARGS

DECODE_TIMEOUT_S = 300
PROGRAM_NAMES = ("vgmstream-cli", "vgmstream_cli", "vgmstream-cli.exe", "vgmstream_cli.exe")


class WemDecodeError(Exception):
    """The .wem could not be turned into a WAV (the message says why)."""


def decoder() -> str | None:
    """The vgmstream program to run, or None when there is none."""
    named = os.environ.get("ROCKFORGE_VGMSTREAM", "").strip()
    if named:
        return named if Path(named).is_file() else shutil.which(named)
    for name in PROGRAM_NAMES:
        found = shutil.which(name)
        if found:
            return found
    own = installed_copy()
    return str(own) if own is not None and own.is_file() else None


def installed_copy() -> Path | None:
    """Where start.bat downloads vgmstream on Windows (None elsewhere)."""
    base = os.environ.get("LOCALAPPDATA", "").strip()
    if not base:
        return None
    return Path(base) / "RockForge" / "tools" / "vgmstream" / "vgmstream-cli.exe"


def is_wav(path: Path) -> bool:
    """A RIFF/WAVE file, by its first bytes (never reading the recording)."""
    try:
        with path.open("rb") as f:
            head = f.read(12)
    except OSError:
        return False
    return head[:4] == b"RIFF" and head[8:12] == b"WAVE"


def decode(src: Path, dst: Path) -> Path:
    """Write ``src`` (.wem) as the WAV ``dst``; raises WemDecodeError."""
    program = decoder()
    if program is None:
        raise WemDecodeError("vgmstream-cli is not installed")
    try:
        subprocess.run(
            [program, "-o", str(dst), str(src)],
            timeout=DECODE_TIMEOUT_S, **HARDENED_RUN_KWARGS,
        )
    except subprocess.CalledProcessError as exc:
        tail = (exc.stderr or exc.stdout or "").strip().splitlines()[-3:]
        raise WemDecodeError(" ".join(tail) or f"vgmstream exited with {exc.returncode}") from exc
    except subprocess.TimeoutExpired as exc:
        raise WemDecodeError(f"vgmstream took longer than {DECODE_TIMEOUT_S} s") from exc
    except OSError as exc:
        raise WemDecodeError(str(exc)) from exc
    if not is_wav(dst):
        dst.unlink(missing_ok=True)
        raise WemDecodeError("vgmstream wrote no WAV")
    return dst

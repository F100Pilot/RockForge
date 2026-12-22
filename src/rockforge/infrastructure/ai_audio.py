"""The recording made small enough to go along with a request to an AI."""

from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path

from rockforge.i18n import tr
from rockforge.infrastructure._subprocess import HARDENED_RUN_KWARGS
from rockforge.infrastructure.ai_assistant import AiError

ENCODE_TIMEOUT_S = 180
# Gemini takes 20 MB a request, everything included, and base64 adds a third.
# At 192 kbit/s this is about 8 minutes of music, at 64 about 25: the highs a low
# rate cuts are part of the tone, so the low one is only for a long recording.
MAX_BYTES = 12_000_000
BITRATES = ("192k", "64k")


def small_mp3(src: Path, ffmpeg: str = "ffmpeg") -> bytes:
    """``src`` as a mono MP3 with nothing else in it: no title, no
    cover, no path. The times stay the file's own. AiError when it cannot be made."""
    failed = tr("não foi possível preparar a gravação para enviar",
                "the recording could not be prepared for sending")
    with tempfile.TemporaryDirectory(prefix="rf-ai-") as tmp:
        out = Path(tmp) / "audio.mp3"
        for rate in BITRATES:
            cmd = [ffmpeg, "-nostdin", "-v", "error", "-y", "-i", str(src), "-map", "0:a:0",
                   "-map_metadata", "-1", "-vn", "-ac", "1", "-ar", "44100", "-b:a", rate,
                   str(out)]
            try:
                subprocess.run(cmd, timeout=ENCODE_TIMEOUT_S, **HARDENED_RUN_KWARGS)
                data = out.read_bytes()
            except (subprocess.SubprocessError, OSError) as exc:
                raise AiError(failed, 422) from exc
            if not data:
                raise AiError(failed, 422)
            if len(data) <= MAX_BYTES:
                return data
    raise AiError(tr("a gravação é demasiado comprida para enviar à IA",
                     "the recording is too long to send to the AI"), 413)

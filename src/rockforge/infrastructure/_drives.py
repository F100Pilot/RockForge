"""The PC's drives and what a search for an installed program skips on them
(Wwise, Rocksmith, the Google Drive folder)."""

from __future__ import annotations

import sys
from pathlib import Path

# Folders at a drive's root that never hold a program the user installed.
SKIP_AT_ROOT = {"windows", "$recycle.bin", "system volume information", "programdata",
                "recovery", "perflogs", "$windows.~bt", "$windows.~ws", "msocache"}
SCAN_BUDGET = 3000  # folders listed per drive, so a huge disk cannot stall the page


def drives() -> list[Path]:
    if sys.platform != "win32":
        return []
    return [d for d in (Path(f"{c}:/") for c in "CDEFGHIJKLMNOPQRSTUVWXYZ") if d.exists()]

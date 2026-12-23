"""The files a project is made of, found on disk: the recording, the Guitar Pro
file, the cover and the separated instruments. Shared by the project export
(the API) and the backup (the API and the worker)."""

from __future__ import annotations

from pathlib import Path
from typing import Any, cast

from rockforge.infrastructure.db.models import Job


def project_files(job: Job, work_dir: Path) -> tuple[Path | None, Path | None, Path | None]:
    """The recording, the Guitar Pro file and the cover, each None when gone."""
    params = cast("dict[str, Any]", job.params or {})
    recording = Path(job.source) if job.source and Path(job.source).is_file() else None
    raw_gp = params.get("gp_path")
    score = Path(raw_gp) if isinstance(raw_gp, str) and Path(raw_gp).is_file() else None
    cover: Path | None = None
    name = params.get("cover_art")
    if isinstance(name, str) and name:
        candidate = work_dir / job.id / Path(name).name
        cover = candidate if candidate.is_file() else None
    return recording, score, cover


def drum_stem(params: dict[str, Any]) -> Path | None:
    """The isolated drum stem for beat/tempo detection, if a Demucs separation
    already produced one for this job — else None (fall back to the full mix).
    Derived as the sibling drums.wav of the stored guitar stem (one htdemucs_6s
    pass writes both), so no separate bookkeeping is needed."""
    stems = params.get("stems")
    if not isinstance(stems, dict):
        return None
    guitar = stems.get("guitar")
    if not isinstance(guitar, str) or not guitar:
        return None
    drums = Path(guitar).with_name("drums.wav")
    return drums if drums.exists() else None


def separated_stems(
    job_id: str, params: dict[str, Any], work_dir: Path, drums: bool = False
) -> dict[str, Path]:
    """The instruments a Demucs pass already separated, by name (drums left out,
    as "Separar instrumentos" leaves them out, unless ``drums``): the ones it
    stored, plus any the tone detection left in the shared cache
    (``celery_app._demucs_stems_cache_dir`` — one htdemucs_6s pass writes every
    instrument). Both were separated from the recording untrimmed, so their
    seconds are the recording's."""
    found: dict[str, Path] = {}
    stems = params.get("stems")
    if isinstance(stems, dict):
        for name, path in stems.items():
            if isinstance(path, str) and path and Path(path).is_file():
                found[str(name)] = Path(path)
    cache = work_dir / job_id / "demucs_stems" / "stems"
    if cache.is_dir():
        for wav in sorted(cache.glob("*/*/*.wav")):
            if drums or wav.stem != "drums":
                found.setdefault(wav.stem, wav)
    if drums and "drums" not in found:
        beside = drum_stem(params)
        if beside is not None:
            found["drums"] = beside
    return found

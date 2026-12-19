"""A PSARC from a song's Rocksmith XMLs, compiled as authored: upload the
files, see what each is, choose, build, download or install in the game."""

from __future__ import annotations

import re
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse

from rockforge import i18n
from rockforge.interfaces.api import app as api
from rockforge.interfaces.api.schemas import XmlPsarcBuildIn

router = APIRouter()

_TOKEN = re.compile(r"[0-9a-f]{32}")


def sessions_root() -> Path:
    return api.settings.work_dir / "xml_psarc"


def _session(token: str) -> Path:
    path = sessions_root() / token
    if not _TOKEN.fullmatch(token) or not (path / "files").is_dir():
        raise HTTPException(404, i18n.tr(
            "estes ficheiros já não estão no servidor — envia-os outra vez",
            "these files are no longer on the server — upload them again",
        ))
    return path


def _wwise() -> Any:
    from rockforge import runtime_settings
    from rockforge.infrastructure.packaging.wwise import WwiseWemConverter

    return WwiseWemConverter(wwise_root=runtime_settings.wwise_root())


def _inspect(token: str, folder: Path) -> dict[str, Any]:
    from rockforge.infrastructure.packaging.psarc import xml_project

    info = xml_project.inspect(folder)
    try:
        wwise = bool(_wwise().available())
    except Exception:  # noqa: BLE001 — a broken setting reads as "no Wwise"
        wwise = False
    return {"token": token, "wwise": wwise, **info}


@router.post("/xml-psarc/inspect")
def inspect_files(files: list[UploadFile] = File(...)) -> dict[str, Any]:  # noqa: B008
    from rockforge.infrastructure.packaging.psarc import xml_project

    if not files:
        raise HTTPException(422, i18n.tr("nenhum ficheiro enviado", "no file was sent"))
    if len(files) > xml_project.MAX_FILES:
        raise HTTPException(422, i18n.tr(
            "demasiados ficheiros (no máximo {n})", "too many files (at most {n})",
        ).format(n=xml_project.MAX_FILES))
    token = uuid.uuid4().hex
    folder = sessions_root() / token / "files"
    folder.mkdir(parents=True)
    taken: set[str] = set()
    for upload in files:
        name = xml_project.safe_name(upload.filename or "file", taken)
        taken.add(name)
        api._copy_upload_capped(upload, folder / name)
    return _inspect(token, folder)


@router.get("/xml-psarc/{token}")
def inspect_again(token: str) -> dict[str, Any]:
    return _inspect(token, _session(token) / "files")


@router.post("/xml-psarc/{token}/build")
def build_psarc(token: str, body: XmlPsarcBuildIn) -> dict[str, Any]:
    from rockforge import runtime_settings
    from rockforge.infrastructure.packaging.psarc import xml_project

    session = _session(token)
    choice = xml_project.BuildChoice(
        charts=list(body.charts), audio=body.audio, vocals=body.vocals or None,
        showlights=body.showlights or None, cover=body.cover or None,
        title=body.title.strip(), artist=body.artist.strip(), album=body.album.strip(),
        year=body.year or 0,
    )
    try:
        out = xml_project.build(
            session / "files", session / "out", choice,
            app_id=runtime_settings.app_id(), wem_converter=_wwise(),
        )
    except xml_project.XmlProjectError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {
        "name": out.path.name,
        "size": out.path.stat().st_size,
        "song_key": out.song_key,
        "charts": list(out.charts),
        "warnings": list(out.warnings),
        "download": f"/xml-psarc/{token}/psarc",
    }


def _built(token: str) -> Path:
    found = sorted((_session(token) / "out").glob("*.psarc"))
    if not found:
        raise HTTPException(409, i18n.tr(
            "ainda não foi construído nenhum PSARC", "no PSARC has been built yet",
        ))
    return found[0]


@router.get("/xml-psarc/{token}/psarc")
def download_psarc(token: str) -> FileResponse:
    psarc = _built(token)
    return FileResponse(psarc, media_type="application/octet-stream", filename=psarc.name)


@router.post("/xml-psarc/{token}/install")
def install_psarc(token: str) -> dict[str, Any]:
    from rockforge.infrastructure import game_install

    psarc = _built(token)
    dlc = game_install.dlc_folder()
    if dlc is None:
        raise HTTPException(404, i18n.tr(
            "não encontrei a pasta dlc do Rocksmith 2014 — indica a pasta do jogo em "
            "Definições → Geral",
            "Rocksmith 2014's dlc folder was not found — set the game folder in "
            "Settings → General",
        ))
    try:
        result = game_install.install(psarc, dlc, None)
    except OSError as exc:
        raise HTTPException(409, i18n.tr(
            "não foi possível copiar para {dir} ({error}) — se o jogo está aberto, fecha-o "
            "e tenta outra vez",
            "could not copy into {dir} ({error}) — if the game is open, close it and try "
            "again",
        ).format(dir=dlc, error=exc)) from exc
    return {"path": str(result.path), "duplicates": [str(p) for p in result.duplicates]}

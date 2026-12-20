"""The app's own settings and the machine: the UI language, the in-app
settings, re-enabling the GPU, the version, the system check and the gear
catalogue with its pictures."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

from rockforge import i18n
from rockforge.infrastructure.packaging.psarc.manifest import APP_ID, valid_app_id
from rockforge.interfaces.api import app as api
from rockforge.interfaces.api.schemas import (
    ComponentsOut,
    InstallCountIn,
    InstallCountOut,
    RequirementOut,
    SettingsIn,
    SettingsOut,
    SystemCheckOut,
    UiLanguageIn,
    UpdateCheckOut,
    WhatsNewGroupOut,
    WhatsNewOut,
    WhatsNewReleaseOut,
)

log = logging.getLogger(__name__)

router = APIRouter()


def _settings_out() -> SettingsOut:
    from rockforge import runtime_settings
    from rockforge.infrastructure.diagnostics import detected_rocksmith_folder
    from rockforge.interfaces.worker.celery_app import _cuda_known_broken

    repo, ckpt, queries = runtime_settings.banquet_paths()
    return SettingsOut(
        stem_separator=runtime_settings.stem_separator(),
        banquet_repo=str(repo) if repo else "",
        banquet_ckpt=str(ckpt) if ckpt else "",
        banquet_queries=str(queries) if queries else "",
        banquet=runtime_settings.banquet_validation(),
        loudness_target=runtime_settings.loudness_target(),
        gpu_broken=_cuda_known_broken(),
        whisperx_compute_type=runtime_settings.whisperx_compute_type(),
        ml_python=str(runtime_settings.ml_python() or ""),
        ml_python_info=runtime_settings.ml_python_validation(),
        rocksmith_dir=str(runtime_settings.load().get("rocksmith_dir") or ""),
        rocksmith_dir_detected=str(detected_rocksmith_folder() or ""),
        check_updates=runtime_settings.check_updates(),
        wwise_root=str(runtime_settings.load().get("wwise_root") or ""),
        wwise_root_detected=str(runtime_settings.wwise_root() or ""),
        app_id=runtime_settings.app_id(),
        app_id_default=APP_ID,
    )


@router.put("/ui-language")
def set_ui_language(body: UiLanguageIn) -> dict[str, str]:
    """Remember the app's language (Português / English) for what runs outside a
    request — the worker's logs, the desktop window's close dialog. The browser
    keeps its own copy and sends it with every request."""
    from rockforge import runtime_settings

    if not i18n.valid(body.lang):
        raise HTTPException(422, "lang must be a language code such as 'pt' or 'en'")
    runtime_settings.save({**runtime_settings.load(), "ui_language": body.lang})
    return {"lang": body.lang}


@router.get("/settings", response_model=SettingsOut)
def get_settings() -> SettingsOut:
    """App settings editable from the UI (stem-separator backend + Banquet paths).
    Includes per-path readiness so the UI can show which parts are configured."""
    return _settings_out()


@router.post("/settings", response_model=SettingsOut)
def update_settings(body: SettingsIn) -> SettingsOut:
    """Persist the settings (work_dir/settings.json), shared by the worker. An
    empty string clears an override (falls back to the env default). Enabling
    Banquet without valid paths is allowed but flagged not-ready in the response
    (the separation itself then fails gracefully with a clear message)."""
    from rockforge import runtime_settings

    if body.stem_separator not in (None, "", "demucs", "banquet"):
        raise HTTPException(422, "stem_separator must be 'demucs' or 'banquet'")
    updates = dict(runtime_settings.load())
    for key in (
        "stem_separator", "banquet_repo", "banquet_ckpt", "banquet_queries",
        "whisperx_compute_type", "ml_python", "rocksmith_dir", "wwise_root",
    ):
        val = getattr(body, key)
        if val is not None:
            updates[key] = val.strip() if isinstance(val, str) else val
    if body.loudness_target is not None:
        updates["loudness_target"] = float(body.loudness_target)
    if body.check_updates is not None:
        updates["check_updates"] = bool(body.check_updates)
    if body.app_id is not None:
        app_id = body.app_id.strip()
        if app_id and not valid_app_id(app_id):
            raise HTTPException(422, i18n.tr(
                "O AppID é um número do Steam (só algarismos, até 10).",
                "The AppID is a Steam number (digits only, up to 10).",
            ))
        updates["app_id"] = app_id
    runtime_settings.save(updates)
    return _settings_out()


@router.get("/app-ids")
def get_app_ids() -> dict[str, Any]:
    """The appids the songs of the player's dlc folder carry, as the last scan of
    that folder (the tone collection's, ``POST /tone-collection/scan``) read
    them — to pick the one every new .psarc carries (GitHub issue #20). A DLC of
    the player's (an archive no CDLC tool made) is one the game accepts."""
    from rockforge import runtime_settings
    from rockforge.infrastructure import tone_collection

    data = tone_collection.load()
    return {
        "folder": data.get("folder"),
        "scanned_at": data.get("scanned_at"),
        "status": tone_collection.status(),
        "current": runtime_settings.app_id(),
        "default": APP_ID,
        "items": tone_collection.app_ids(data),
    }


@router.post("/gpu-reset", response_model=SettingsOut)
def reset_gpu() -> SettingsOut:
    """Delete the GPU-broken marker so the ML stack (Demucs + WhisperX) retries
    the GPU on the next detection — for after the user fixed their CUDA/cuDNN
    install. Saves them hunting for the hidden marker file in the work dir."""
    from rockforge.interfaces.worker.celery_app import _clear_cuda_broken

    _clear_cuda_broken()
    return _settings_out()


@router.get("/version", include_in_schema=False)
def version() -> dict[str, object]:
    """The version and which build of it this is (rockforge/build_info.py)."""
    from rockforge.build_info import build_info

    return {**build_info(), "version": api.app.version}


@router.get("/whats-new", response_model=WhatsNewOut)
def whats_new(since: str | None = None) -> WhatsNewOut:
    """The changelog's entries after ``since`` (the version the page last showed)
    up to this one, for the "what's new" banner; with no ``since``, this
    version's own. ``available`` is false when the changelogs are not installed."""
    from rockforge import __version__
    from rockforge import whats_new as wn

    if since is not None and len(since) > 64:
        raise HTTPException(422, "since: at most 64 characters")
    available, releases = wn.since(since, __version__, i18n.current())
    return WhatsNewOut(
        current=__version__, available=available,
        releases=[
            WhatsNewReleaseOut(
                version=r.version, display=r.display, date=r.date,
                groups=[WhatsNewGroupOut(title=g.title, items=g.items) for g in r.groups],
            )
            for r in releases
        ],
    )


@router.get("/update-check", response_model=UpdateCheckOut)
def update_check(force: bool = False) -> UpdateCheckOut:
    """Whether a newer RockForge is on GitHub's Releases page — asked at most
    once an hour, never when the user turned it off, and every failure is just
    "nothing new" (infrastructure/update_check.py)."""
    from rockforge import __version__, runtime_settings
    from rockforge.infrastructure import update_check as uc

    if not runtime_settings.check_updates():
        return UpdateCheckOut(enabled=False, current=__version__, kind=uc.install_kind())
    info = uc.check(force=force)
    return UpdateCheckOut(**{k: v for k, v in uc.as_dict(info).items() if k != "checked_at"})


@router.get("/install-count", response_model=InstallCountOut)
def install_count() -> InstallCountOut:
    """The opt-in install counter's state (infrastructure/install_counter.py)."""
    from rockforge.infrastructure import install_counter

    return InstallCountOut(**install_counter.status())


@router.put("/install-count", response_model=InstallCountOut)
def set_install_count(body: InstallCountIn) -> InstallCountOut:
    """The user's answer: yes sends this version once (in the background), no
    forgets this install's id and asks the server to delete what it sent."""
    from rockforge.infrastructure import install_counter

    if not install_counter.url():
        raise HTTPException(404, i18n.tr(
            "o contador de instalações está desligado nesta instalação",
            "the install counter is off in this install"))
    return InstallCountOut(**install_counter.set_enabled(body.enabled))


def _components_out() -> ComponentsOut:
    from rockforge.infrastructure import components

    return ComponentsOut(**{
        k: v for k, v in components.status().items() if k in ComponentsOut.model_fields
    })


@router.get("/components", response_model=ComponentsOut)
def components_status() -> ComponentsOut:
    """What the `.exe`'s extra components have, and how an install is going."""
    return _components_out()


@router.post("/components/install", response_model=ComponentsOut, status_code=202)
def components_install() -> ComponentsOut:
    """Download and install the extra components in the background (the
    Windows `.exe` only: a Python install has start.bat for that)."""
    from rockforge.infrastructure import components

    if not components.supported():
        raise HTTPException(409, i18n.tr(
            "Só o RockForge instalado (.exe) instala os componentes sozinho; a partir do "
            "código, o start.bat instala-os.",
            "Only the installed RockForge (.exe) installs the components itself; from the "
            "source code, start.bat installs them.",
        ))
    if not components.start_install():
        raise HTTPException(409, i18n.tr(
            "A instalação já está a decorrer.", "The install is already running."
        ))
    return _components_out()


@router.post("/components/vgmstream", response_model=ComponentsOut)
def components_vgmstream() -> ComponentsOut:
    """Install vgmstream alone (a few MB): what lets "Importar PSARC" use the
    sound inside the PSARC. Windows only — elsewhere it is the system's package."""
    from rockforge.infrastructure import components, wem_decode

    if wem_decode.installed_copy() is None:
        raise HTTPException(409, i18n.tr(
            "O vgmstream só se instala sozinho no Windows; noutro sistema, instala o "
            "pacote vgmstream e põe o vgmstream-cli no PATH.",
            "vgmstream only installs itself on Windows; on another system, install the "
            "vgmstream package and put vgmstream-cli on the PATH.",
        ))
    try:
        components.install_vgmstream(lambda line: None)
    except Exception as exc:  # noqa: BLE001 — said to the user, not raised
        raise HTTPException(502, i18n.tr(
            f"Não foi possível instalar o vgmstream: {exc}",
            f"Could not install vgmstream: {exc}",
        )) from exc
    return _components_out()


@router.post("/components/decline", response_model=ComponentsOut)
def components_decline() -> ComponentsOut:
    """«Agora não»: stop offering them on the home page (Definições still can)."""
    from rockforge import runtime_settings

    runtime_settings.save({**runtime_settings.load(), "components_declined": True})
    return _components_out()


@router.get("/system-check", response_model=SystemCheckOut)
def system_check() -> SystemCheckOut:
    """What external software this machine has, and what each gap costs.

    RockForge ships almost none of its dependencies — Wwise cannot legally be
    redistributed, the ML stack is gigabytes, ffmpeg is better taken from the
    system. Each already degrades cleanly on its own, but the symptom always
    surfaces downstream and reads as a bug ("o PSARC não é jogável"), so this
    is the one place that names the cause instead.
    """
    from rockforge.infrastructure import diagnostics
    from rockforge.interfaces.worker.celery_app import _cuda_known_broken

    reqs = diagnostics.check_requirements(api.settings, gpu_broken=_cuda_known_broken())
    return SystemCheckOut(
        requirements=[RequirementOut(**vars(r)) for r in reqs],
        missing_required=[r.key for r in diagnostics.missing_required(reqs)],
    )


@router.get("/diagnostic-report", include_in_schema=False)
def diagnostic_report() -> dict[str, str]:
    """Text to paste into a bug report (Definições → Geral → Sobre o RockForge):
    which build, which system, what external software was found, and the end
    of the technical log — redacted (rockforge/app_logging.py): no token, no
    credentials, no account name. Written in English whatever the UI language,
    so whoever reads the report can."""
    import platform

    from rockforge import app_logging
    from rockforge.build_info import build_info, summary
    from rockforge.infrastructure import diagnostics
    from rockforge.interfaces.worker.celery_app import _cuda_known_broken

    b = build_info()
    lines = ["## RockForge diagnostic report", "", summary(),
             f"commit: {b['commit'] or 'unknown'}" + (" (local changes)" if b["dirty"] else ""),
             f"install: {b['source']}", f"Python {platform.python_version()}, "
             f"{platform.platform()}", f"worker mode: {api.settings.worker_mode}", "",
             "### External software"]
    try:
        reqs = diagnostics.check_requirements(api.settings, gpu_broken=_cuda_known_broken())
        mark = {True: "found", False: "MISSING", None: "unknown"}
        lines += [f"- {r.name}: {mark[r.found]} — {r.detail}" for r in reqs]
    except Exception as exc:  # noqa: BLE001 — the report must come back regardless
        lines.append(f"- could not be checked: {type(exc).__name__}")
    logs = app_logging.log_dir(api.settings.work_dir)
    for name in ("rockforge.log", "rockforge-worker.log", "console.log"):
        tail = app_logging.tail(logs / name, 60)
        if tail:
            lines += ["", f"### Last lines of logs/{name}", "```", *tail, "```"]
    return {"text": app_logging.redact("\n".join(lines)) + "\n"}


@router.get("/gear-catalogue")
def gear_catalogue() -> dict[str, Any]:
    """The Rocksmith gear catalogue (amps/cabinets/pedals/racks + descriptors)
    that backs the tone-builder UI. Static data — safe to cache client-side."""
    from rockforge.infrastructure.packaging.gear.gear_catalogue import catalogue_for_ui

    return catalogue_for_ui()


@router.get("/gear-model")
def gear_model() -> dict[str, Any]:
    """How each gear shapes the sound, read from the player's own Rocksmith
    install (``gears.psarc``: its Wwise effects, parameters and knob curves —
    ``gear_banks``) for the tone preview. Derived on this machine only and kept
    in the work folder; ``available`` is false with no game found."""
    from rockforge.infrastructure.packaging.gear.gear_banks import gear_models_for

    game = _game_with_gears()
    if game is None:
        return {"available": False, "gears": {}}
    try:
        gears = gear_models_for(game, Path(api.settings.work_dir) / "gear_model.json")
    except (OSError, ValueError) as exc:
        log.info("gear model unreadable: %s", exc)
        return {"available": False, "gears": {}}
    return {"available": True, "gears": gears}


def _game_with_gears() -> Path | None:
    from rockforge.infrastructure import tone_collection

    folders = [f for f in [tone_collection.configured_game_folder(),
                           *tone_collection.rocksmith_game_folders()] if f]
    return next((f for f in folders if (f / "gears.psarc").is_file()), None)


@router.get("/gear-ir/{key}")
def gear_ir(key: str) -> Response:
    """A cabinet's impulse response as a WAV, read from the player's own
    Rocksmith install (``gear_banks.cabinet_ir_for``) for the tone preview.
    Derived on this machine only and kept in the work folder; 404 with no game
    or no such cabinet. The key is a bare slug, matched against the game's
    cabinets, never used as a path before that."""
    from rockforge.infrastructure.packaging.gear.gear_banks import BankError, cabinet_ir_for

    if not key or not all(c.isalnum() or c == "_" for c in key) or len(key) > 100:
        raise HTTPException(404, "no such cabinet")
    game = _game_with_gears()
    if game is None:
        raise HTTPException(404, "no game found")
    try:
        found = cabinet_ir_for(game, key, Path(api.settings.work_dir) / "gear_ir")
    except (OSError, ValueError, BankError) as exc:
        log.info("impulse response of %s unreadable: %s", key, exc)
        found = None
    if found is None:
        raise HTTPException(404, "no impulse response for this cabinet")
    wav, level = found
    # how much louder than the game's median cabinet the game plays this one
    return Response(wav, media_type="audio/wav", headers={"X-Cabinet-Level-Db": f"{level:.2f}"})


@router.get("/gear-image/{key}")
def gear_image(key: str) -> FileResponse:
    """Serve a gear image for the tone editor, if one exists.

    Looks first in ``work_dir/gear_images/<key>.<ext>`` (the user's own
    override) then the bundled ``web/gear_images/<key>.<ext>`` shipped in the
    repo. 404 when absent in both; the UI then falls back to the generic panel.
    The key is sanitised to a bare slug so it can't escape the folder."""
    slug = "".join(c for c in key if c.isalnum() or c in "-_")
    if not slug:
        raise HTTPException(404, "no such gear image")
    for folder in api._gear_image_dirs():
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            candidate = folder / f"{slug}{ext}"
            if candidate.is_file():
                media = (
                    "image/jpeg" if ext in (".jpg", ".jpeg") else f"image/{ext[1:]}"
                )
                return FileResponse(candidate, media_type=media)
    raise HTTPException(404, "no gear image for this key")

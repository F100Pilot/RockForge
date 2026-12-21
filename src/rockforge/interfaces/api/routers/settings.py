"""The app's own settings and the machine: the UI language, the in-app
settings, re-enabling the GPU, the version, the system check and the gear
catalogue with its pictures."""

from __future__ import annotations

import contextlib
import hashlib
import json
import logging
import os
import re
import struct
import threading
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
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
def system_check(fresh: bool = False) -> SystemCheckOut:
    """What external software this machine has, and what each gap costs.

    RockForge ships almost none of its dependencies — Wwise cannot legally be
    redistributed, the ML stack is gigabytes, ffmpeg is better taken from the
    system. Each already degrades cleanly on its own, but the symptom always
    surfaces downstream and reads as a bug ("o PSARC não é jogável"), so this
    is the one place that names the cause instead.
    """
    from rockforge.infrastructure import diagnostics
    from rockforge.interfaces.worker.celery_app import _cuda_known_broken

    if fresh:  # «Verificar de novo»: ask the GPU, yt-dlp and the drives again
        diagnostics.clear_probe_cache()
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


class RenderQueue:
    """Who may render now. Each render has a work folder of its own, so ``slots``
    run at once; two requests for the same render (``key``) take turns, so the
    second finds it kept. Two WwiseCLI at once is not something Wwise promises: a
    render that failed beside another is tried again ``alone``."""

    def __init__(self, slots: int):
        self.slots = slots
        self._cond = threading.Condition()
        self._running: dict[str, list[int]] = {}  # key -> [done, total], its own steps
        self._company: set[str] = set()  # the running ones that had another beside them
        self._waiting = 0
        self._alone_waiting = 0
        self._alone = False

    def _may_start(self, key: str, alone: bool) -> bool:
        if key in self._running or self._alone:
            return False
        if alone:
            return not self._running
        return not self._alone_waiting and len(self._running) < self.slots

    @contextlib.contextmanager
    def turn(self, key: str, alone: bool = False) -> Iterator[None]:
        with self._cond:
            self._waiting += 1
            self._alone_waiting += alone
            try:
                self._cond.wait_for(lambda: self._may_start(key, alone))
            finally:
                self._waiting -= 1
                self._alone_waiting -= alone
            self._running[key] = [0, 0]
            self._alone = alone
            self._company.discard(key)
            if len(self._running) > 1:
                self._company.update(self._running)
        try:
            yield
        finally:
            with self._cond:
                del self._running[key]
                if alone:
                    self._alone = False
                self._cond.notify_all()

    def had_company(self, key: str) -> bool:
        """Whether the last render of ``key`` ran beside another."""
        with self._cond:
            return key in self._company

    def report(self, key: str, done: int, total: int) -> None:
        with self._cond:
            if key in self._running:
                self._running[key] = [done, total]

    def state(self) -> dict[str, int | bool]:
        """The steps (a Wwise run, the cabinet) of what runs now, added up."""
        with self._cond:
            steps = list(self._running.values())
            return {
                "active": bool(steps),
                "done": sum(d for d, _ in steps),
                "total": sum(t for _, t in steps),
                "waiting": self._waiting,
            }


_renders = RenderQueue(2 if (os.cpu_count() or 1) >= 4 else 1)
_cabinet_lock = threading.Lock()  # the impulse responses are kept in one folder
TONE_RENDER_MAX_BYTES = 48 * 1024 * 1024  # 16-bit mono at 48 kHz: a chart of ~8 minutes
TONE_RENDER_KEEP_BYTES = 1536 * 1024 * 1024  # the renders kept, oldest used dropped past this
_RENDER_KEY = re.compile(r"[A-Za-z0-9:_-]{1,128}")


def _prune_tone_renders(folder: Path, keep_bytes: int = TONE_RENDER_KEEP_BYTES) -> None:
    """Drop the renders used longest ago until the folder holds ``keep_bytes``."""
    wavs = sorted(folder.glob("*.wav"), key=lambda f: f.stat().st_mtime)
    total = sum(f.stat().st_size for f in wavs)
    for f in wavs:
        if total <= keep_bytes:
            break
        total -= f.stat().st_size
        f.unlink(missing_ok=True)
        f.with_suffix(".json").unlink(missing_ok=True)


@router.get("/tone-render")
def tone_render_available() -> dict[str, Any]:
    """Whether a tone can be played through the game's own effects here: the
    player's Wwise 2013 (whose plug-ins are the game's) and the game's gear."""
    from rockforge.infrastructure.packaging.gear.wwise2013 import find_wwise2013

    root = find_wwise2013()
    game = _game_with_gears()
    return {"available": bool(root and game), "wwise2013": root is not None,
            "game": game is not None}


@router.get("/tone-render/progress")
def tone_render_progress() -> dict[str, int | bool]:
    """Where the renders now running are: ``done`` of ``total`` steps (``active``
    false: none running)."""
    return _renders.state()


@router.post("/tone-render")
def tone_render(
    tone: str = Form(...),
    dry: UploadFile = File(...),
    phrase: str = Form("guitar"),
    key: str = Form(""),
    stereo: str = Form(""),
) -> Response:
    """The notes in ``dry`` (a 16-bit WAV the preview made) played through
    ``tone`` (its gear and knobs) by the player's Wwise 2013 with the PC game's
    own effects (``tone_render``), as a 32-bit float WAV: mono, or with ``stereo``
    ("1"/"true") two channels (left, right) when the tone has effects after the
    cabinet (delay, reverb, chorus: the width the game has; the pedals, the amp
    and the cabinet stay mono), else still one. ``X-Render-Channels`` says how many
    the WAV has; what could not be rendered is in ``X-Render-Skipped``. Kept in the
    work folder by tone and by what was played (and by ``stereo``): the preview's
    ``phrase`` ("guitar"/"bass", its pluck is noise, so never the same bytes),
    else ("custom": a part of the score, the player's DI) the caller's ``key`` for
    those notes, else the bytes."""
    from rockforge.infrastructure.packaging.gear import gear_banks
    from rockforge.infrastructure.packaging.gear import tone_render as tr
    from rockforge.infrastructure.packaging.gear.wwise2013 import WwiseRenderError, find_wwise2013

    root = find_wwise2013()
    game = _game_with_gears()
    if root is None or game is None:
        raise HTTPException(
            404,
            i18n.tr(
                "Não há aqui o Wwise 2013 ou o Rocksmith 2014.",
                "Wwise 2013 or Rocksmith 2014 is not here.",
            ),
        )
    try:
        tone_dict = json.loads(tone)
        if not isinstance(tone_dict, dict):
            raise ValueError
    except ValueError as exc:
        raise HTTPException(422, "tone is not a JSON object") from exc
    data = dry.file.read(TONE_RENDER_MAX_BYTES + 1)
    if len(data) > TONE_RENDER_MAX_BYTES:
        raise HTTPException(
            413,
            i18n.tr(
                "A música é longa demais para um render (máximo cerca de 8 minutos).",
                "The song is too long for one render (about 8 minutes at most).",
            ),
        )
    try:
        samples = tr.read_wav16(data)
    except Exception as exc:  # noqa: BLE001 - any unreadable upload is the caller's
        raise HTTPException(422, "dry is not a 16-bit WAV") from exc
    work = Path(api.settings.work_dir)
    if phrase in ("guitar", "bass"):
        played = phrase
    elif phrase == "custom":
        if key and not _RENDER_KEY.fullmatch(key):
            raise HTTPException(422, "key is 1-128 letters, digits, ':', '_' or '-'")
        played = f"key:{key}" if key else "sha1:" + hashlib.sha1(data).hexdigest()
    else:
        raise HTTPException(422, "phrase is guitar, bass or custom")
    want_stereo = stereo.strip().lower() in ("1", "true")
    kept = work / "tone_render" / f"{tr.tone_key(tone_dict, played, want_stereo)}.wav"
    note = kept.with_suffix(".json")
    if not (kept.is_file() and note.is_file()):
        def cabinet_ir(key: str) -> tuple[Sequence[float], float] | None:
            with _cabinet_lock:
                found = gear_banks.cabinet_ir_for(game, key, work / "gear_ir")
            return (tr.read_wav16(found[0]), found[1]) if found else None

        def render() -> tuple[list[Sequence[float]], list[str]]:
            def report(done: int, total: int) -> None:
                _renders.report(kept.name, done, total)

            cache = work / "wwise2013"
            if want_stereo:
                return tr.render_tone_channels(
                    tone_dict, samples, game, root, cache, cabinet_ir, report, stereo=True
                )
            mono, skipped = tr.render_tone(
                tone_dict, samples, game, root, cache, cabinet_ir, report
            )
            return [mono], skipped

        def render_and_keep(alone: bool) -> None:
            with _renders.turn(kept.name, alone):
                if kept.is_file() and note.is_file():  # the same render, while this one waited
                    return
                out, skipped = render()
                kept.parent.mkdir(parents=True, exist_ok=True)
                tr.write_f32(kept, out[0], right=out[1] if len(out) > 1 else None)
                note.write_text(json.dumps(skipped), encoding="utf-8")
                _prune_tone_renders(kept.parent)

        failures = (WwiseRenderError, OSError, ValueError)
        try:
            try:
                render_and_keep(alone=False)
            except failures as exc:
                if not _renders.had_company(kept.name):
                    raise
                log.info("tone render failed beside another, once more alone: %s", exc)
                render_and_keep(alone=True)
        except failures as exc:
            log.info("tone render failed: %s", exc)
            raise HTTPException(
                502,
                i18n.tr(
                    "o Wwise não o conseguiu renderizar: {err}",
                    "Wwise could not render it: {err}",
                ).format(err=exc),
            ) from exc
    skipped = json.loads(note.read_text(encoding="utf-8"))
    os.utime(kept)  # used now: the last to be dropped
    body = kept.read_bytes()
    channels = struct.unpack_from("<H", body, 22)[0]  # the WAV's own header
    return Response(body, media_type="audio/wav",
                    headers={"X-Render-Skipped": json.dumps(skipped, ensure_ascii=True),
                             "X-Render-Channels": str(channels)})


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

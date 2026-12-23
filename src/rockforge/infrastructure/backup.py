"""A copy of every project in a folder the user chose — the one Google Drive
(or OneDrive, Dropbox…) keeps in step with the internet, or another disk.

Everything a project is made of lives in one work folder, and one emptied
folder has already cost a user all their songs. The copy is the ordinary
``.rfproj`` (``project_archive``), so any RockForge opens it; RockForge only
writes it into the folder — sending it anywhere is the Drive program's work.

- **One file per song, not per version.** Each rebuild makes a new job;
  they share a ``backup_id`` (``params``), and only the newest version that
  finished building is copied, so a failed build never replaces a good one.
- **Only a file this RockForge wrote is ever replaced or removed**
  (:func:`_is_mine`): the file carries its ``backup_id`` and the moment it was
  written, and both must be what was recorded here. Anything else — another
  song of the same name, the same song saved since by another computer — is
  left alone and the copy goes beside it as "… (2)".
- Deleting a project never touches its copy.

State: the choices in ``work_dir/backup.json``; what was written, one small
file per song in ``work_dir/backup/`` (the worker and the API both write, and
one shared file would lose one's record to the other); the last failure in
``work_dir/backup_error.json``.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import shutil
import sys
import threading
import uuid
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, cast

from sqlalchemy import select

from rockforge import config
from rockforge._atomic import write_text_atomic
from rockforge.i18n import tr
from rockforge.infrastructure import project_archive
from rockforge.infrastructure.db.models import Job, JobStatus
from rockforge.infrastructure.project_files import project_files, separated_stems

logger = logging.getLogger(__name__)

SUBFOLDER = "RockForge"
MAX_LISTED = 2000
# How Google Drive for desktop names the user's own Drive, by language.
DRIVE_NAMES = ("My Drive", "O meu disco", "Meu Drive", "Mi unidad", "Mon Drive",
               "Meine Ablage", "Il mio Drive", "Mijn Drive", "Mój dysk", "Мой диск")

SessionFactory = Callable[[], Any]


class BackupError(Exception):
    """The folder cannot be used, in the user's words. Both languages, because
    it is stored: the worker has no user's language, and the page may change."""

    def __init__(self, pt: str, en: str) -> None:
        super().__init__(tr(pt, en))
        self.texts = {"pt": pt, "en": en}


# --- choices and state ------------------------------------------------------

def _work() -> Path:
    return config.settings.work_dir


def _read(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def config_state() -> dict[str, Any]:
    raw = _read(_work() / "backup.json")
    folder = raw.get("folder")
    return {"folder": folder if isinstance(folder, str) else "",
            "auto": raw.get("auto") is not False,
            "stems": raw.get("stems") is True}


def _record_path(backup_id: str) -> Path:
    return _work() / "backup" / f"{backup_id}.json"


def _set_error(error: BackupError | None) -> None:
    path = _work() / "backup_error.json"
    if error is not None:
        write_text_atomic(path, json.dumps({**error.texts, "at": _now()}))
    else:
        path.unlink(missing_ok=True)


def last_error() -> str:
    stored = _read(_work() / "backup_error.json")
    pt, en = stored.get("pt"), stored.get("en")
    return tr(pt, en) if isinstance(pt, str) and isinstance(en, str) else ""


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def target_dir(folder: str) -> Path:
    """Where the copies go: ``RockForge`` in the chosen folder, or the folder
    itself when that is its name (a folder an earlier RockForge made)."""
    root = Path(folder)
    return root if root.name.lower() == SUBFOLDER.lower() else root / SUBFOLDER


def _usable(folder: str) -> Path:
    """The copies' folder, made and tried; BackupError when it cannot be used."""
    root = Path(folder)
    if not root.is_absolute() or not root.is_dir():
        raise BackupError(
            f"a pasta do backup não está acessível: {folder} — o Google Drive está aberto?",
            f"the backup folder cannot be reached: {folder} — is Google Drive running?")
    target = target_dir(folder)
    work = _work().resolve()
    resolved = target.resolve()
    if resolved == work or work in resolved.parents or resolved in work.parents:
        raise BackupError(
            "essa é a pasta onde o RockForge trabalha: escolhe outra, ou a cópia perde-se com ela",
            "that is the folder RockForge works in: choose another, or the copy is lost with it")
    probe = target / f".rockforge-{uuid.uuid4().hex}.part"
    try:
        target.mkdir(exist_ok=True)
        probe.write_bytes(b"")
        probe.unlink()
    except OSError as exc:
        raise BackupError(f"não se consegue escrever nessa pasta: {exc.strerror or exc}",
                             f"cannot write in that folder: {exc.strerror or exc}") from exc
    return target


def update(*, folder: str | None = None, auto: bool | None = None,
           stems: bool | None = None) -> dict[str, Any]:
    state = config_state()
    if folder is not None:
        folder = folder.strip().strip('"')
        if folder:
            _usable(folder)
        state["folder"] = folder
        _set_error(None)
    if auto is not None:
        state["auto"] = auto
    if stems is not None:
        state["stems"] = stems
    write_text_atomic(_work() / "backup.json", json.dumps(state, indent=2))
    return state


def suggested_folders() -> list[str]:
    """Google Drive for desktop's folders on this computer: the drive it mounts
    (``G:/My Drive``), or a folder of the user's own."""
    from rockforge.infrastructure.tone_collection import _drives

    home = Path.home()
    candidates = [root / name for root in [*_drives(), home, home / "Google Drive"]
                  for name in DRIVE_NAMES]
    candidates.append(home / "Google Drive")
    if sys.platform == "darwin":
        cloud = home / "Library" / "CloudStorage"
        candidates += [d / n for d in sorted(cloud.glob("GoogleDrive-*")) for n in DRIVE_NAMES]
    found: list[str] = []
    for path in candidates:
        try:
            if path.is_dir() and str(path) not in found:
                found.append(str(path))
        except OSError:
            continue
    if len(found) > 1:  # "Google Drive" itself only when nothing inside it is the Drive
        found = [f for f in found if f != str(home / "Google Drive")] or found
    return found


# --- which songs, which version ---------------------------------------------

def _params(job: Job) -> dict[str, Any]:
    return cast("dict[str, Any]", job.params or {})


def _id_of(job: Job) -> str | None:
    value = _params(job).get("backup_id")
    return value if isinstance(value, str) and project_archive.BACKUP_ID.match(value) else None


@dataclass
class Song:
    """Every version of one song here."""

    versions: list[Job]

    @property
    def backup_id(self) -> str | None:
        return next((i for i in map(_id_of, self.versions) if i), None)

    @property
    def newest(self) -> Job | None:
        """The newest version that finished building."""
        done = [j for j in self.versions if j.status == JobStatus.COMPLETED]
        return max(done, key=lambda j: j.created_at) if done else None


def songs(session: Any) -> list[Song]:
    jobs = {j.id: j for j in session.scalars(select(Job).where(Job.source_type == "gp"))}

    def root(job: Job) -> str:
        """What the versions of a song share: the ``backup_id`` of the nearest
        version that has one, else the first version in the chain."""
        seen: set[str] = set()
        while True:
            own = _id_of(job)
            if own:
                return own
            seen.add(job.id)
            parent = jobs.get(str(_params(job).get("rebuilt_from") or ""))
            if parent is None or parent.id in seen:
                return job.id
            job = parent

    grouped: dict[str, list[Job]] = {}
    for job in jobs.values():
        grouped.setdefault(root(job), []).append(job)
    return [Song(v) for v in grouped.values()]


def id_in_use(session: Any, backup_id: str) -> bool:
    return any(s.backup_id == backup_id for s in songs(session))


def _give_id(session: Any, song: Song) -> str:
    """A new ``backup_id`` on every version of the song (a rebuild of any of
    them inherits it)."""
    new = uuid.uuid4().hex
    for job in song.versions:
        session.refresh(job, attribute_names=["params"])
        job.params = {**_params(job), "backup_id": new}
    session.commit()
    return new


# --- writing ----------------------------------------------------------------

def _meta(job: Job) -> dict[str, Any]:
    return {"title": job.title, "artist": job.artist, "album": job.album, "year": job.year,
            "source_type": job.source_type}


def _files(job: Job, stems: bool) -> project_archive.ProjectFiles | None:
    recording, score, cover = project_files(job, _work())
    if recording is None or score is None:
        return None
    found = separated_stems(job.id, _params(job), _work(), drums=True) if stems else {}
    return project_archive.ProjectFiles(recording, score, cover, found)


def _fingerprint(job: Job, files: project_archive.ProjectFiles) -> str:
    """Changes when anything the copy holds does."""
    paths = [files.recording, files.score, *([files.cover] if files.cover else []),
             *(files.stems[n] for n in sorted(files.stems))]
    stats = [p.stat() for p in paths]
    data = json.dumps([_meta(job), project_archive.portable_params(_params(job)),
                       [[p.name, s.st_size, s.st_mtime_ns]
                        for p, s in zip(paths, stats, strict=True)]],
                      sort_keys=True, default=str)
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def _manifest(path: Path) -> dict[str, Any]:
    """A project file's description; {} when it is not one."""
    try:
        with zipfile.ZipFile(path) as zf:
            info = zf.getinfo(project_archive.MANIFEST)
            if info.file_size > project_archive.MAX_MANIFEST_BYTES:
                return {}
            data = json.loads(zf.read(info).decode("utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError, KeyError, RuntimeError, NotImplementedError,
            zipfile.BadZipFile):
        return {}


def _is_mine(path: Path, backup_id: str, record: dict[str, Any]) -> bool:
    """The file this RockForge last wrote (or restored) for this song."""
    found = _manifest(path)
    return (found.get("backup_id") == backup_id
            and bool(record.get("stamp"))
            and found.get("exported_at") == record.get("stamp"))


def _numbered(name: str) -> list[str]:
    stem = name.removesuffix(project_archive.SUFFIX)
    return [name, *(f"{stem} ({n}){project_archive.SUFFIX}" for n in range(2, 100))]


_lock = threading.RLock()  # one copy at a time in this process


def _save_song(session: Any, song: Song, target: Path, stems: bool) -> bool:
    """Copy one song if it changed; True when a file was written. Raises
    OSError when the folder fails."""
    job = song.newest
    files = _files(job, stems) if job is not None else None
    if job is None or files is None:
        return False
    backup_id = song.backup_id
    record = _read(_record_path(backup_id)) if backup_id else {}
    mark = _fingerprint(job, files)
    current = target / Path(str(record.get("file") or "-")).name
    here = current.is_file()
    if here and record.get("fingerprint") == mark and current.stat().st_size == record.get("size"):
        return False
    mine = here and backup_id is not None and _is_mine(current, backup_id, record)
    if backup_id is None or (here and not mine):
        # First copy — or the file was saved since by another computer, whose
        # work must not be written over: this song goes on in a file of its own.
        backup_id, record, mine = _give_id(session, song), {}, False
    names = _numbered(project_archive.file_name(job.artist, job.title))
    # Compared as a Windows disk does, whatever this one is.
    taken = {p.name.casefold() for p in target.iterdir()}
    if mine and current.name in names:
        name = current.name
    else:
        name = next(n for n in names if n.casefold() not in taken)
    exports = _work() / "exports"
    exports.mkdir(parents=True, exist_ok=True)
    local = exports / f"backup-{uuid.uuid4().hex}{project_archive.SUFFIX}"
    partial = target / f".{name}.part"
    try:
        stamp = project_archive.write_project(
            local, job=_meta(job), params=_params(job), files=files, backup_id=backup_id)
        shutil.copyfile(local, partial)
        os.replace(partial, target / name)
    finally:
        local.unlink(missing_ok=True)
        _quiet_unlink(partial)
    write_text_atomic(_record_path(backup_id), json.dumps({
        "file": name, "size": (target / name).stat().st_size, "stamp": stamp,
        "fingerprint": mark, "at": _now(), "job": job.id}))
    if mine and current.name != name:
        _quiet_unlink(current)  # the title changed: the copy under the old one
    return True


def _quiet_unlink(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logger.warning("backup: could not remove %s", path.name)


def _open_target() -> Path:
    folder = config_state()["folder"]
    if not folder:
        raise BackupError("escolhe primeiro a pasta do backup em Definições → Backup",
                             "choose the backup folder first in Settings → Backup")
    return _usable(str(folder))


def _failed(exc: Exception) -> BackupError:
    """Record a failure and hand it back in the user's words."""
    why = getattr(exc, "strerror", None) or str(exc)
    error = exc if isinstance(exc, BackupError) else BackupError(
        f"não foi possível guardar o backup: {why}", f"the backup could not be saved: {why}")
    logger.warning("backup failed: %s", error.texts["en"])
    _set_error(error)
    return error


def backup_job(session_factory: SessionFactory, job_id: str) -> bool:
    """Copy the song this version belongs to. True when a file was written;
    BackupError (also recorded) when the folder cannot take it."""
    with _lock:
        try:
            target = _open_target()
            with session_factory() as session:
                song = next((s for s in songs(session)
                             if any(j.id == job_id for j in s.versions)), None)
                wrote = (_save_song(session, song, target, config_state()["stems"])
                         if song is not None else False)
        except (BackupError, OSError) as exc:
            raise _failed(exc) from exc
        _set_error(None)
        return wrote


# --- the whole lot, in the background ---------------------------------------

_run: dict[str, Any] = {"running": False, "done": 0, "total": 0, "current": ""}
_run_lock = threading.Lock()


def busy() -> bool:
    return bool(_run["running"])


def backup_all(session_factory: SessionFactory) -> int:
    """Copy every song that changed; how many files were written."""
    written = 0
    try:
        with _lock:
            target = _open_target()
            for left in target.glob(f".*{project_archive.SUFFIX}.part"):
                _quiet_unlink(left)  # a copy cut short by closing the app
        with session_factory() as session:
            todo = songs(session)
            _run["total"] = len(todo)
            for n, song in enumerate(todo):
                newest = song.newest
                _run.update(done=n, current=newest.title if newest else "")
                with _lock:
                    written += _save_song(session, song, target, config_state()["stems"])
    except (BackupError, OSError) as exc:
        _failed(exc)
        return written
    _set_error(None)
    return written


def start_all(session_factory: SessionFactory) -> bool:
    """``backup_all`` on a thread; False when one is already running."""
    with _run_lock:
        if _run["running"]:
            return False
        _run.update(running=True, done=0, total=0, current="")

    def work() -> None:
        try:
            backup_all(session_factory)
        except Exception as exc:
            logger.exception("backup failed")
            _failed(exc)
        finally:
            _run.update(running=False, current="")

    threading.Thread(target=work, name="backup", daemon=True).start()
    return True


# --- what there is ----------------------------------------------------------

def job_status(session: Any, job_id: str) -> dict[str, Any]:
    """The copy of the song this version belongs to: when it was saved, and
    whether anything changed since."""
    folder = str(config_state()["folder"])
    out: dict[str, Any] = {"enabled": bool(folder), "saved_at": None, "current": False,
                           "file": None}
    song = next((s for s in songs(session) if any(j.id == job_id for j in s.versions)), None)
    return {**out, **_song_status(song, folder)} if folder and song is not None else out


def _song_status(song: Song, folder: str) -> dict[str, Any]:
    out: dict[str, Any] = {"saved_at": None, "current": False, "file": None}
    if not song.backup_id:
        return out
    record = _read(_record_path(song.backup_id))
    name = Path(str(record.get("file") or "-")).name
    try:
        if not (target_dir(folder) / name).is_file():
            return out
    except OSError:
        return out
    newest = song.newest
    files = _files(newest, config_state()["stems"]) if newest else None
    return {"saved_at": record.get("at"), "file": name,
            "current": bool(newest and files
                            and _fingerprint(newest, files) == record.get("fingerprint"))}


def status(session: Any) -> dict[str, Any]:
    state = config_state()
    folder = str(state["folder"])
    counted = [s for s in songs(session) if s.newest is not None]
    saved = 0
    missing: list[str] = []
    last: str | None = None
    for song in counted:
        newest = cast(Job, song.newest)
        if _files(newest, False) is None:
            missing.append(newest.title)
        info = _song_status(song, folder) if folder else {"saved_at": None, "current": False}
        saved += bool(info["saved_at"] and info["current"])
        if info["saved_at"] and (last is None or info["saved_at"] > last):
            last = info["saved_at"]
    return {
        **state,
        "target": str(target_dir(folder)) if folder else "",
        "suggested": [] if folder else suggested_folders(),
        "songs": len(counted), "saved": saved, "missing_files": missing,
        "last_at": last, "error": last_error() if folder else "",
        **{k: _run[k] for k in ("running", "done", "total", "current")},
    }


def list_files(session: Any) -> list[dict[str, Any]]:
    """The copies in the folder, by song; ``here`` when a project of this
    RockForge is saved in it."""
    target = _open_target()
    ids = {s.backup_id for s in songs(session)}
    out: list[dict[str, Any]] = []
    for path in sorted(target.glob(f"*{project_archive.SUFFIX}"),
                       key=lambda p: p.name.casefold())[:MAX_LISTED]:
        found = _manifest(path)
        raw = found.get("job")
        job = raw if isinstance(raw, dict) else {}
        if found.get("format") != project_archive.FORMAT:
            continue
        out.append({
            "name": path.name, "size_bytes": path.stat().st_size,
            "title": str(job.get("title") or path.stem)[:255],
            "artist": str(job.get("artist") or "")[:255],
            "saved_at": str(found.get("exported_at") or "")[:40],
            "here": found.get("backup_id") in ids and found.get("backup_id") is not None,
        })
    return out


def fetch(name: str, dest: Path) -> None:
    """Copy one listed file to ``dest``. ``name`` is a bare file name of the
    folder's own listing, never a path."""
    target = _open_target()
    source = next((p for p in target.glob(f"*{project_archive.SUFFIX}") if p.name == name), None)
    if source is None or re.search(r"[/\\]", name):
        raise BackupError("esse ficheiro já não está na pasta do backup",
                             "that file is no longer in the backup folder")
    try:
        if source.stat().st_size > project_archive.MAX_TOTAL_BYTES:
            raise BackupError("o projeto é demasiado grande", "the project is too large")
        shutil.copyfile(source, dest)
    except OSError as exc:
        dest.unlink(missing_ok=True)
        raise BackupError(f"não se consegue ler o ficheiro: {exc.strerror or exc}",
                             f"the file cannot be read: {exc.strerror or exc}") from exc


def adopt(backup_id: str, name: str, stamp: str) -> None:
    """A restored project goes on being saved in the file it came from."""
    write_text_atomic(_record_path(backup_id), json.dumps({
        "file": name, "stamp": stamp, "at": _now()}))

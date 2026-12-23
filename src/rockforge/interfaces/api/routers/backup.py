"""The copies of the projects in the folder the user chose (Google Drive's, or
any other), and bringing one back (``infrastructure/backup.py``)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException

from rockforge import i18n
from rockforge.infrastructure import backup, project_archive
from rockforge.interfaces.api import app as api
from rockforge.interfaces.api.routers.jobs import project_from_archive
from rockforge.interfaces.api.schemas import (
    BackupFileOut,
    BackupIn,
    BackupOut,
    BackupRestoreIn,
    JobBackupOut,
    JobOut,
)

router = APIRouter()


def _status() -> BackupOut:
    with api._session_factory() as session:
        return BackupOut(**backup.status(session))


@router.get("/backup", response_model=BackupOut)
def get_backup() -> BackupOut:
    return _status()


@router.put("/backup", response_model=BackupOut)
def set_backup(body: BackupIn) -> BackupOut:
    """Stored at once; a folder just chosen gets every song straight away."""
    try:
        state = backup.update(folder=body.folder, auto=body.auto, stems=body.stems)
    except backup.BackupError as exc:
        raise HTTPException(422, str(exc)) from exc
    if state["folder"] and state["auto"]:
        backup.start_all(api._session_factory)
    return _status()


@router.post("/backup/run", response_model=BackupOut, status_code=202)
def run_backup() -> BackupOut:
    if not backup.config_state()["folder"]:
        raise HTTPException(409, i18n.tr("escolhe primeiro a pasta do backup",
                                         "choose the backup folder first"))
    backup.start_all(api._session_factory)
    return _status()


@router.get("/jobs/{job_id}/backup", response_model=JobBackupOut)
def job_backup(job_id: str) -> JobBackupOut:
    with api._session_factory() as session:
        api._job_or_404(session, job_id)
        return JobBackupOut(**backup.job_status(session, job_id))


@router.post("/jobs/{job_id}/backup", response_model=JobBackupOut)
def save_job_backup(job_id: str) -> JobBackupOut:
    """Copy this song now (its newest version that finished building)."""
    with api._session_factory() as session:
        api._job_or_404(session, job_id)
    try:
        backup.backup_job(api._session_factory, job_id)
    except backup.BackupError as exc:
        raise HTTPException(409, str(exc)) from exc
    return job_backup(job_id)


@router.get("/backup/files", response_model=list[BackupFileOut])
def backup_files() -> list[BackupFileOut]:
    try:
        with api._session_factory() as session:
            return [BackupFileOut(**f) for f in backup.list_files(session)]
    except (backup.BackupError, OSError) as exc:
        raise HTTPException(409, str(exc)) from exc


@router.post("/backup/restore", response_model=JobOut, status_code=202)
def restore_backup(body: BackupRestoreIn) -> JobOut:
    """One copy becomes a project again, built from what it carries."""
    uploads = api.settings.work_dir / "uploads"
    uploads.mkdir(parents=True, exist_ok=True)
    archive = uploads / f"import-{uuid.uuid4()}{project_archive.SUFFIX}"
    try:
        backup.fetch(body.name, archive)
    except backup.BackupError as exc:
        raise HTTPException(409, str(exc)) from exc
    return project_from_archive(archive, backup_name=body.name)

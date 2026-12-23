"""The copies in the backup folder: one per song, only the newest version that
was built, and never over a file RockForge did not write."""

from __future__ import annotations

import importlib
import json
import zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from rockforge.infrastructure.db.models import Job, JobStatus, make_session_factory


@pytest.fixture()
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.setenv("ROCKFORGE_WORK_DIR", str(tmp_path / "work"))
    monkeypatch.setenv("ROCKFORGE_DATABASE_URL", f"sqlite:///{tmp_path}/t.db")
    import rockforge.config as config

    importlib.reload(config)
    (tmp_path / "work").mkdir()
    drive = tmp_path / "drive"
    drive.mkdir()

    class Env:
        work = tmp_path / "work"
        root = drive
        target = drive / "RockForge"
        factory = make_session_factory(f"sqlite:///{tmp_path}/t.db")
        n = 0

        def job(self, title: str = "Rio", *, status: JobStatus = JobStatus.COMPLETED,
                **params: Any) -> str:
            self.n += 1
            source = self.work / f"rec{self.n}.wav"
            source.write_bytes(b"recording")
            score = self.work / f"s{self.n}.gp5"
            score.write_bytes(b"score")
            with self.factory() as s:
                job = Job(source=str(source), source_type="gp", title=title, artist="Banda",
                          status=status, params={"gp_path": str(score), **params},
                          created_at=datetime(2026, 1, 1, tzinfo=UTC) + timedelta(hours=self.n))
                s.add(job)
                s.commit()
                return job.id

        def edit(self, job_id: str, **changes: Any) -> None:
            with self.factory() as s:
                job = s.get(Job, job_id)
                for k, v in changes.items():
                    if k == "params":
                        job.params = {**job.params, **v}
                    else:
                        setattr(job, k, v)
                s.commit()

        def params(self, job_id: str) -> dict[str, Any]:
            with self.factory() as s:
                return dict(s.get(Job, job_id).params)

        def files(self) -> list[str]:
            return sorted(p.name for p in self.target.iterdir())

        def manifest(self, name: str) -> dict[str, Any]:
            with zipfile.ZipFile(self.target / name) as zf:
                return json.loads(zf.read("project.json"))

    from rockforge.infrastructure import backup

    e = Env()
    backup.update(folder=str(drive))
    return e


def _save(env: Any, job_id: str) -> bool:
    from rockforge.infrastructure import backup

    return backup.backup_job(env.factory, job_id)


def test_a_song_has_one_copy_however_many_versions(env: Any) -> None:
    first = env.job(offset_s=1.0)
    assert _save(env, first)
    assert env.files() == ["Banda - Rio.rfproj"]
    second = env.job(rebuilt_from=first, offset_s=2.0,
                     backup_id=env.params(first)["backup_id"])
    assert _save(env, second)
    assert env.files() == ["Banda - Rio.rfproj"]
    assert env.manifest("Banda - Rio.rfproj")["params"]["offset_s"] == 2.0
    # Asked for from the old version: the song's newest one is what is kept.
    assert not _save(env, first)
    assert env.manifest("Banda - Rio.rfproj")["params"]["offset_s"] == 2.0


def test_versions_made_before_the_first_backup_are_one_song(env: Any) -> None:
    from rockforge.infrastructure import backup

    first = env.job()
    second = env.job(rebuilt_from=first)
    assert backup.backup_all(env.factory) == 1
    assert env.params(first)["backup_id"] == env.params(second)["backup_id"]


def test_a_failed_build_never_replaces_a_good_copy(env: Any) -> None:
    good = env.job(offset_s=1.0)
    _save(env, good)
    bad = env.job(rebuilt_from=good, offset_s=9.0, status=JobStatus.FAILED,
                  backup_id=env.params(good)["backup_id"])
    assert not _save(env, bad)
    assert env.manifest("Banda - Rio.rfproj")["params"]["offset_s"] == 1.0


def test_another_file_of_the_same_name_is_left_alone(env: Any) -> None:
    env.target.mkdir(exist_ok=True)
    (env.target / "banda - rio.rfproj").write_bytes(b"not ours")
    job = env.job()
    _save(env, job)
    assert env.files() == ["Banda - Rio (2).rfproj", "banda - rio.rfproj"]
    assert (env.target / "banda - rio.rfproj").read_bytes() == b"not ours"
    env.edit(job, params={"offset_s": 3.0})
    assert _save(env, job)  # and it stays in its own file from then on
    assert env.files() == ["Banda - Rio (2).rfproj", "banda - rio.rfproj"]


def test_a_copy_saved_since_by_another_computer_is_not_written_over(env: Any) -> None:
    from rockforge.infrastructure import project_archive

    job = env.job()
    _save(env, job)
    mine = env.target / "Banda - Rio.rfproj"
    with env.factory() as s:
        row = s.get(Job, job)
        project_archive.write_project(
            mine, job={"title": "Rio", "artist": "Banda"}, params={"offset_s": 7.0},
            files=project_archive.ProjectFiles(Path(row.source), Path(row.params["gp_path"]),
                                               None, {}),
            backup_id=row.params["backup_id"])
    env.edit(job, params={"offset_s": 3.0})
    assert _save(env, job)
    assert env.manifest("Banda - Rio.rfproj")["params"]["offset_s"] == 7.0
    assert env.manifest("Banda - Rio (2).rfproj")["params"]["offset_s"] == 3.0


def test_a_new_title_moves_the_copy(env: Any) -> None:
    job = env.job()
    _save(env, job)
    env.edit(job, title="Rio de Luz")
    assert _save(env, job)
    assert env.files() == ["Banda - Rio de Luz.rfproj"]


def test_only_what_changed_is_copied_again(env: Any) -> None:
    job = env.job()
    assert _save(env, job)
    assert not _save(env, job)
    env.edit(job, params={"tone_notes": "LEAD: 0:10"})
    assert _save(env, job)
    (env.target / "Banda - Rio.rfproj").unlink()  # deleted from the Drive
    assert _save(env, job)
    assert env.files() == ["Banda - Rio.rfproj"]


def test_the_separated_instruments_go_only_when_asked(env: Any) -> None:
    from rockforge.infrastructure import backup

    stem = env.work / "guitar.wav"
    stem.write_bytes(b"RIFFxxxxWAVE")
    job = env.job(stems={"guitar": str(stem)})
    _save(env, job)
    assert env.manifest("Banda - Rio.rfproj")["files"]["stems"] == {}
    backup.update(stems=True)
    assert _save(env, job)
    assert list(env.manifest("Banda - Rio.rfproj")["files"]["stems"]) == ["guitar"]


def test_a_folder_that_went_away_is_said_and_recovers(env: Any) -> None:
    from rockforge import i18n
    from rockforge.infrastructure import backup

    job = env.job()
    away = env.root.with_name("away")
    env.root.rename(away)
    with pytest.raises(backup.BackupError):
        _save(env, job)
    with env.factory() as s:
        # In the page's language now, whatever it was when the build failed.
        for lang, words in (("en", "cannot be reached"), ("pt", "não está acessível")):
            token = i18n.use(lang)
            assert words in backup.status(s)["error"]
            i18n.reset(token)
    assert not env.root.exists()  # never made up: it would not be the Drive
    away.rename(env.root)
    assert _save(env, job)
    with env.factory() as s:
        state = backup.status(s)
    assert state["error"] == "" and (state["songs"], state["saved"]) == (1, 1)


def test_the_folders_that_cannot_hold_a_backup_are_refused(env: Any, tmp_path: Path) -> None:
    from rockforge.infrastructure import backup

    for bad in (str(tmp_path / "nowhere"), "relative", str(env.work), str(env.work / "x")):
        with pytest.raises(backup.BackupError):
            backup.update(folder=bad)
    # Documents, whose RockForge folder IS the work folder.
    parent = tmp_path / "docs"
    (parent / "RockForge").mkdir(parents=True)
    import rockforge.config as config

    config.settings.work_dir = parent / "RockForge"
    with pytest.raises(backup.BackupError):
        backup.update(folder=str(parent))


def test_a_song_whose_files_are_gone_is_named_and_the_others_are_saved(env: Any) -> None:
    from rockforge.infrastructure import backup

    gone = env.job("Perdida")
    with env.factory() as s:
        Path(s.get(Job, gone).source).unlink()
    env.job("Rio")
    assert backup.backup_all(env.factory) == 1
    with env.factory() as s:
        state = backup.status(s)
    assert state["missing_files"] == ["Perdida"] and state["error"] == ""


def test_a_copy_cut_short_leaves_no_half_file_behind(env: Any) -> None:
    from rockforge.infrastructure import backup

    env.target.mkdir(exist_ok=True)
    (env.target / ".Banda - Outra.rfproj.part").write_bytes(b"half")
    env.job()
    backup.backup_all(env.factory)
    assert env.files() == ["Banda - Rio.rfproj"]


def test_google_drives_folder_is_found_on_its_drive(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from rockforge.infrastructure import backup, tone_collection

    (tmp_path / "G" / "O meu disco").mkdir(parents=True)
    (tmp_path / "home").mkdir()
    monkeypatch.setattr(tone_collection, "_drives", lambda: [tmp_path / "G"])
    monkeypatch.setattr(Path, "home", lambda: tmp_path / "home")
    assert backup.suggested_folders() == [str(tmp_path / "G" / "O meu disco")]

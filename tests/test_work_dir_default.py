"""The work folder lives in Documents, never Downloads (2026-12-20: a user's
Downloads was emptied and every project's files went with it)."""

from __future__ import annotations

from pathlib import Path

from rockforge.config import default_work_dir


def test_a_new_install_keeps_its_projects_in_documents(tmp_path: Path) -> None:
    home, docs = tmp_path / "home", tmp_path / "home" / "Documents"
    assert default_work_dir(home, docs) == docs / "RockForge"
    assert not (docs / "RockForge").exists()  # created by the app when it writes


def test_a_work_folder_still_in_downloads_is_moved_to_documents(tmp_path: Path) -> None:
    home, docs = tmp_path / "home", tmp_path / "home" / "Documents"
    old = home / "Downloads" / "RockForge"
    (old / "job1" / "bundle").mkdir(parents=True)
    (old / "settings.json").write_text("{}")

    assert default_work_dir(home, docs) == docs / "RockForge"
    assert not old.exists()
    assert (docs / "RockForge" / "settings.json").read_text() == "{}"
    assert (docs / "RockForge" / "job1" / "bundle").is_dir()
    # Asked again, nothing moves and the same place is answered.
    assert default_work_dir(home, docs) == docs / "RockForge"


def test_documents_already_in_use_wins_and_downloads_is_left_alone(tmp_path: Path) -> None:
    home, docs = tmp_path / "home", tmp_path / "home" / "Documents"
    old = home / "Downloads" / "RockForge"
    old.mkdir(parents=True)
    (docs / "RockForge").mkdir(parents=True)
    assert default_work_dir(home, docs) == docs / "RockForge"
    assert old.is_dir()


def test_a_move_that_fails_keeps_using_the_old_folder(tmp_path: Path, monkeypatch) -> None:
    import rockforge.config as config

    home, docs = tmp_path / "home", tmp_path / "home" / "Documents"
    old = home / "Downloads" / "RockForge"
    old.mkdir(parents=True)

    def refuse(src: object, dst: object) -> None:
        raise OSError("in use")

    monkeypatch.setattr(config.os, "rename", refuse)
    assert default_work_dir(home, docs) == old

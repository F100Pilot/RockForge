"""tools/check_deps.py, asked by start.bat on every start: a package that is not
there (or too old) must be named, and a complete install must read as complete."""

from pathlib import Path

import pytest
from tools import check_deps

import rockforge


def _install(site: Path, name: str, version: str, *needs: str) -> None:
    info = site / f"{name}-{version}.dist-info"
    info.mkdir()
    lines = [f"Name: {name}", f"Version: {version}", *(f"Requires-Dist: {n}" for n in needs)]
    (info / "METADATA").write_text("Metadata-Version: 2.1\n" + "\n".join(lines) + "\n")


@pytest.fixture
def site(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.syspath_prepend(tmp_path)
    return tmp_path


def test_what_the_packages_need_in_turn_is_looked_for_too(site: Path) -> None:
    _install(site, "rfa", "1.5", "rfb>=9", 'rfwin; sys_platform == "nowhere"',
             'rfextra; extra == "more"')
    assert check_deps.missing(["rfa>=1"]) == ["rfb (rfa)"]
    _install(site, "rfb", "2.0", "rfa")  # older than rfa asks for: pip's business, not a loop
    assert check_deps.missing(["rfa>=1"]) == []
    assert check_deps.missing(["rfa[more]>=1"]) == ["rfextra (rfa)"]


def test_a_version_pyproject_does_not_allow_counts_as_missing(site: Path) -> None:
    _install(site, "rfa", "3.0")
    (problem,) = check_deps.missing(["rfa>=1,<2"])
    assert problem.startswith("rfa 3.0")
    assert check_deps.missing(["rfa @ git+https://example.com/rfa@abc"]) == []


def test_rockforge_installed_from_another_copy_of_the_folder_is_said(tmp_path: Path) -> None:
    assert check_deps.rockforge_problem(tmp_path) is not None
    origin = Path(rockforge.__file__).resolve()
    assert check_deps.rockforge_problem(origin.parents[2]) is None


def test_the_exit_code_tells_start_bat(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "pyproject.toml").write_text(
        '[project]\ndependencies = []\n[project.optional-dependencies]\nx = ["rf-not-there"]\n'
    )
    monkeypatch.setattr(check_deps, "rockforge_problem", lambda _root: None)
    assert check_deps.main([], tmp_path) == 0
    assert check_deps.main(["x"], tmp_path) == 1
    assert "rf-not-there" in capsys.readouterr().out


def test_the_cpu_only_pytorch_is_told_from_the_cuda_one(
    site: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    versions: dict[str, str] = {}

    def version(name: str) -> str:
        if name not in versions:
            raise check_deps.metadata.PackageNotFoundError(name)
        return versions[name]

    monkeypatch.setattr(check_deps.metadata, "version", version)
    assert check_deps.main(["--cuda"]) == 0  # not installed: nothing to replace
    versions.update(torch="2.4.1+cu121", torchaudio="2.4.1+cu121")
    assert check_deps.main(["--cuda"]) == 0
    versions["torchaudio"] = "2.4.1"
    assert check_deps.main(["--cuda"]) == 1
    versions["torch"] = "2.4.1"
    assert check_deps.main(["--cuda"]) == 1
    assert "torch 2.4.1 (CPU)" in capsys.readouterr().out

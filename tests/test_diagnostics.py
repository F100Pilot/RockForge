"""The external-software report.

RockForge ships almost none of its dependencies, and every absence surfaces
downstream as something that reads like a bug ("o PSARC não é jogável", "a
deteção de letra não faz nada"). These tests pin the two properties that make
the report worth having: it must never lie about what it cannot know, and it
must never import the heavy stack to find out.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

from rockforge import config
from rockforge.config import Settings
from rockforge.infrastructure import diagnostics


@pytest.fixture(autouse=True)
def _fresh_probes() -> None:
    diagnostics.clear_probe_cache()


def _by_key(reqs: list[diagnostics.Requirement]) -> dict[str, diagnostics.Requirement]:
    return {r.key: r for r in reqs}


def test_every_requirement_says_what_it_costs_and_how_to_get_it() -> None:
    """A report that only says "missing" is the same dead end as the downstream
    symptom. Each row has to carry the consequence AND the fix."""
    reqs = diagnostics.check_requirements(Settings())
    assert reqs, "the report must not be empty"
    for r in reqs:
        assert r.name and r.detail, r.key
        assert r.unlocks and r.without_it and r.install, r.key
        assert r.found in (True, False, None), r.key


def test_probing_never_imports_the_heavy_stack(monkeypatch: pytest.MonkeyPatch) -> None:
    """The API process must never pay for torch/demucs/whisperx (CLAUDE.md's
    layering rule), so detection uses `find_spec`, which locates without
    importing. If this ever regresses to a real import, the API gets seconds
    slower and can fail outright on a broken ML install."""
    heavy = ("torch", "demucs", "librosa", "whisperx")
    for name in heavy:
        monkeypatch.delitem(sys.modules, name, raising=False)

    real_import = __import__
    imported: list[str] = []

    def watch(name: str, *args: Any, **kwargs: Any) -> Any:
        if name.split(".")[0] in heavy:
            imported.append(name)
        return real_import(name, *args, **kwargs)

    import builtins

    monkeypatch.setattr(builtins, "__import__", watch)
    diagnostics.check_requirements(Settings())
    monkeypatch.undo()
    assert imported == [], f"the probe imported {imported}"


def test_what_cannot_be_checked_reports_unknown_not_missing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """`found is None` is a real third answer. The CDLC loader patch is the
    clearest case: with no Rocksmith on this machine (RockForge may run on a
    laptop without the game) calling it "missing" would be a confident guess
    about someone else's machine."""
    from rockforge.infrastructure import tone_collection

    monkeypatch.setattr(config.settings, "work_dir", tmp_path)
    monkeypatch.setattr(tone_collection, "rocksmith_game_folders", lambda: [])
    monkeypatch.setattr(tone_collection, "scan_for_game", lambda: [])
    reqs = _by_key(diagnostics.check_requirements(Settings()))
    patch = reqs["cdlc_patch"]
    assert patch.found is None
    assert "não foi encontrado" in patch.detail, "it must say WHY it is unknown"


def test_the_cdlc_patch_is_looked_for_in_the_game_folder(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """With the game in a Steam library here, the patch is simply checked: the
    row used to say "por confirmar" even on the machine that has the game."""
    from rockforge.infrastructure import tone_collection

    monkeypatch.setattr(config.settings, "work_dir", tmp_path / "work")
    game = tmp_path / "Rocksmith2014"
    game.mkdir()
    monkeypatch.setattr(tone_collection, "rocksmith_game_folders", lambda: [game])
    missing = diagnostics._loader_patch()
    assert missing.found is False and str(game) in missing.detail
    (game / "d3dx9_42.dll").write_bytes(b"x")  # any case: Proton/Wine folders
    present = diagnostics._loader_patch()
    assert present.found is True and present.detail.endswith("D3DX9_42.dll")


def test_the_game_folder_the_tone_collection_was_pointed_at_wins(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """A library Steam does not list (or a copy elsewhere) is still found
    through the dlc folder the user gave the tone collection."""
    from rockforge import runtime_settings
    from rockforge.infrastructure import tone_collection

    monkeypatch.setattr(config.settings, "work_dir", tmp_path / "work")
    game = tmp_path / "Games" / "Rocksmith2014"
    (game / "dlc").mkdir(parents=True)
    (game / "Rocksmith2014.exe").write_bytes(b"x")
    (game / "D3DX9_42.dll").write_bytes(b"x")
    monkeypatch.setattr(tone_collection, "rocksmith_game_folders", lambda: [])
    runtime_settings.save({"rocksmith_dlc_dir": str(game / "dlc")})
    assert diagnostics._loader_patch().found is True


def test_steam_libraries_on_other_drives_are_searched(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    from rockforge.infrastructure import tone_collection

    steam = tmp_path / "Steam"
    (steam / "steamapps").mkdir(parents=True)
    other = tmp_path / "D" / "SteamLibrary"
    (other / "steamapps" / "common" / "Rocksmith2014" / "dlc").mkdir(parents=True)
    escaped = str(other).replace("\\", "\\\\")
    (steam / "steamapps" / "libraryfolders.vdf").write_text(
        f'"libraryfolders"\n{{\n\t"0"\n\t{{\n\t\t"path"\t\t"{steam}"\n\t}}\n'
        f'\t"1"\n\t{{\n\t\t"path"\t\t"{escaped}"\n\t}}\n}}\n'
    )
    monkeypatch.setattr(tone_collection, "_steam_roots", lambda: [steam])
    game = other / "steamapps" / "common" / "Rocksmith2014"
    assert tone_collection.rocksmith_game_folders() == [game]
    assert tone_collection.suggested_folder() == game / "dlc"


def test_the_gpu_is_asked_of_the_python_that_runs_the_work(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """«Por confirmar» on the GPU row read as an error to users (the
    CustomsForge thread). The interpreter that runs the stages is now asked,
    in a subprocess, which PyTorch it has and whether it sees a card; only a
    probe that does not answer is still unknown — never a guessed yes."""
    from rockforge.infrastructure import ml_python

    monkeypatch.setattr(diagnostics, "_has", lambda *m: "torch" in m)
    answers: list[dict[str, object] | None] = []
    monkeypatch.setattr(ml_python, "gpu_report", lambda: answers[-1])

    answers.append({"build": "12.1", "available": True, "device": "RTX 2060"})
    row = diagnostics._gpu(gpu_broken=False)
    assert row.found is True and "RTX 2060" in row.detail and "12.1" in row.detail

    diagnostics.clear_probe_cache()
    answers.append({"build": "", "available": False, "device": ""})
    row = diagnostics._gpu(gpu_broken=False)
    assert row.found is False and "CPU" in row.detail
    # In the Python that runs the stages, and not satisfied by the CPU build
    # that is there (BUG-0471); nothing after the command, which gets copied.
    assert row.install.startswith(f"{ml_python.resolve()} -m pip install torch==2.4.1+cu121 ")
    assert row.install.endswith("/whl/cu121")

    diagnostics.clear_probe_cache()
    answers.append({"build": "12.1", "available": False, "device": ""})
    row = diagnostics._gpu(gpu_broken=False)
    assert row.found is False and "NVIDIA" in row.detail

    diagnostics.clear_probe_cache()
    answers.append(None)
    row = diagnostics._gpu(gpu_broken=False)
    assert row.found is None and "Verificar de novo" in row.detail

    # Marked broken after a CUDA crash: that IS knowable, and it is a No.
    broken = diagnostics._gpu(gpu_broken=True)
    assert broken.found is False
    assert "cpu" in broken.detail.lower()

    monkeypatch.setattr(diagnostics, "_has", lambda *_m: False)
    assert diagnostics._gpu(gpu_broken=False).found is False


def test_the_gpu_report_comes_from_a_subprocess_of_the_ml_python(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """The report reads the last line of what the interpreter prints; anything
    else (a crash, no torch, garbage) is "could not ask", never a no."""
    from rockforge.infrastructure import ml_python

    fake = tmp_path / "py.sh"
    fake.write_text(
        "#!/bin/sh\necho noise\n"
        "echo '{\"build\": \"12.1\", \"available\": true, \"device\": \"RTX\"}'\n"
    )
    fake.chmod(0o755)
    monkeypatch.setattr(ml_python, "resolve", lambda: str(fake))
    assert ml_python.gpu_report() == {"build": "12.1", "available": True, "device": "RTX"}
    fake.write_text("#!/bin/sh\necho 'No module named torch' >&2\nexit 1\n")
    assert ml_python.gpu_report() is None
    monkeypatch.setattr(ml_python, "resolve", lambda: None)
    assert ml_python.gpu_report() is None


def test_an_unanswered_probe_is_asked_again_but_an_answer_is_kept() -> None:
    calls: list[int] = []

    def probe() -> int | None:
        calls.append(1)
        return None if len(calls) == 1 else 7

    assert diagnostics._cached("k", probe) is None
    assert diagnostics._cached("k", probe) == 7
    assert diagnostics._cached("k", probe) == 7
    assert len(calls) == 2
    diagnostics.clear_probe_cache()
    diagnostics._cached("k", probe)
    assert len(calls) == 3


def test_ffmpeg_is_the_only_hard_requirement() -> None:
    """Everything else degrades: no Wwise still produces the bundle, no
    `[psarc]` just omits the .psarc, no `[ml]` 503s that one button. ffmpeg is
    different — the whole pipeline normalizes through it."""
    reqs = diagnostics.check_requirements(Settings())
    assert [r.key for r in reqs if r.required] == ["ffmpeg"]


def test_ffmpeg_reports_its_version_when_present(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = tmp_path / "ffmpeg"
    fake.write_text("#!/bin/sh\necho 'ffmpeg version 6.1.1 Copyright (c)'\n")
    fake.chmod(0o755)
    monkeypatch.setattr(shutil, "which", lambda _n: str(fake))

    req = diagnostics._ffmpeg()
    assert req.found is True
    assert "6.1.1" in req.detail and str(fake) in req.detail


def test_an_ffmpeg_that_will_not_answer_is_still_reported_as_found(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A binary that hangs or errors on -version is still a binary on PATH; the
    detail says the probe failed rather than the report claiming it is absent.
    The probe is also bounded — a wedged ffmpeg must not hang the endpoint."""
    fake = tmp_path / "ffmpeg"
    fake.write_text("x")
    monkeypatch.setattr(shutil, "which", lambda _n: str(fake))

    def explode(*_a: Any, **kwargs: Any) -> Any:
        assert kwargs["timeout"] == diagnostics._FFMPEG_PROBE_TIMEOUT_S
        # stdin closed: a console tool that inherits it can go interactive and
        # block forever (CLAUDE.md's hard constraint).
        assert kwargs["stdin"] is subprocess.DEVNULL
        raise subprocess.TimeoutExpired(cmd="ffmpeg", timeout=1)

    monkeypatch.setattr(subprocess, "run", explode)
    req = diagnostics._ffmpeg()
    assert req.found is True
    assert "não respondeu" in req.detail


def test_ffmpeg_absent_is_flagged_as_missing_required(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(shutil, "which", lambda _n: None)
    reqs = diagnostics.check_requirements(Settings())
    assert [r.key for r in diagnostics.missing_required(reqs)] == ["ffmpeg"]


def test_wwise_says_which_half_of_the_setup_is_missing(tmp_path: Path) -> None:
    """"Not found" is useless when the user HAS installed Wwise and only
    pointed the variable at the wrong folder — the two cases get different
    detail so the fix is obvious."""
    unset = _by_key(diagnostics.check_requirements(Settings(wwise_root=None)))["wwise"]
    assert unset.found is False
    assert "Definições" in unset.detail or "Settings" in unset.detail

    wrong = _by_key(diagnostics.check_requirements(Settings(wwise_root=tmp_path)))["wwise"]
    assert wrong.found is False
    assert str(tmp_path) in wrong.detail and "WwiseConsole" in wrong.detail

    root = tmp_path / "Wwise2023.1.4.8496"
    console = root / "Authoring" / "x64" / "Release" / "bin" / "WwiseConsole.exe"
    console.parent.mkdir(parents=True)
    console.write_text("")
    ok = _by_key(diagnostics.check_requirements(Settings(wwise_root=root)))["wwise"]
    assert ok.found is True
    assert str(console) in ok.detail


def test_a_wwise_that_cannot_be_used_is_named_not_reported_as_unset(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """"Tenho o wwise instalado mas não está a ser detetado": the Launcher
    installs the newest Wwise by default, which has no template here, and a
    plain "not set" sent the user looking for an environment variable."""
    from rockforge.infrastructure.packaging import wwise

    base = tmp_path / "Audiokinetic"
    bin_ = base / "Wwise2025.1.3.9039" / "Authoring" / "x64" / "Release" / "bin"
    bin_.mkdir(parents=True)
    (bin_ / "WwiseConsole.exe").write_bytes(b"")
    real = wwise.find_wwise_installs
    monkeypatch.setattr(wwise, "find_wwise_installs", lambda bases=None: real([base]))
    row = _by_key(diagnostics.check_requirements(Settings(wwise_root=None)))["wwise"]
    assert row.found is False
    assert "2025.1.3.9039" in row.detail and "2023" in row.detail

    # The same folder set by hand: its console is there, but no template.
    row = _by_key(diagnostics.check_requirements(Settings(wwise_root=bin_.parents[3])))["wwise"]
    assert row.found is False and "2023" in row.detail

    (bin_ / "WwiseConsole.exe").unlink()  # installed without its Authoring part
    row = _by_key(diagnostics.check_requirements(Settings(wwise_root=None)))["wwise"]
    assert "WwiseConsole" in row.detail and "Authoring" in row.detail


def test_a_broken_install_reads_as_absent_not_as_a_crash(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """`find_spec` RAISES on a half-removed package rather than returning None.
    A diagnostics page that 500s is worse than one that says "missing"."""
    import importlib.util

    def raising(name: str) -> Any:
        raise ValueError(f"{name} is in a broken state")

    monkeypatch.setattr(importlib.util, "find_spec", raising)
    assert diagnostics._has("anything") is False
    assert diagnostics.check_requirements(Settings())  # no exception


def test_inside_the_exe_a_pip_instruction_points_at_the_ml_interpreter(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A frozen PyInstaller app has its OWN Python — `sys.path` is just the
    bundle's `_internal`, so the system's site-packages are never importable
    (verified by building a minimal frozen app and reading `sys.path` back). A
    bare `pip install` would therefore be a lie.

    But every ML stage runs as a SUBPROCESS, so the .exe can hand the work to a
    Python that does have the packages. The instruction has to say that — where
    to install them, and that the path goes in ⚙️ Definições — instead of the
    earlier flat "not possible in the .exe", which was true only of an
    in-process import and sent the user away from a setup that works. Since the
    .exe installs that Python itself, the instruction is its one-click
    «Instalar componentes extra» (components.py), with a Python of the user's
    own as the alternative.
    """
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    frozen = _by_key(diagnostics.check_requirements(Settings()))
    for key in ("ml", "lyrics", "gpu", "pdf", "ytdlp", "ml_python"):
        install = frozen[key].install
        assert "Python 3.11" in install, key
        assert "Definições" in install, key
        assert "Instalar componentes extra" in install, key
        # The old claim must not come back: it is reachable, just not in-process.
        assert "NÃO é possível" not in install, key

    monkeypatch.delattr(sys, "frozen", raising=False)
    plain = _by_key(diagnostics.check_requirements(Settings()))
    assert plain["ml"].install == 'pip install -e ".[ml]"'
    assert "Definições" not in plain["lyrics"].install


def test_the_ml_rows_describe_the_interpreter_that_runs_the_work(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """In the .exe the ML packages live in a DIFFERENT interpreter, so reporting
    what this process can import would answer a question nobody asked. The rows
    have to follow `ml_python.probe`, and say where they looked."""
    from rockforge.infrastructure import ml_python

    monkeypatch.setattr(ml_python, "configured", lambda: Path("/opt/py311/python"))
    monkeypatch.setattr(
        ml_python,
        "probe",
        lambda *_a: {
            "python": True, "demucs": True, "librosa": True,
            "whisperx": False, "torch": True,
        },
    )
    # _has must NOT be what decides: this process has none of them.
    monkeypatch.setattr(diagnostics, "_has", lambda *_m: False)
    monkeypatch.setattr(ml_python, "gpu_report", lambda: None)

    reqs = _by_key(diagnostics.check_requirements(Settings()))
    assert reqs["ml"].found is True
    assert "/opt/py311/python" in reqs["ml"].detail
    assert reqs["lyrics"].found is False
    assert reqs["ml_python"].found is True
    # torch present but it did not answer about the GPU — the third answer.
    assert reqs["gpu"].found is None


def test_an_ml_interpreter_that_does_not_run_says_so(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Pointing the setting at the wrong file is the likeliest mistake, and
    "Demucs em falta" would send the user to reinstall Demucs instead of fixing
    the path. The two cases get different detail."""
    from rockforge.infrastructure import ml_python

    monkeypatch.setattr(ml_python, "configured", lambda: Path("/nope/python.exe"))
    monkeypatch.setattr(ml_python, "probe", lambda *_a: dict.fromkeys(
        ("python", "demucs", "librosa", "whisperx", "torch"), False
    ))
    reqs = _by_key(diagnostics.check_requirements(Settings()))
    assert reqs["ml_python"].found is False
    assert "não arrancou" in reqs["ml_python"].detail
    assert "/nope/python.exe" in reqs["ml"].detail


def test_nothing_is_probed_when_this_process_is_the_ml_interpreter(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Running from a Python install, `resolve()` returns this very
    interpreter — spawning a subprocess to ask ourselves what we can import
    would cost a second on every settings page for an answer `find_spec`
    already has exactly."""
    from rockforge.infrastructure import ml_python

    monkeypatch.setattr(ml_python, "configured", lambda: None)

    def fail(*_a: Any, **_k: Any) -> Any:
        raise AssertionError("probe spawned a subprocess against ourselves")

    monkeypatch.setattr(ml_python, "probe", fail)
    reqs = _by_key(diagnostics.check_requirements(Settings()))
    assert reqs["ml_python"].found is True
    assert "próprio Python" in reqs["ml_python"].detail


def test_the_hard_requirement_keeps_its_real_fix_inside_the_exe(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """ffmpeg and Wwise are ordinary programs, not Python packages — installing
    them works exactly the same for the .exe, so their instructions must NOT be
    rewritten."""
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    reqs = _by_key(diagnostics.check_requirements(Settings()))
    assert "winget install ffmpeg" in reqs["ffmpeg"].install
    assert "NÃO é possível" not in reqs["ffmpeg"].install
    assert "NÃO é possível" not in reqs["wwise"].install


def test_ytdlp_without_a_js_runtime_is_reported_missing(monkeypatch) -> None:  # noqa: ANN001
    # yt-dlp alone cannot get YouTube's audio: the JS challenge needs a runtime.
    from rockforge.infrastructure import diagnostics, youtube_audio

    monkeypatch.setattr(youtube_audio, "ytdlp_command", lambda: ["/bin/yt-dlp"])
    monkeypatch.setattr(diagnostics.shutil, "which", lambda _p: None)
    row = diagnostics._ytdlp()
    assert row.found is False and "motor JavaScript" in row.detail
    assert "Deno" in row.install

    monkeypatch.setattr(
        diagnostics.shutil, "which", lambda p: "/usr/bin/deno" if p == "deno" else None
    )
    answer: list[bool | None] = [None]
    monkeypatch.setattr(diagnostics, "ytdlp_has_solver", lambda _cmd: answer[0])
    row = diagnostics._ytdlp()
    # A yt-dlp that gave no answer about the solver: unknown.
    assert row.found is None and "deno" in row.detail
    diagnostics.clear_probe_cache()
    answer[0] = True
    assert diagnostics._ytdlp().found is True
    diagnostics.clear_probe_cache()
    answer[0] = False
    row = diagnostics._ytdlp()
    assert row.found is False and "yt-dlp-ejs" in row.detail


def test_a_ytdlp_program_says_itself_whether_it_has_the_solver(tmp_path: Path) -> None:
    """yt-dlp's verbose header lists the optional libraries it loaded; that is
    how a program (or another Python) is asked, with no network."""
    fake = tmp_path / "yt-dlp"
    fake.write_text(
        "#!/bin/sh\necho '[debug] Optional libraries: certifi-2026, yt_dlp_ejs-0.9.0' >&2\n"
        "echo 'ERROR: not a valid URL' >&2\nexit 1\n"
    )
    fake.chmod(0o755)
    assert diagnostics.ytdlp_has_solver([str(fake)]) is True
    fake.write_text("#!/bin/sh\necho '[debug] Optional libraries: certifi-2026' >&2\nexit 1\n")
    assert diagnostics.ytdlp_has_solver([str(fake)]) is False
    fake.write_text("#!/bin/sh\necho 'usage' >&2\nexit 2\n")
    assert diagnostics.ytdlp_has_solver([str(fake)]) is None
    assert diagnostics.ytdlp_has_solver([str(tmp_path / "missing")]) is None


def test_the_game_is_found_under_the_drives_when_steam_does_not_list_it(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """A copy Steam forgot, or moved by hand: the drives' folders are looked
    through, and only a folder holding the game's .exe counts."""
    from rockforge.infrastructure import tone_collection

    d, e = tmp_path / "D", tmp_path / "E"
    lib = e / "Jogos" / "SteamLibrary" / "steamapps" / "common" / "Rocksmith2014"
    lib.mkdir(parents=True)
    (lib / "Rocksmith2014.exe").write_bytes(b"x")
    empty = d / "Rocksmith2014"
    empty.mkdir(parents=True)  # no .exe: not the game
    (d / "Windows" / "Rocksmith2014").mkdir(parents=True)
    (d / "Windows" / "Rocksmith2014" / "Rocksmith2014.exe").write_bytes(b"x")
    assert tone_collection.scan_for_game([d, e]) == [lib]
    (empty / "Rocksmith2014.exe").write_bytes(b"x")
    assert tone_collection.scan_for_game([d, e]) == [empty, lib]

    monkeypatch.setattr(config.settings, "work_dir", tmp_path / "work")
    monkeypatch.setattr(tone_collection, "rocksmith_game_folders", lambda: [])
    monkeypatch.setattr(tone_collection, "scan_for_game", lambda: [lib])
    assert diagnostics._loader_patch().found is False
    (lib / "D3DX9_42.dll").write_bytes(b"x")
    assert diagnostics._loader_patch().found is True


def test_the_rocksmith_folder_set_in_settings_is_where_the_patch_is_looked_for(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """The user can name the game folder ("Mas eu posso colocar a diretoria onde
    está o rocksmith"): it wins over the Steam libraries, a folder that does not
    exist says so instead of passing for "patch missing", and the tone
    collection then suggests its dlc folder."""
    from rockforge import runtime_settings
    from rockforge.infrastructure import tone_collection

    monkeypatch.setattr(config.settings, "work_dir", tmp_path / "work")
    steam_game = tmp_path / "Steam" / "Rocksmith2014"
    steam_game.mkdir(parents=True)
    monkeypatch.setattr(tone_collection, "rocksmith_game_folders", lambda: [steam_game])
    mine = tmp_path / "Jogos" / "Rocksmith2014"
    (mine / "dlc").mkdir(parents=True)
    (mine / "D3DX9_42.dll").write_bytes(b"x")
    runtime_settings.save({"rocksmith_dir": str(mine)})
    assert diagnostics._loader_patch().found is True
    assert tone_collection.suggested_folder() == mine / "dlc"
    runtime_settings.save({"rocksmith_dir": str(tmp_path / "nowhere")})
    gone = diagnostics._loader_patch()
    assert gone.found is None and "não existe" in gone.detail


def test_a_windows_library_path_is_unescaped(tmp_path: Path) -> None:
    from rockforge.infrastructure import tone_collection

    (tmp_path / "steamapps").mkdir()
    (tmp_path / "steamapps" / "libraryfolders.vdf").write_text(
        '"libraryfolders"\n{\n\t"1"\n\t{\n\t\t"path"\t\t"D:\\\\SteamLibrary"\n\t}\n}\n'
    )
    assert tone_collection._steam_libraries(tmp_path) == [tmp_path, Path("D:\\SteamLibrary")]

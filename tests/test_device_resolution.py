"""Device auto-detection for the ML adapters (celery_app._resolve_device).

torch is not installed in CI, so "auto" must degrade to "cpu" cleanly; the
CUDA branch is exercised by injecting a fake torch module.
"""

from __future__ import annotations

import sys
import types
from pathlib import Path

import pytest

from rockforge.interfaces.worker.celery_app import _resolve_device


@pytest.fixture(autouse=True)
def _clear_cache(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    # The torch detection is @cache'd per-process; clear between tests so each
    # test starts fresh regardless of run order.
    from rockforge.interfaces.worker import celery_app as ca

    ca._detect_device.cache_clear()
    # Point the GPU-broken marker at a fresh tmp dir so no real/leftover marker
    # leaks into a test (each test opts in by creating it).
    monkeypatch.setattr(ca, "_cuda_broken_marker", lambda: tmp_path / ".gpu_ml_broken")
    # Also isolate the legacy-marker fallback check (reads settings.work_dir).
    monkeypatch.setattr(ca.settings, "work_dir", tmp_path)


def test_explicit_devices_pass_through() -> None:
    assert _resolve_device("cpu") == "cpu"
    assert _resolve_device("cuda") == "cuda"
    # An unrecognised explicit value is the user's choice — left untouched.
    assert _resolve_device("mps") == "mps"


def test_auto_without_torch_falls_back_to_cpu(monkeypatch: pytest.MonkeyPatch) -> None:
    # Ensure importing torch fails (as in CI, where it isn't installed).
    monkeypatch.setitem(sys.modules, "torch", None)
    assert _resolve_device("auto") == "cpu"


def test_auto_picks_cuda_when_gpu_available(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = types.ModuleType("torch")
    fake.cuda = types.SimpleNamespace(is_available=lambda: True)  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "torch", fake)
    assert _resolve_device("auto") == "cuda"


def test_auto_picks_cpu_when_gpu_absent(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = types.ModuleType("torch")
    fake.cuda = types.SimpleNamespace(is_available=lambda: False)  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "torch", fake)
    assert _resolve_device("auto") == "cpu"


@pytest.mark.parametrize("gpu", [True, False])
def test_the_exe_asks_the_components_python_whether_there_is_a_gpu(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, gpu: bool
) -> None:
    """In the .exe torch is only in the extra components' Python: asking THIS
    process (which cannot import it) put every stage on the CPU, GPU or not."""
    from rockforge.infrastructure import ml_python

    fake_site = tmp_path / "site"
    fake_site.mkdir()
    (fake_site / "torch.py").write_text(
        f"class cuda:\n    is_available = staticmethod(lambda: {gpu})\n"
    )
    monkeypatch.setenv("PYTHONPATH", str(fake_site))
    monkeypatch.setitem(sys.modules, "torch", None)  # not importable here
    monkeypatch.setattr(ml_python, "frozen", lambda: True)
    monkeypatch.setattr(ml_python, "configured", lambda: Path(sys.executable))
    assert _resolve_device("auto") == ("cuda" if gpu else "cpu")


def test_an_ml_python_that_cannot_answer_means_the_cpu(monkeypatch: pytest.MonkeyPatch) -> None:
    from rockforge.infrastructure import ml_python

    monkeypatch.setattr(ml_python, "frozen", lambda: True)
    monkeypatch.setattr(ml_python, "configured", lambda: None)
    monkeypatch.setattr(ml_python, "resolve", lambda: "/nowhere/python")
    assert _resolve_device("auto") == "cpu"


def test_cuda_broken_marker_round_trips() -> None:
    """After a native GPU crash the marker persists, so later runs can skip the
    doomed CUDA attempt and run on CPU directly."""
    from rockforge.interfaces.worker import celery_app as ca

    assert ca._cuda_known_broken() is False
    ca._mark_cuda_broken()
    assert ca._cuda_known_broken() is True
    # Idempotent — marking again does not raise or change the result.
    ca._mark_cuda_broken()
    assert ca._cuda_known_broken() is True


def test_broken_marker_downgrades_cuda_to_cpu(monkeypatch: pytest.MonkeyPatch) -> None:
    """Once the GPU is marked broken, even an available CUDA GPU resolves to CPU
    — so the whole ML stack (Demucs + WhisperX) stops retrying the flaky GPU."""
    from rockforge.interfaces.worker import celery_app as ca

    fake = types.ModuleType("torch")
    fake.cuda = types.SimpleNamespace(is_available=lambda: True)  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "torch", fake)
    assert _resolve_device("auto") == "cuda"  # healthy GPU
    ca._mark_cuda_broken()
    assert _resolve_device("auto") == "cpu"   # broken → CPU
    assert _resolve_device("cuda") == "cpu"   # even an explicit request degrades


def test_legacy_marker_still_honoured(tmp_path: Path) -> None:
    """A pre-generalisation `.whisperx_cuda_broken` marker keeps degrading the
    GPU, so an existing install isn't silently re-enabled after the rename."""
    from rockforge.interfaces.worker import celery_app as ca

    (tmp_path / ".whisperx_cuda_broken").touch()  # work_dir is tmp_path (fixture)
    assert ca._cuda_known_broken() is True


def test_whisperx_attempts_escalation_ladder() -> None:
    """On the GPU, try float16 then int8_float16 before CPU; never duplicate the
    int8_float16 rung; and on a CPU device only the CPU rung remains."""
    from rockforge.interfaces.worker.celery_app import _whisperx_attempts

    # Default GPU: float16 (unset) → int8_float16 → cpu.
    assert _whisperx_attempts("cuda", "") == [
        ("cuda", ""), ("cuda", "int8_float16"), ("cpu", ""),
    ]
    # Already-int8_float16 GPU: no duplicate rung.
    assert _whisperx_attempts("cuda", "int8_float16") == [
        ("cuda", "int8_float16"), ("cpu", ""),
    ]
    # CPU device (no GPU, or downgraded by the broken marker): CPU only.
    assert _whisperx_attempts("cpu", "") == [("cpu", "")]


def test_a_gpu_crash_logs_the_end_of_what_the_runner_said() -> None:
    """A native crash has no traceback: the runner's versions, its last stage and
    a "Could not load library cudnn…" line are the only clue, so they go in the log."""
    from rockforge.interfaces.worker.celery_app import _crash_tail

    out = ("versions: ctranslate2 4.4.0, torch 2.4.1+cu121, torch cuDNN 90100\n"
           "stage: loading the transcription model (float16)\n"
           "Could not load library cudnn_ops_infer64_8.dll. Error code 126\n")
    tail = _crash_tail(out)
    assert "ctranslate2 4.4.0" in tail and "cudnn_ops_infer64_8.dll" in tail
    assert _crash_tail("") == " (no output)"
    long = "x" * 2000 + "\nlast line"
    cut = _crash_tail(long)
    assert cut.endswith("last line") and len(cut) < 700


def test_the_library_lines_stay_in_the_log_however_long_the_output() -> None:
    """The user's first log lost the versions line behind a long pyannote warning."""
    from rockforge.interfaces.worker.celery_app import _crash_tail

    out = ("CUDA DLL dirs added: ['C:/x/torch/lib']\n"
           "versions: ctranslate2 4.4.0, torch 2.4.1+cu121\n"
           "cuDNN 8: not found (pip install nvidia-cudnn-cu12==8.9.7.29)\n"
           + "warning line\n" * 200
           + "Could not locate cudnn_ops_infer64_8.dll.\n")
    tail = _crash_tail(out)
    assert "versions: ctranslate2 4.4.0" in tail and "cuDNN 8: not found" in tail
    assert "CUDA DLL dirs added" in tail and tail.rstrip().endswith("cudnn_ops_infer64_8.dll.")
    assert len(tail) < 900

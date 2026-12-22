"""How the librosa measurements open a recording (``_librosa_runner.load_audio``)."""

import math
import shutil
import subprocess
import sys
import types
import warnings
from pathlib import Path

import pytest

from rockforge.infrastructure import _librosa_runner as runner

needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")


def _tone(path: Path) -> Path:
    subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i",
         "sine=frequency=440:sample_rate=44100:duration=3", "-ac", "2", str(path)],
        check=True, stdin=subprocess.DEVNULL,
    )
    return path


@pytest.fixture
def loaded(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, bytes, dict[str, object]]]:
    """Stand-ins for librosa and soundfile: only a .wav opens by itself."""
    seen: list[tuple[str, bytes, dict[str, object]]] = []

    class SoundFileError(Exception):
        pass

    def info(path: str) -> None:
        if not path.endswith(".wav"):
            raise SoundFileError(path)

    def load(path: str, **options: object) -> tuple[list[float], float]:
        seen.append((path, Path(path).read_bytes()[:4], options))
        return [0.0], 44100.0

    soundfile = types.SimpleNamespace(info=info, SoundFileError=SoundFileError)
    monkeypatch.setitem(sys.modules, "soundfile", soundfile)
    monkeypatch.setitem(sys.modules, "librosa", types.SimpleNamespace(load=load))
    return seen


@needs_ffmpeg
def test_a_recording_librosa_cannot_open_is_turned_into_a_wav_first(
    tmp_path: Path, loaded: list[tuple[str, bytes, dict[str, object]]]
) -> None:
    source = _tone(tmp_path / "video.m4a")
    assert runner.load_audio(str(source), sr=22050, offset=1.5)[1] == 44100
    ((path, head, options),) = loaded
    assert path != str(source) and head == b"RIFF"
    assert options == {"sr": 22050, "mono": True, "offset": 1.5}
    assert not Path(path).exists()  # nothing left behind


@needs_ffmpeg
def test_a_recording_librosa_opens_is_not_converted(
    tmp_path: Path, loaded: list[tuple[str, bytes, dict[str, object]]]
) -> None:
    source = _tone(tmp_path / "song.wav")
    runner.load_audio(str(source))
    assert [path for path, _, _ in loaded] == [str(source)]


@needs_ffmpeg
def test_a_file_that_is_no_recording_says_so(
    tmp_path: Path, loaded: list[tuple[str, bytes, dict[str, object]]]
) -> None:
    bad = tmp_path / "notes.m4a"
    bad.write_bytes(b"not audio")
    with pytest.raises(ValueError, match="ffmpeg could not read the recording"):
        runner.load_audio(str(bad))
    assert loaded == []


@needs_ffmpeg
def test_an_m4a_is_measured_without_the_deprecated_reader(tmp_path: Path) -> None:
    pytest.importorskip("librosa")
    source = _tone(tmp_path / "video.m4a")
    with warnings.catch_warnings():
        warnings.simplefilter("error", FutureWarning)
        warnings.filterwarnings("error", message=".*audioread.*")
        y, sr = runner.load_audio(str(source))
        cents = runner.tuning_cents(str(source))
    assert sr == 44100 and math.isclose(len(y) / sr, 3, abs_tol=0.05)
    assert abs(cents) <= 2


def test_every_measurement_opens_the_recording_through_the_one_loader() -> None:
    text = Path(runner.__file__).read_text(encoding="utf-8")
    assert text.count("librosa.load(") == 3  # two in load_audio, one in its docstring

"""Picking the recording's attacks out of its onset envelope
(``_librosa_runner.pick_attacks``) — plain Python, so it runs without librosa."""

from __future__ import annotations

import random

import pytest

from rockforge.infrastructure._librosa_runner import level_values, pick_attacks

HOP = 0.01


def _envelope(seconds: float, floor: float, hits: dict[float, float], seed: int = 1) -> list[float]:
    """A floor with a little noise, and each hit a burst that decays over 40 ms
    (spectral flux rises at the attack and falls within a few frames)."""
    rng = random.Random(seed)
    env = [floor + rng.uniform(0, 0.03) for _ in range(int(seconds / HOP))]
    for t, peak in hits.items():
        i = int(round(t / HOP))
        for k, share in enumerate((1.0, 0.55, 0.3, 0.15)):
            if i + k < len(env):
                env[i + k] = max(env[i + k], peak * share)
    return env


def test_each_strum_is_one_attack_at_its_instant() -> None:
    hits = {0.5: 1.0, 1.0: 0.9, 1.25: 1.0, 1.5: 0.8, 2.0: 1.0}
    found = pick_attacks(_envelope(3.0, 0.05, hits), HOP)
    assert [t for t, _ in found] == sorted(hits)
    assert all(0 < s <= 1 for _, s in found)


def test_two_peaks_closer_than_the_minimum_gap_are_one_attack() -> None:
    found = pick_attacks(_envelope(2.0, 0.05, {1.0: 1.0, 1.03: 0.9}), HOP)
    assert [t for t, _ in found] == [1.0]


def test_a_quiet_passage_keeps_its_attacks_beside_a_loud_one() -> None:
    loud = {0.25 * k: 1.0 for k in range(2, 20)}
    quiet = {6.0: 0.35, 6.5: 0.35, 7.0: 0.35}
    found = [t for t, _ in pick_attacks(_envelope(8.0, 0.03, {**loud, **quiet}), HOP)]
    assert all(t in found for t in quiet)


def test_a_raised_floor_between_strums_gives_only_the_strums() -> None:
    """A distorted wall keeps some new energy flowing between strums; only the
    bursts on top of it are attacks, not the floor."""
    strums = {round(0.5 + 0.37 * k, 2): 1.0 for k in range(8)}
    env = _envelope(4.0, 0.45, strums)
    assert [t for t, _ in pick_attacks(env, HOP)] == sorted(strums)


def test_a_dense_run_of_sixteenths_keeps_its_softer_strokes() -> None:
    """The floor is the median around a hit, so the accented hits of a riff do
    not raise it past the softer strokes between them (the mean would)."""
    hits = {round(1.0 + 0.12 * k, 2): (1.0 if k % 2 == 0 else 0.3) for k in range(24)}
    assert [t for t, _ in pick_attacks(_envelope(5.0, 0.05, hits), HOP)] == sorted(hits)


def test_the_padded_start_is_not_an_attack() -> None:
    """librosa pads the start with silence, so a recording that opens on its
    noise floor shows a jump in the first frames."""
    env = [0.0] * 5 + [1.4, 0.8, 0.4] + _envelope(3.0, 0.05, {1.5: 1.0})
    assert [t for t, _ in pick_attacks(env, HOP)] == [1.58]


def test_noise_alone_and_silence_have_no_attacks() -> None:
    assert pick_attacks(_envelope(3.0, 0.05, {}), HOP) == []
    assert pick_attacks([0.0] * 300, HOP) == []
    assert pick_attacks([], HOP) == []


def test_a_separated_instrument_is_read_with_the_residue_floor_on_either_path(monkeypatch):
    """In this process or on the ML interpreter, "separated" reaches the runner,
    which then floors the bands (ATTACK_STEM_FLOOR_DB); the mix is read as is."""
    from pathlib import Path

    import rockforge.infrastructure._librosa_runner as runner
    from rockforge.infrastructure import ml_python
    from rockforge.infrastructure.rhythm import librosa_adapter

    floors: list[object] = []
    def _envelope(audio, floor_db=None):
        floors.append(floor_db)
        return [], 0.01

    monkeypatch.setattr(runner, "onset_envelope", _envelope)
    runner.main(["attacks", "--audio", "x.wav"])
    runner.main(["attacks", "--audio", "x.wav", "--separated", "1.0"])
    assert floors == [None, runner.ATTACK_STEM_FLOOR_DB]

    sent: list[dict] = []
    monkeypatch.setattr(ml_python, "librosa_here", lambda: False)
    monkeypatch.setattr(
        ml_python, "run_librosa", lambda cmd, audio, **opts: sent.append(opts) or {}
    )
    librosa_adapter.detect_attacks(Path("x.wav"), separated=True)
    librosa_adapter.detect_attacks(Path("x.wav"))
    assert sent == [{"separated": 1.0}, {"separated": 0.0}]


def test_the_bars_keep_every_frame_scaled_to_the_99th_percentile() -> None:
    """The "Ataques" bars: one value per frame, whole percents of the
    envelope's 99th percentile, the strikes above it capped at 100 — so a
    single loud strike does not flatten every other bar — and nothing in the
    padded start, where librosa reads the noise floor as an attack."""
    env = [0.1] * 980 + [1.0] * 19 + [50.0]
    env[3] = 50.0
    values = level_values(env, HOP)
    assert len(values) == len(env)
    assert values[3] == 0 and values[10] == 10 and values[990] == 100 and values[-1] == 100
    assert level_values([], HOP) == [] and level_values([0.0] * 20, HOP) == [0] * 20


def test_the_envelope_in_blocks_equals_the_whole_file_computed_at_once(
    tmp_path, monkeypatch
) -> None:
    """Out of memory on a 4-minute recording (one 170 MB STFT): the mel
    spectrogram is now made ``ENVELOPE_BLOCK_S`` at a time. Each frame must be
    the one the whole-file computation gives — at the file's ends too, where
    librosa pads — with and without the stem floor, for more than three blocks
    and for a file shorter than one."""
    import wave

    np = pytest.importorskip("numpy")
    librosa = pytest.importorskip("librosa")
    import rockforge.infrastructure._librosa_runner as runner

    sr = 22050

    def write(seconds: float, name: str) -> str:
        rng = np.random.default_rng(3)
        t = np.arange(int(seconds * sr)) / sr
        y = 0.4 * np.sin(2 * np.pi * 196 * t) * (np.sin(2 * np.pi * 1.7 * t) > 0)
        y = y + 0.05 * rng.standard_normal(len(t))  # loud at both ends: padding matters
        path = tmp_path / name
        with wave.open(str(path), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(sr)
            w.writeframes((np.clip(y, -1, 1) * 30000).astype("<i2").tobytes())
        return str(path)

    def whole(path: str, floor_db: float | None) -> list[float]:
        y, _ = librosa.load(path, sr=sr, mono=True)
        hop_len = int(round(runner.ALIGN_HOP_S * sr))
        if floor_db:
            mel = librosa.feature.melspectrogram(y=y, sr=sr, hop_length=hop_len)
            db = librosa.power_to_db(mel, ref=np.max, top_db=floor_db)
            env = librosa.onset.onset_strength(S=db, sr=sr, hop_length=hop_len)
        else:
            env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop_len)
        return [float(v) for v in env]

    cases = [(runner.ENVELOPE_BLOCK_S, 65.37), (3.0, 11.21), (runner.ENVELOPE_BLOCK_S, 1.3)]
    for block_s, seconds in cases:
        monkeypatch.setattr(runner, "ENVELOPE_BLOCK_S", block_s)
        path = write(seconds, f"s{seconds}.wav")
        assert seconds > 3 * block_s or block_s == 3.0 or seconds < block_s
        for floor_db in (None, runner.ATTACK_STEM_FLOOR_DB):
            got, hop = runner.onset_envelope(path, floor_db=floor_db)
            want = whole(path, floor_db)
            assert hop == pytest.approx(runner.ALIGN_HOP_S, abs=1e-3)
            assert len(got) == len(want)
            assert np.allclose(got, want, rtol=1e-4, atol=1e-4), (seconds, floor_db)


def test_the_attack_routes_say_out_of_memory_as_507_not_as_a_bad_recording(
    tmp_path, monkeypatch
) -> None:
    """A MemoryError while measuring (Windows' commit limit spent), or an error
    text carrying numpy's "Unable to allocate", is "close programs", a 507 —
    not the 422 that blames the recording. Other failures stay 422."""
    pytest.importorskip("fastapi")
    import importlib

    from fastapi.testclient import TestClient

    from test_api import _gp_job  # noqa: PLC0415

    monkeypatch.setenv("ROCKFORGE_DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("ROCKFORGE_WORK_DIR", str(tmp_path / "work"))
    import rockforge.config as config
    importlib.reload(config)
    import rockforge.infrastructure.rhythm.librosa_adapter as rhythm
    import rockforge.interfaces.api.app as app_module
    importlib.reload(app_module)
    monkeypatch.setattr(app_module, "_enqueue", lambda job: None)
    monkeypatch.setattr(app_module, "_enqueue_detect", lambda job: None)
    monkeypatch.setattr(app_module, "_enqueue_detect_tones", lambda job: None)
    monkeypatch.setattr(app_module, "_enqueue_separate_stems", lambda job: None)

    with TestClient(app_module.app) as client:
        job = _gp_job(client, tmp_path)
        base = f"/jobs/{job['id']}"
        calls = (
            ("post", f"{base}/detect-attacks", "detect_attacks", {}),
            ("get", f"{base}/onset-levels", "onset_levels", {}),
            (
                "post", f"{base}/detect-beat-sync", "align_to_recording",
                {"json": {"beats": [0.0, 0.5, 1.0], "notes": [0.0]}},
            ),
        )
        for method, url, name, kwargs in calls:
            for exc in (
                MemoryError(),
                RuntimeError("Unable to allocate 80.3 MiB for an array with shape (1025, 20526)"),
            ):
                def _boom(*_a, _exc=exc, **_k):
                    raise _exc

                monkeypatch.setattr(rhythm, name, _boom)
                r = getattr(client, method)(url, **kwargs)
                assert r.status_code == 507, (name, r.text)
                assert "paging file" in r.json()["detail"] or "paginação" in r.json()["detail"]

            def _bad(*_a, **_k):
                raise ValueError("empty audio file")

            monkeypatch.setattr(rhythm, name, _bad)
            assert getattr(client, method)(url, **kwargs).status_code == 422

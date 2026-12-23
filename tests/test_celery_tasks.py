"""Direct unit tests for the Celery task bodies in celery_app.py.

Before this file, generate_cdlc/detect_tones/separate_stems/detect_lyrics were
only exercised indirectly through test_api.py's stubbed _enqueue*/_enqueue_detect*
callbacks — meaning the actual @celery_app.task function BODIES never ran in
the test suite at all. These tests call each task function directly (never
.delay()) against a Job row in a fresh per-test SQLite DB, faking the heavy
adapters (Demucs, ffmpeg, GP packaging) at the port boundary — the same
"inject fakes" style as test_gp_pipeline.py / test_api.py (see TESTING.md §2).
"""

from __future__ import annotations

from pathlib import Path

import guitarpro as gp
import pytest

from rockforge.application.ports import PackagingResult
from rockforge.infrastructure.db.models import Job, JobStatus, make_session_factory
from rockforge.interfaces.worker import celery_app as ca


def _make_gp5(tmp_path: Path) -> Path:
    song = gp.Song()
    song.title, song.artist, song.tempo = "T", "A", 120
    song.tracks[0].name = "Lead"
    v = song.tracks[0].measures[0].voices[0]
    b = gp.Beat(v)
    b.status = gp.BeatStatus.normal
    b.duration = gp.Duration(value=4)
    n = gp.Note(b)
    n.string, n.value, n.type = 1, 3, gp.NoteType.normal
    b.notes.append(n)
    v.beats.append(b)
    path = tmp_path / "song.gp5"
    gp.write(song, str(path))
    return path


class _FakeIngestor:
    def fetch(self, source: str, workdir: Path) -> Path:
        workdir.mkdir(parents=True, exist_ok=True)
        p = workdir / "input.wav"
        p.write_bytes(b"RIFF")
        return p


class _FakeNormalizer:
    def normalize(
        self, audio: Path, workdir: Path, offset_s: float = 0.0, pad_start_s: float = 0.0
    ) -> Path:
        return audio


class _FakePackager:
    def package(self, arrangements, audio, out_dir, vocals=None, cover_art=None,
                dynamic_difficulty=True):
        out_dir.mkdir(parents=True, exist_ok=True)
        return PackagingResult(
            bundle_dir=out_dir, xml_paths=(), wem_path=None, psarc_path=None,
        )


class _FailingPackager:
    def package(self, *args, **kwargs):
        raise RuntimeError("packaging exploded")


class _FakeStemSeparator:
    """Stands in for DemucsSeparator/BanquetSeparator without running Demucs."""

    def has_cached_guitar_stem(self, audio: Path, workdir: Path) -> bool:
        return False

    def separate_guitar(self, audio: Path, workdir: Path) -> Path:
        return workdir / "guitar.wav"

    def separate_stems(self, audio: Path, workdir: Path) -> dict[str, Path]:
        return {name: workdir / f"{name}.wav" for name in ("guitar", "bass", "drums", "vocals")}


@pytest.fixture()
def db(tmp_path, monkeypatch):
    monkeypatch.setattr(ca.settings, "database_url", f"sqlite:///{tmp_path}/celery_tasks.db")
    monkeypatch.setattr(ca.settings, "work_dir", tmp_path / "work")
    return make_session_factory(ca.settings.database_url)


def _job(db, *, source_type: str = "gp", params: dict | None = None) -> str:
    with db() as session:
        job = Job(
            source="unused-for-fakes",
            source_type=source_type,
            title="Song", artist="Artist",
            params=params or {},
        )
        session.add(job)
        session.commit()
        return job.id


def _reload(db, job_id: str) -> Job:
    with db() as session:
        return session.get(Job, job_id)


# --- generate_cdlc --------------------------------------------------------

def test_generate_cdlc_gp_job_completes(db, tmp_path, monkeypatch) -> None:
    from rockforge.application.gp_pipeline import GenerateFromGpUseCase

    gp_path = _make_gp5(tmp_path)
    monkeypatch.setattr(
        ca, "_build_gp_use_case",
        lambda: GenerateFromGpUseCase(
            ingestor=_FakeIngestor(), normalizer=_FakeNormalizer(), packager=_FakePackager()
        ),
    )
    job_id = _job(db, params={"gp_path": str(gp_path), "lead_track": 0})

    ca.generate_cdlc(job_id)

    job = _reload(db, job_id)
    assert job.status == JobStatus.COMPLETED
    assert job.bundle_dir is not None
    assert job.error is None


def test_the_jobs_edits_follow_the_chart_to_its_new_name(db, tmp_path, monkeypatch) -> None:
    """A lone Lead track is built as Combined: what the job keeps for it under
    "Lead" moves there, or the viewer (which reads it by the built name) shows
    nothing and the next rebuild sends it away (BUG-0376)."""
    from rockforge.application.gp_pipeline import GenerateFromGpUseCase

    gp_path = _make_gp5(tmp_path)
    monkeypatch.setattr(
        ca, "_build_gp_use_case",
        lambda: GenerateFromGpUseCase(
            ingestor=_FakeIngestor(), normalizer=_FakeNormalizer(), packager=_FakePackager()
        ),
    )
    job_id = _job(db, params={"gp_path": str(gp_path), "lead_track": 0,
                              "marked_attacks": {"Lead": [1.0]},
                              "arrangement_sync": {"Lead": {"tempo_scale": 1.0,
                                                            "sync_anchor_stages": []}}})
    ca.generate_cdlc(job_id)
    params = _reload(db, job_id).params
    assert params["marked_attacks"] == {"Combined": [1.0]}
    assert set(params["arrangement_sync"]) == {"Combined"}


def test_the_worker_smooths_the_bar_times_when_the_job_asks(db, tmp_path, monkeypatch) -> None:
    """``params["bar_times_smooth"]`` reaches the parser (GitHub issue #26):
    the build's warnings say the bar times were smoothed, and not without it."""
    from rockforge.application.gp_pipeline import GenerateFromGpUseCase

    gp_path = _make_gp5(tmp_path)
    monkeypatch.setattr(
        ca, "_build_gp_use_case",
        lambda: GenerateFromGpUseCase(
            ingestor=_FakeIngestor(), normalizer=_FakeNormalizer(), packager=_FakePackager()
        ),
    )
    base = {"gp_path": str(gp_path), "lead_track": 0, "bar_times": [1.0, 3.0, 5.0],
            "bar_times_source": "songsterr:1:1"}
    smoothed = _job(db, params={**base, "bar_times_smooth": True})
    plain = _job(db, params=base)
    ca.generate_cdlc(smoothed)
    ca.generate_cdlc(plain)
    assert any("smoothed" in w for w in _reload(db, smoothed).warnings or [])
    assert not any("smoothed" in w for w in _reload(db, plain).warnings or [])


def test_a_psarc_built_without_sound_says_so_and_why(db, tmp_path, monkeypatch) -> None:
    """A .psarc with no .wem plays silence: the job records it, and a Wwise that
    was found but failed to convert keeps its own error — before, both read as
    "no local Wwise installation found" and a silent .psarc as playable."""
    from rockforge.application.gp_pipeline import GenerateFromGpUseCase
    from rockforge.interfaces.api.app import _to_out

    class _Silent(_FakePackager):
        error: str | None = None

        def package(self, *args, **kwargs):
            r = super().package(*args, **kwargs)
            psarc = r.bundle_dir / "song_p.psarc"
            psarc.write_bytes(b"PSAR")
            return PackagingResult(r.bundle_dir, r.xml_paths, None, psarc, wem_error=self.error)

    gp_path = _make_gp5(tmp_path)
    packager = _Silent()
    monkeypatch.setattr(
        ca, "_build_gp_use_case",
        lambda: GenerateFromGpUseCase(
            ingestor=_FakeIngestor(), normalizer=_FakeNormalizer(), packager=packager
        ),
    )
    packager.error = "WwiseConsole failed (exit 1): project migration failed"
    job_id = _job(db, params={"gp_path": str(gp_path), "lead_track": 0})
    ca.generate_cdlc(job_id)
    job = _reload(db, job_id)
    out = _to_out(job)
    assert out.psarc_available and out.psarc_has_audio is False
    assert out.wem_error == packager.error
    assert any("conversion failed" in w and "migration failed" in w for w in job.warnings)
    assert not any("no usable Wwise" in w for w in job.warnings)

    packager.error = None  # no Wwise at all: no error to show, the other warning
    job_id = _job(db, params={"gp_path": str(gp_path), "lead_track": 0})
    ca.generate_cdlc(job_id)
    job = _reload(db, job_id)
    out = _to_out(job)
    assert out.psarc_has_audio is False and out.wem_error is None
    assert any("no usable Wwise" in w for w in job.warnings)


def test_the_fhp_editors_hand_positions_reach_the_build(db, tmp_path, monkeypatch) -> None:
    """params["hand_positions"] (the FHP editor) becomes each chart's own
    fret-hand positions; a chart absent from it keeps the automatic ones."""
    from rockforge.application.gp_pipeline import GenerateFromGpUseCase

    seen: list = []

    class _Capture(_FakePackager):
        def package(self, arrangements, *args, **kwargs):
            seen.extend(arrangements)
            return super().package(arrangements, *args, **kwargs)

    gp_path = _make_gp5(tmp_path)
    monkeypatch.setattr(
        ca, "_build_gp_use_case",
        lambda: GenerateFromGpUseCase(
            ingestor=_FakeIngestor(), normalizer=_FakeNormalizer(), packager=_Capture()
        ),
    )
    job_id = _job(db, params={
        "gp_path": str(gp_path), "lead_track": 0,
        # A lone Lead is built as Combined; the Rhythm is not in this song.
        "hand_positions": {"Combined": [{"time": 0.0, "fret": 5, "width": 5}],
                           "Rhythm": [{"time": 0.0, "fret": 2}]},
    })

    ca.generate_cdlc(job_id)

    job = _reload(db, job_id)
    assert job.status == JobStatus.COMPLETED, job.error
    (combined,) = seen
    assert [(h.time, h.fret, h.width) for h in combined.hand_positions] == [(0.0, 5, 5)]
    # The note (fret 3) sits outside that window: said, not refused.
    assert any("1 note(s) outside" in w for w in job.warnings), job.warnings


def test_a_gp_files_lyrics_reach_the_editor_after_the_build(db, tmp_path, monkeypatch) -> None:
    """The build stores the GP file's own lyrics as the editor's rows. It never
    did in a real run: the task wrote into the very dict the session holds as
    the column's stored value, so the fresh copy it then assigned compared
    equal to "unchanged" and no UPDATE was issued."""
    from rockforge.application.gp_pipeline import GenerateFromGpUseCase

    song = gp.Song()
    song.title, song.artist, song.tempo = "T", "A", 120
    v = song.tracks[0].measures[0].voices[0]
    for fret in (3, 5):
        b = gp.Beat(v)
        b.status, b.duration = gp.BeatStatus.normal, gp.Duration(value=4)
        n = gp.Note(b)
        n.string, n.value, n.type = 1, fret, gp.NoteType.normal
        b.notes.append(n)
        v.beats.append(b)
    song.lyrics.trackChoice = 1
    song.lyrics.lines[0].lyrics = "hel-lo"
    gp_path = tmp_path / "lyrics.gp5"
    gp.write(song, str(gp_path))
    monkeypatch.setattr(
        ca, "_build_gp_use_case",
        lambda: GenerateFromGpUseCase(
            ingestor=_FakeIngestor(), normalizer=_FakeNormalizer(), packager=_FakePackager()
        ),
    )
    job_id = _job(db, params={"gp_path": str(gp_path), "lead_track": 0})

    ca.generate_cdlc(job_id)

    rows = _reload(db, job_id).params.get("lyrics_events")
    assert [(round(r["time"], 3), r["lyric"]) for r in rows or []] == [
        (0.0, "hel-"), (0.5, "lo+"),
    ]
    # The notes they are sung on travel too, for the viewer's "Voz" source.
    params = _reload(db, job_id).params
    assert params["gp_has_lyrics"] is True
    # Timed on the score, so the viewer moves them with the chart's corrections.
    assert params["lyrics_follow_chart"] is True
    assert params["gp_synced"] is False  # a GP5 cannot carry Guitar Pro 8 sync points
    assert [
        (round(r["time"], 3), round(r["length"], 3), r["midi"])
        for r in params["vocal_melody"]
    ] == [(0.0, 0.5, 67), (0.5, 0.5, 69)]


def test_generate_cdlc_never_crashes_on_packaging_failure(db, tmp_path, monkeypatch) -> None:
    """A heavy-stage exception must land the job in FAILED with the error
    recorded, not propagate out of the task (which would look like a crashed
    worker rather than a reported failure)."""
    from rockforge.application.gp_pipeline import GenerateFromGpUseCase

    gp_path = _make_gp5(tmp_path)
    monkeypatch.setattr(
        ca, "_build_gp_use_case",
        lambda: GenerateFromGpUseCase(
            ingestor=_FakeIngestor(), normalizer=_FakeNormalizer(), packager=_FailingPackager()
        ),
    )
    job_id = _job(db, params={"gp_path": str(gp_path), "lead_track": 0})

    ca.generate_cdlc(job_id)  # must not raise

    job = _reload(db, job_id)
    assert job.status == JobStatus.FAILED
    assert "packaging exploded" in job.error


def test_generate_cdlc_rejects_unsupported_source_type(db) -> None:
    job_id = _job(db, source_type="not-gp")

    ca.generate_cdlc(job_id)

    job = _reload(db, job_id)
    assert job.status == JobStatus.FAILED
    assert "unsupported source_type" in job.error


def test_generate_cdlc_missing_job_is_a_silent_no_op(db) -> None:
    """A job deleted while queued (e.g. the user removed it before the worker
    picked up the task) must not raise — there's nothing left to update."""
    ca.generate_cdlc("does-not-exist")  # must not raise


# --- detect_tones ----------------------------------------------------------

def test_detect_tones_success_populates_ranked_candidates(db, monkeypatch) -> None:
    from rockforge.infrastructure.normalize.ffmpeg import FfmpegNormalizer
    from rockforge.infrastructure.tone_analysis import analyzer as analyzer_mod

    monkeypatch.setattr(ca, "_make_demucs", lambda device: _FakeStemSeparator())
    monkeypatch.setattr(
        FfmpegNormalizer, "normalize",
        lambda self, audio, workdir, offset_s=0.0, pad_start_s=0.0: workdir / "normalized.wav",
    )
    monkeypatch.setattr(
        analyzer_mod, "analyze_guitar_timeline",
        lambda guitar_stem: (
            analyzer_mod.ToneProfile(
                gain_level=0.35, brightness=0.5, low_end=0.4, dynamic_range=0.3,
            ),
            [
                analyzer_mod.WindowProfile(
                    t=2.0, active=False, gain_level=0.1, brightness=0.4, low_end=0.3,
                ),
                analyzer_mod.WindowProfile(
                    t=3.0, active=True, gain_level=0.6, brightness=0.5, low_end=0.4,
                ),
            ],
        ),
    )
    job_id = _job(db)

    ca.detect_tones(job_id)

    job = _reload(db, job_id)
    assert job.params["tone_detection_status"] == "ready"
    detected = job.params["detected_tones"]
    assert detected["category"] == "crunch"  # 0.25 <= gain_level=0.35 < 0.5 -> crunch
    assert detected["lead_candidates"] and detected["rhythm_candidates"]
    # The tone over time is kept, in the recording's clock, for /tone-suggestions.
    assert detected["timeline"] == [[2.0, 0.1, 0.4, 0.3, 0], [3.0, 0.6, 0.5, 0.4, 1]]
    assert any("done" in line for line in job.params["tone_detection_log"])


class _BassWritingSeparator(_FakeStemSeparator):
    """htdemucs_6s writes every source in one pass: the bass lies beside the guitar."""

    def separate_guitar(self, audio: Path, workdir: Path) -> Path:
        workdir.mkdir(parents=True, exist_ok=True)
        (workdir / "bass.wav").write_bytes(b"")
        return workdir / "guitar.wav"


def test_detect_tones_offers_bass_tones_when_demucs_separated_a_bass(db, monkeypatch) -> None:
    """GitHub issue #16: the detection only ever proposed guitar tones, so a
    bass chart could only be given a guitar amp. With the bass Demucs wrote,
    the four bass presets are offered — from distorted to clean when the bass's
    own reading says heavily distorted — the separated bass is not run through
    the guitar analysis, and a bass that cannot be read leaves the guitar's
    result standing with the plain order."""
    from rockforge.domain.tone import is_bass_tone
    from rockforge.infrastructure.normalize.ffmpeg import FfmpegNormalizer
    from rockforge.infrastructure.packaging.gear.gear_catalogue import tone_from_dict
    from rockforge.infrastructure.tone_analysis import analyzer as analyzer_mod

    monkeypatch.setattr(ca, "_make_demucs", lambda device: _BassWritingSeparator())
    monkeypatch.setattr(
        FfmpegNormalizer, "normalize",
        lambda self, audio, workdir, offset_s=0.0, pad_start_s=0.0: workdir / "normalized.wav",
    )
    analysed: list[str] = []

    def analyse(stem):
        analysed.append(stem.name)
        return (
            analyzer_mod.ToneProfile(
                gain_level=0.35, brightness=0.5, low_end=0.4, dynamic_range=0.3,
            ),
            [],
        )

    monkeypatch.setattr(analyzer_mod, "analyze_guitar_timeline", analyse)
    bass_read: list[str] = []

    def read_bass(stem):
        bass_read.append(stem.name)
        return 0.09                                   # a fuzz bass's reading
    monkeypatch.setattr(analyzer_mod, "analyze_bass", read_bass)
    job_id = _job(db)

    ca.detect_tones(job_id)

    detected = _reload(db, job_id).params["detected_tones"]
    assert detected["category"] == "crunch"          # the guitar's own reading stands
    candidates = detected["bass_candidates"]
    assert all(is_bass_tone(tone_from_dict(c)) for c in candidates)
    plain = ["RFBass_Clean", "RFBass_Growl", "RFBass_Overdrive", "RFBass_Distortion"]
    assert [c["key"] for c in candidates] == plain[::-1]
    assert detected["bass_reading"] == {"flatness": 0.09, "character": "distorted"}
    assert bass_read == ["bass.wav"] and "bass.wav" not in analysed

    def unreadable(stem):
        raise RuntimeError("no librosa")
    monkeypatch.setattr(analyzer_mod, "analyze_bass", unreadable)
    ca.detect_tones(job_id)
    detected = _reload(db, job_id).params["detected_tones"]
    assert _reload(db, job_id).params["tone_detection_status"] == "ready"
    assert [c["key"] for c in detected["bass_candidates"]] == plain
    assert detected["bass_reading"] == {"flatness": None, "character": None}


def test_detect_tones_without_a_bass_stem_proposes_no_bass_tones(db, monkeypatch) -> None:
    from rockforge.infrastructure.normalize.ffmpeg import FfmpegNormalizer
    from rockforge.infrastructure.tone_analysis import analyzer as analyzer_mod

    monkeypatch.setattr(ca, "_make_demucs", lambda device: _FakeStemSeparator())
    monkeypatch.setattr(
        FfmpegNormalizer, "normalize",
        lambda self, audio, workdir, offset_s=0.0, pad_start_s=0.0: workdir / "normalized.wav",
    )
    monkeypatch.setattr(
        analyzer_mod, "analyze_guitar_timeline",
        lambda stem: (
            analyzer_mod.ToneProfile(
                gain_level=0.35, brightness=0.5, low_end=0.4, dynamic_range=0.3,
            ),
            [],
        ),
    )
    job_id = _job(db)

    ca.detect_tones(job_id)

    detected = _reload(db, job_id).params["detected_tones"]
    assert "bass_candidates" not in detected


def test_detect_tones_failure_sets_unavailable_not_job_status(db, monkeypatch) -> None:
    """Progress lives in params, never JobStatus, so a failed detection never
    hides an otherwise-completed job (see CLAUDE.md's async-detection pattern)."""
    from rockforge.infrastructure.normalize.ffmpeg import FfmpegNormalizer

    monkeypatch.setattr(ca, "_make_demucs", lambda device: _FakeStemSeparator())

    def _boom(self, audio, workdir, offset_s=0.0, pad_start_s=0.0):
        raise RuntimeError("ffmpeg not found")

    monkeypatch.setattr(FfmpegNormalizer, "normalize", _boom)
    job_id = _job(db)
    original_status = _reload(db, job_id).status

    ca.detect_tones(job_id)  # must not raise

    job = _reload(db, job_id)
    assert job.status == original_status  # JobStatus untouched
    assert job.params["tone_detection_status"] == "unavailable"
    assert any("tone detection failed" in w for w in job.warnings)


# --- separate_stems ----------------------------------------------------------

def test_separate_stems_success_drops_drums(db, monkeypatch) -> None:
    from rockforge.infrastructure.normalize.ffmpeg import FfmpegNormalizer

    monkeypatch.setattr(
        ca, "_build_stem_separator", lambda: (_FakeStemSeparator(), "cpu", "demucs htdemucs_6s")
    )
    monkeypatch.setattr(
        FfmpegNormalizer, "normalize",
        lambda self, audio, workdir, offset_s=0.0, pad_start_s=0.0: workdir / "normalized.wav",
    )
    job_id = _job(db)

    ca.separate_stems(job_id)

    job = _reload(db, job_id)
    assert job.params["stems_status"] == "ready"
    assert "drums" not in job.params["stems"]
    assert set(job.params["stems"]) == {"guitar", "bass", "vocals"}


def test_what_the_user_changes_while_a_task_runs_is_not_undone(db, monkeypatch) -> None:
    """A task copies the params once and runs for minutes; writing that copy back
    on every progress line erased what the user did meanwhile (a cover, "synced",
    another detection's status). Only the task's own keys are written now."""
    from rockforge.infrastructure.normalize.ffmpeg import FfmpegNormalizer

    job_id = _job(db, params={"offset_s": 1.0, "tone_swaps": {"a": 1}})

    def user_edits_meanwhile(self, audio, workdir, offset_s=0.0, pad_start_s=0.0):
        with db() as other:  # the API, in its own session, mid-separation
            job = other.get(Job, job_id)
            job.params = {**job.params, "cover_art": "cover.png", "sync_confirmed": True,
                          "tone_detection_status": "detecting"}
            other.commit()
        return workdir / "normalized.wav"

    monkeypatch.setattr(
        ca, "_build_stem_separator", lambda: (_FakeStemSeparator(), "cpu", "demucs htdemucs_6s")
    )
    monkeypatch.setattr(FfmpegNormalizer, "normalize", user_edits_meanwhile)

    ca.separate_stems(job_id)

    params = _reload(db, job_id).params
    assert params["stems_status"] == "ready"
    assert (params["cover_art"], params["sync_confirmed"], params["tone_detection_status"]) == (
        "cover.png", True, "detecting")
    assert (params["offset_s"], params["tone_swaps"]) == (1.0, {"a": 1})


def test_separate_stems_failure_sets_unavailable(db, monkeypatch) -> None:
    def _boom():
        raise RuntimeError("demucs is not installed")

    monkeypatch.setattr(ca, "_build_stem_separator", _boom)
    job_id = _job(db)

    ca.separate_stems(job_id)  # must not raise

    job = _reload(db, job_id)
    assert job.params["stems_status"] == "unavailable"
    assert any("stem separation failed" in w for w in job.warnings)


# --- detect_lyrics -----------------------------------------------------------

def test_detect_lyrics_reports_unavailable_when_whisperx_is_not_installed(db) -> None:
    """No mocking needed: whisperx isn't part of the base install (or this
    sandbox), so the real availability probe genuinely fails — exercising the
    task's actual subprocess-based check end to end."""
    job_id = _job(db)

    ca.detect_lyrics(job_id)  # must not raise

    job = _reload(db, job_id)
    assert job.params["lyrics_status"] == "unavailable"
    assert any("lyric detection requested but whisperx is not installed" in w
               for w in job.warnings)


def test_the_whisperx_runner_aligns_known_lyrics_only_when_asked(tmp_path) -> None:
    common = dict(model="small", device="cpu", compute_type="")
    cmd = ca._whisperx_command("py", Path("r.py"), Path("v.wav"), Path("o.json"), **common)
    assert "--align-json" not in cmd
    cmd = ca._whisperx_command("py", Path("r.py"), Path("v.wav"), Path("o.json"),
                               align_json=tmp_path / "lines.json", **common)
    assert cmd[-2:] == ["--align-json", str(tmp_path / "lines.json")]


def test_an_alignment_request_is_used_once_even_when_it_fails(db) -> None:
    """The request lives in params for exactly one run: a later plain
    "Detetar letra" must transcribe, not re-align stale lines."""
    job_id = _job(db, params={"lyrics_align": {"lines": [{"time": 1.0, "text": "hi"}],
                                               "language": "en"}})
    ca.detect_lyrics(job_id)  # whisperx is not installed here → unavailable
    job = _reload(db, job_id)
    assert job.params["lyrics_status"] == "unavailable"
    assert "lyrics_align" not in job.params


class _VocalsSeparator:
    def separate_vocals(self, audio: Path, workdir: Path) -> Path:
        return workdir / "vocals.wav"


def _fake_whisperx(monkeypatch, *, runner_exit: int, stderr: str, events: str = "[]"):
    """The task with a WhisperX that exists and a runner that ends ``runner_exit``;
    returns the runner command lines it was asked to run."""
    import subprocess as sp
    from types import SimpleNamespace

    calls: list[list[str]] = []

    def run(args, **kwargs):  # type: ignore[no-untyped-def]
        if "-c" in args:  # the availability check
            return SimpleNamespace(returncode=0, stdout="ok", stderr="")
        calls.append(list(args))
        if runner_exit == 0:
            Path(args[args.index("--output") + 1]).write_text(events, encoding="utf-8")
        return SimpleNamespace(returncode=runner_exit, stdout="", stderr=stderr)

    monkeypatch.setattr(sp, "run", run)
    monkeypatch.setattr(ca, "_resolve_device", lambda wanted: "cuda")
    monkeypatch.setattr(ca, "_build_detection",
                        lambda device: (_FakeNormalizer(), _VocalsSeparator()))
    marked: list[bool] = []
    monkeypatch.setattr(ca, "_mark_cuda_broken", lambda: marked.append(True))
    return calls, marked


def test_a_failure_that_is_not_the_gpus_is_not_retried_and_says_why(db, monkeypatch) -> None:
    """The user's log: a song in English guessed as Nynorsk, whose alignment model
    is gone. That is not the GPU's fault — retrying it on another compute type
    and on the CPU only failed again, minutes later, and the page blamed a
    missing extra."""
    calls, marked = _fake_whisperx(
        monkeypatch, runner_exit=ca.WHISPERX_NOT_GPU_EXIT,
        stderr="language: nn (detected)\nerror: ValueError: no alignment model\n",
    )
    job_id = _job(db)
    ca.detect_lyrics(job_id)
    job = _reload(db, job_id)
    assert len(calls) == 1
    assert not marked
    assert job.params["lyrics_status"] == "unavailable"
    assert job.params["lyrics_reason"] == "ValueError: no alignment model"
    assert any("language: nn (detected)" in line for line in job.params["lyrics_log"])
    assert not any("GPU transcription crashed" in line for line in job.params["lyrics_log"])


def test_the_chosen_language_reaches_the_runner(db, monkeypatch) -> None:
    calls, _marked = _fake_whisperx(
        monkeypatch, runner_exit=0, stderr="language: en (chosen)\n",
        events='[{"time": 1.0, "length": 0.3, "lyric": "hi+"}]',
    )
    job_id = _job(db, params={"lyrics_language": "en", "lyrics_reason": "old"})
    ca.detect_lyrics(job_id)
    job = _reload(db, job_id)
    assert calls[0][-2:] == ["--language", "en"]
    assert job.params["lyrics_status"] == "ready"
    assert "lyrics_reason" not in job.params
    assert any("language: en (chosen)" in line for line in job.params["lyrics_log"])


def test_a_gp8_file_synced_in_guitar_pro_is_recognised(tmp_path) -> None:
    """The build marks a file that carries its own Guitar Pro 8 sync points, so
    the checklist stops asking "confirmaste a sincronização?" about it."""
    import zipfile

    def gp(automations: str) -> Path:
        path = tmp_path / f"s{len(automations)}.gp"
        with zipfile.ZipFile(path, "w") as z:
            z.writestr("VERSION", "7.0")
            z.writestr("Content/score.gpif", (
                '<?xml version="1.0" encoding="utf-8"?><GPIF><Score><Title>T</Title></Score>'
                "<MasterTrack><Automations><Automation><Type>Tempo</Type><Bar>0</Bar>"
                f"<Position>0</Position><Value>120 2</Value></Automation>{automations}"
                "</Automations></MasterTrack><MasterBars><MasterBar><Time>4/4</Time>"
                "<Bars>0</Bars></MasterBar></MasterBars></GPIF>"
            ))
        return path

    point = (
        "<Automation><Type>SyncPoint</Type><Bar>0</Bar><Position>0</Position><Value>"
        "<BarIndex>0</BarIndex><BarOccurrence>0</BarOccurrence>"
        "<FrameOffset>44100</FrameOffset></Value></Automation>"
    )
    assert ca._gp_carries_sync(gp(point)) is True
    assert ca._gp_carries_sync(gp("")) is False
    assert ca._gp_carries_sync(tmp_path / "missing.gp") is False


def test_each_tracks_own_tones_reach_the_build(db, tmp_path, monkeypatch) -> None:
    from rockforge.application.gp_pipeline import ArrangementTones, GenerateFromGpUseCase

    seen = []

    class _Recording(GenerateFromGpUseCase):
        def run(self, spec, *args, **kwargs):  # type: ignore[no-untyped-def]
            seen.append(spec)
            return super().run(spec, *args, **kwargs)

    monkeypatch.setattr(
        ca, "_build_gp_use_case",
        lambda: _Recording(
            ingestor=_FakeIngestor(), normalizer=_FakeNormalizer(), packager=_FakePackager()
        ),
    )
    job_id = _job(db, params={
        "gp_path": str(_make_gp5(tmp_path)), "lead_track": 0, "tone_base": "crunch",
        "arrangement_tones": {"Lead": {
            "tone_base": "clean", "tone_names": ["solo"],
            "tone_changes": [{"time": 1.5, "name": "solo"}],
        }},
    })
    ca.generate_cdlc(job_id)
    from rockforge.domain.arrangement import ArrangementKind, ToneChange

    spec = seen[0]
    assert spec.arrangement_tones == {"Lead": ArrangementTones(
        tone_base="clean", tone_names=["solo"], tone_changes=[ToneChange(1.5, "solo")],
    )}
    assert spec.tones_for(ArrangementKind.RHYTHM).tone_base == "crunch"


def test_whisperx_is_imported_only_inside_its_runner() -> None:
    """BUG-0025: importing WhisperX (faster-whisper / ctranslate2) inside the
    Celery worker deadlocks on CUDA init (faster-whisper #907, celery #3402),
    so only `_whisperx_runner.py` — run as a subprocess — may import it."""
    import ast

    root = Path(ca.__file__).resolve().parents[2]
    heavy = {"whisperx", "faster_whisper", "ctranslate2"}
    offenders = []
    for path in root.rglob("*.py"):
        if path.name == "_whisperx_runner.py":
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            names = (
                [a.name for a in node.names] if isinstance(node, ast.Import)
                else [node.module or ""] if isinstance(node, ast.ImportFrom) else []
            )
            if any(n.split(".")[0] in heavy for n in names):
                offenders.append(f"{path.relative_to(root)}:{node.lineno}")
    assert offenders == []


def test_the_worker_starts_no_cuda_warm_up() -> None:
    """BUG-0026: a warm-up probe on worker start (a thread calling
    torch.cuda.is_available()) raced the first task's cuInit() and deadlocked
    on Windows. No RockForge handler may hang off the worker's start signals."""
    import weakref

    from celery import signals

    for sig in (signals.worker_ready, signals.worker_init,
                signals.worker_process_init, signals.celeryd_init):
        fns = [r[1]() if isinstance(r[1], weakref.ReferenceType) else r[1] for r in sig.receivers]
        mods = [getattr(fn, "__module__", "") or "" for fn in fns]
        assert not [m for m in mods if m.startswith("rockforge")], sig.name


def test_the_bass_reference_chosen_in_the_project_reaches_the_build(
    db, tmp_path, monkeypatch
) -> None:
    """A220/A440 for the Bass (Editar info) is stored in params and read into
    the build's spec; anything else is the automatic rule."""
    seen: list[str] = []

    class _Capture:
        def run(self, spec, *args, **kwargs):
            seen.append(spec.bass_reference)
            raise RuntimeError("stop after the spec")

    monkeypatch.setattr(ca, "_build_gp_use_case", lambda: _Capture())
    gp_path = _make_gp5(tmp_path)
    for stored in ("a220", "a440", "nonsense", None):
        params = {"gp_path": str(gp_path), "lead_track": 0}
        if stored is not None:
            params["bass_reference"] = stored
        ca.generate_cdlc(_job(db, params=params))
    assert seen == ["a220", "a440", "auto", "auto"]


def test_the_arpeggios_switch_reaches_the_build(db, tmp_path, monkeypatch) -> None:
    seen: list[bool] = []

    class _Capture:
        def run(self, spec, *args, **kwargs):
            seen.append(spec.broken_chords)
            raise RuntimeError("stop after the spec")

    monkeypatch.setattr(ca, "_build_gp_use_case", lambda: _Capture())
    gp_path = _make_gp5(tmp_path)
    for stored in ({}, {"broken_chords": False}):
        ca.generate_cdlc(_job(db, params={"gp_path": str(gp_path), "lead_track": 0, **stored}))
    assert seen == [True, False]


def test_the_song_end_reaches_the_build(db, tmp_path, monkeypatch) -> None:
    seen: list[float | None] = []

    class _Capture:
        def run(self, spec, *args, **kwargs):
            seen.append(spec.song_end_s)
            raise RuntimeError("stop after the spec")

    monkeypatch.setattr(ca, "_build_gp_use_case", lambda: _Capture())
    gp_path = _make_gp5(tmp_path)
    for stored in (95.5, 0, "x", None):
        params = {"gp_path": str(gp_path), "lead_track": 0}
        if stored is not None:
            params["song_end_s"] = stored
        ca.generate_cdlc(_job(db, params=params))
    assert seen == [95.5, None, None, None]


def test_a_note_edits_link_and_unpitched_slide_reach_the_build(db, tmp_path, monkeypatch) -> None:
    """Issue #12: the editor's link and unpitched slide are read from params;
    a stored edit without them (from before) keeps the note's own (None)."""
    seen: list = []

    class _Capture:
        def run(self, spec, *args, **kwargs):
            seen.extend(spec.note_overrides["Lead"])
            raise RuntimeError("stop after the spec")

    monkeypatch.setattr(ca, "_build_gp_use_case", lambda: _Capture())
    gp_path = _make_gp5(tmp_path)
    ca.generate_cdlc(_job(db, params={
        "gp_path": str(gp_path), "lead_track": 0,
        "note_overrides": {"Lead": [
            {"time": 1.0, "string": 2, "fret": 5, "slide_to_fret": 7, "link_next": True},
            {"time": 2.0, "string": 2, "fret": 5, "slide_unpitch_to": 1},
            {"time": 3.0, "string": 2, "fret": 5},
            {"time": 4.0, "string": 2, "fret": 5, "bend_semitones": 2,
             "bend_points": [[0, 0], [0.5, 2], [1, 0]]},
        ]},
    }))
    assert [(o.link_next, o.slide_unpitch_to) for o in seen] == [
        (True, None), (None, 1), (None, None), (None, None)]
    # GitHub issue #21: the bend's shape too; none stored = keep the note's own
    from rockforge.domain.music import BendPoint

    assert [o.bend_points for o in seen] == [None, None, None, (
        BendPoint(0.0, 0.0), BendPoint(0.5, 2.0), BendPoint(1.0, 0.0))]


def test_a_version_without_one_instrument_is_built_from_the_others(
    db, tmp_path, monkeypatch
) -> None:
    """A backing track: the other stems of the bass's separation are the song's
    audio, and its title says what it leaves out, so it is a song of its own in
    game; a bass that is no longer separated fails the build in words."""
    from rockforge.application.gp_pipeline import GenerateFromGpUseCase
    from rockforge.infrastructure.separation import backing

    sep = tmp_path / "htdemucs_6s" / "song"
    sep.mkdir(parents=True)
    for name in ("bass", "drums", "guitar"):
        (sep / f"{name}.wav").write_bytes(b"RIFF")
    mixed: list[list[str]] = []

    def fake_mix(parts, out, ffmpeg="ffmpeg"):
        mixed.append([p.name for p in parts])
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(b"RIFF")
        return out

    monkeypatch.setattr(backing, "mix_backing", fake_mix)
    fetched: list[str] = []
    titles: list[str] = []

    class Ingestor(_FakeIngestor):
        def fetch(self, source, workdir):
            fetched.append(str(source))
            return super().fetch(source, workdir)

    class Packager(_FakePackager):
        def package(self, arrangements, *args, **kwargs):
            titles.append(arrangements[0].metadata.title)
            return super().package(arrangements, *args, **kwargs)

    monkeypatch.setattr(
        ca, "_build_gp_use_case",
        lambda: GenerateFromGpUseCase(
            ingestor=Ingestor(), normalizer=_FakeNormalizer(), packager=Packager()
        ),
    )
    gp_path = _make_gp5(tmp_path)
    job_id = _job(db, params={"gp_path": str(gp_path), "lead_track": 0,
                              "stems": {"bass": str(sep / "bass.wav")},
                              "backing_without": "bass"})
    ca.generate_cdlc(job_id)
    job = _reload(db, job_id)
    assert job.status == JobStatus.COMPLETED, job.error
    assert mixed == [["drums.wav", "guitar.wav"]]
    assert fetched and fetched[0].endswith("backing_without_bass.wav")
    assert titles == [f"Song ({backing.without_label('bass')})"]

    (sep / "bass.wav").unlink()
    gone = _job(db, params={"gp_path": str(gp_path), "lead_track": 0,
                            "stems": {"bass": str(sep / "bass.wav")},
                            "backing_without": "bass"})
    ca.generate_cdlc(gone)
    job = _reload(db, gone)
    assert job.status == JobStatus.FAILED and "bass" in (job.error or "")


def test_a_finished_build_is_copied_to_the_backup_folder(db, tmp_path, monkeypatch) -> None:
    """After a build that worked, once it is stored — never for one that failed,
    and a backup that fails leaves the project built."""
    from rockforge.application.gp_pipeline import GenerateFromGpUseCase
    from rockforge.infrastructure import backup

    seen: list[JobStatus] = []
    state = {"auto": True, "folder": str(tmp_path), "stems": False}
    monkeypatch.setattr(backup, "config_state", lambda: state)

    def save(factory, job_id: str) -> bool:
        seen.append(_reload(db, job_id).status)
        raise backup.BackupError("o Drive está fechado", "the Drive is closed")

    monkeypatch.setattr(backup, "backup_job", save)
    monkeypatch.setattr(ca, "_build_gp_use_case", lambda: GenerateFromGpUseCase(
        ingestor=_FakeIngestor(), normalizer=_FakeNormalizer(), packager=_FakePackager()))
    params = {"gp_path": str(_make_gp5(tmp_path)), "lead_track": 0}
    job_id = _job(db, params=params)
    ca.generate_cdlc(job_id)
    assert seen == [JobStatus.COMPLETED]
    assert _reload(db, job_id).status == JobStatus.COMPLETED
    ca.generate_cdlc(_job(db, params={"gp_path": "gone.gp5", "lead_track": 0}))
    state["auto"] = False
    ca.generate_cdlc(_job(db, params=params))
    assert len(seen) == 1

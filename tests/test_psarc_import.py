"""A .psarc read back into a project: notes, bars, tones, the recording."""

from __future__ import annotations

import os
import stat
import sys
from dataclasses import replace
from pathlib import Path

import pytest

pytest.importorskip("cryptography")

from rockforge.domain.arrangement import Arrangement, ArrangementKind, Section, SongMetadata
from rockforge.domain.music import Beat, TabNote, Technique, TempoMap, Tuning
from rockforge.infrastructure import wem_decode
from rockforge.infrastructure.gpexport.arrangement_writer import write_arrangements_gp5
from rockforge.infrastructure.gpimport.parser import parse_gp_track
from rockforge.infrastructure.packaging.psarc.packer import NativePsarcPacker
from rockforge.infrastructure.psarc_import import read_psarc_song


def _chart(kind: ArrangementKind, shift: float = 0.0) -> Arrangement:
    """16 bars of 4/4 at 120 BPM from 3 s, notes on eighths, a slide and a bend."""
    beats = tuple(Beat(time=round(3.0 + shift + 0.5 * i, 3),
                       measure=(i // 4 + 1) if i % 4 == 0 else -1) for i in range(65))
    notes = []
    for k in range(40):
        t = round(3.0 + shift + 0.25 * k * 3, 3)
        if k % 5 == 0:
            notes.append(TabNote(1, 5, t, 0.5, techniques=frozenset({Technique.SLIDE}),
                                 slide_to_fret=7))
        elif k % 7 == 0:
            notes.append(TabNote(2, 7, t, 0.5, techniques=frozenset({Technique.BEND}),
                                 bend_semitones=1.0))
        else:
            notes.append(TabNote(k % 6, 2 + k % 5, t, 0.0,
                                 techniques=frozenset({Technique.PALM_MUTE}) if k % 3 else
                                 frozenset()))
    return Arrangement(
        kind=kind, metadata=SongMetadata(title="Ensaio", artist="Banda", album="Disco",
                                         year=2024, song_length=36.0),
        tuning=Tuning(), notes=notes, sections=[Section("verse", 3.0), Section("chorus", 19.0)],
        tempo_map=TempoMap(beats=beats, average_bpm=120.0),
    )


def _psarc(tmp_path: Path, rhythm_shift: float = 0.0) -> Path:
    audio = tmp_path / "audio.wav"
    audio.write_bytes(b"RIFF....WAVEfmt ")
    result = NativePsarcPacker().package(
        [_chart(ArrangementKind.LEAD), _chart(ArrangementKind.RHYTHM, rhythm_shift)],
        audio, tmp_path / "bundle",
    )
    assert result.psarc_path is not None
    return result.psarc_path


def test_a_psarc_is_read_back_into_its_charts_bars_and_song(tmp_path: Path) -> None:
    song = read_psarc_song(_psarc(tmp_path))
    assert (song.title, song.artist, song.album, song.year) == ("Ensaio", "Banda", "Disco", 2024)
    assert [c.kind for c in song.charts] == [ArrangementKind.LEAD, ArrangementKind.RHYTHM]
    assert song.bar_times[:3] == pytest.approx([3.0, 5.0, 7.0], abs=1e-3)
    assert len(song.bar_times) == 16
    want = _chart(ArrangementKind.LEAD).notes
    got = song.charts[0].arrangement.notes
    assert [(round(n.time, 3), n.string, n.fret) for n in got] == \
        [(n.time, n.string, n.fret) for n in want]
    slide = next(n for n in got if n.slide_to_fret is not None)
    assert slide.slide_to_fret == 7 and Technique.SLIDE in slide.techniques
    bend = next(n for n in got if n.bend_semitones)
    assert bend.bend_semitones == pytest.approx(1.0) and Technique.BEND in bend.techniques
    assert sum(Technique.PALM_MUTE in n.techniques for n in got) == \
        sum(Technique.PALM_MUTE in n.techniques for n in want)
    assert song.charts[0].tone_base  # the path's default tone, with its gear
    assert {t["key"] for t in song.tones} >= {song.charts[0].tone_base}


def test_the_guitar_pro_file_puts_every_note_back_where_the_psarc_played_it(
    tmp_path: Path,
) -> None:
    song = read_psarc_song(_psarc(tmp_path))
    gp = tmp_path / "song.gp5"
    report = write_arrangements_gp5([(c.arrangement, c.kind.value) for c in song.charts], gp,
                                    quantize_div=8)
    assert report.notes_dropped == 0 and report.string_clashes == 0
    for i, chart in enumerate(song.charts):
        parsed = parse_gp_track(gp, i, offset_s=song.bar_times[0], bar_times=song.bar_times)
        got = sorted((round(n.time, 3), n.string, n.fret) for n in parsed.notes)
        assert got == sorted((round(n.time, 3), n.string, n.fret)
                             for n in chart.arrangement.notes)


def test_a_chart_with_bars_of_its_own_is_put_on_the_first_charts_bars(tmp_path: Path) -> None:
    song = read_psarc_song(_psarc(tmp_path, rhythm_shift=0.04))
    rhythm = song.charts[1].arrangement.notes
    assert rhythm[0].time == pytest.approx(3.0, abs=1e-3)  # was 3.04, on Lead's bar 1
    assert any("Rhythm" in w and "40 ms" in w for w in song.warnings)


def test_a_note_a_hair_before_a_bar_line_is_written_on_it_not_a_step_early(
    tmp_path: Path,
) -> None:
    chart = _chart(ArrangementKind.LEAD)
    chart = replace(chart, notes=[TabNote(0, 3, 4.9995, 0.0), TabNote(1, 5, 5.5, 0.0)])
    gp = tmp_path / "edge.gp5"
    report = write_arrangements_gp5([(chart, "Lead")], gp)
    assert report.max_shift_s < 0.001
    times = sorted(round(n.time, 3) for n in parse_gp_track(gp, 0, offset_s=3.0).notes)
    assert times == [5.0, 5.5]


def _fake_vgmstream(tmp_path: Path) -> Path:
    script = tmp_path / "vgmstream-cli"
    script.write_text(
        f"#!{sys.executable}\n"
        "import sys, wave\n"
        "out = sys.argv[sys.argv.index('-o') + 1]\n"
        "w = wave.open(out, 'wb'); w.setnchannels(1); w.setsampwidth(2);"
        " w.setframerate(8000); w.writeframes(b'\\0\\0' * 8000); w.close()\n"
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    return script


@pytest.mark.skipif(os.name == "nt", reason="a shebang script stands in for vgmstream")
def test_a_wem_is_decoded_by_vgmstream_when_it_is_installed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ROCKFORGE_VGMSTREAM", str(_fake_vgmstream(tmp_path)))
    wem = tmp_path / "a.wem"
    wem.write_bytes(b"RIFF")
    out = wem_decode.decode(wem, tmp_path / "a.wav")
    assert out.read_bytes()[8:12] == b"WAVE"
    monkeypatch.setenv("ROCKFORGE_VGMSTREAM", str(tmp_path / "missing"))
    monkeypatch.setenv("PATH", str(tmp_path / "empty"))
    assert wem_decode.decoder() is None


def test_more_combo_charts_become_the_alternates_their_path_says() -> None:
    from rockforge.infrastructure.psarc_import import _kinds

    def m(name: str, asset: str, **props: int) -> dict:
        return {"ArrangementName": name, "SongAsset": f"urn:x:{asset}",
                "ArrangementProperties": {"represent": 0, **props}}

    warnings: list[str] = []
    got = _kinds([m("Combo", "s_combo", represent=1), m("Combo", "s_combo2", pathRhythm=1),
                  m("Combo", "s_combo3", pathLead=1), m("Bass", "s_bass", represent=1),
                  m("Bass", "s_bass2")], warnings)
    assert [(k.value, a["SongAsset"][6:]) for k, a in got] == [
        ("Combined", "s_combo"), ("Alternate Lead", "s_combo3"),
        ("Alternate Rhythm", "s_combo2"), ("Bass", "s_bass")]
    assert any("s_bass2" in w for w in warnings)


@pytest.fixture()
def client(tmp_path, monkeypatch):
    import importlib

    from fastapi.testclient import TestClient

    monkeypatch.setenv("ROCKFORGE_DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("ROCKFORGE_WORK_DIR", str(tmp_path / "work"))
    import rockforge.config as config
    importlib.reload(config)
    import rockforge.interfaces.api.app as app_module
    importlib.reload(app_module)
    monkeypatch.setattr(app_module, "_enqueue", lambda job: None)
    with TestClient(app_module.app) as c:
        yield c


def test_a_psarc_becomes_a_project_with_its_bars_tones_and_recording(
    tmp_path: Path, client, monkeypatch: pytest.MonkeyPatch,
) -> None:
    psarc = _psarc(tmp_path)
    monkeypatch.setenv("PATH", str(tmp_path / "nothing"))
    monkeypatch.delenv("ROCKFORGE_VGMSTREAM", raising=False)
    files = {"psarc": ("song_p.psarc", psarc.read_bytes())}
    r = client.post("/psarc/import", files=files)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "needs_recording"

    r = client.post("/psarc/import", files={**files, "audio": ("rec.wav", b"RIFF0000WAVE")})
    assert r.status_code == 202, r.text
    job = r.json()["job"]
    assert (job["title"], job["artist"], job["year"]) == ("Ensaio", "Banda", 2024)
    assert job["sync_source"] == "psarc" and not job["video_bar_times"]
    import rockforge.interfaces.api.app as app_module
    with app_module._session_factory() as session:
        params = session.get(app_module.Job, job["id"]).params
    assert params["lead_track"] == 0 and params["rhythm_track"] == 1
    assert params["offset_s"] == pytest.approx(3.0, abs=1e-3)
    assert len(params["bar_times"]) == 16
    assert set(params["arrangement_tones"]) == {"Lead", "Rhythm"}
    assert Path(params["gp_path"]).is_file()


@pytest.mark.skipif(os.name == "nt", reason="a shebang script stands in for vgmstream")
def test_the_psarcs_own_audio_is_the_recording_when_vgmstream_reads_it(
    tmp_path: Path, client, monkeypatch: pytest.MonkeyPatch,
) -> None:
    import rockforge.infrastructure.psarc_import as psarc_import

    real = psarc_import.read_psarc_song

    def with_wem(path: Path):
        song = real(path)
        song.wem = b"RIFF-not-really"
        return song

    monkeypatch.setattr(psarc_import, "read_psarc_song", with_wem)
    monkeypatch.setenv("ROCKFORGE_VGMSTREAM", str(_fake_vgmstream(tmp_path)))
    r = client.post("/psarc/import", files={"psarc": ("s.psarc", _psarc(tmp_path).read_bytes())})
    assert r.status_code == 202, r.text
    import rockforge.interfaces.api.app as app_module
    with app_module._session_factory() as session:
        source = session.get(app_module.Job, r.json()["job"]["id"]).source
    assert Path(source).suffix == ".wav" and Path(source).read_bytes()[8:12] == b"WAVE"


def test_the_copy_start_bat_downloads_is_found_without_any_setting(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from rockforge.infrastructure import wem_decode
    monkeypatch.delenv("ROCKFORGE_VGMSTREAM", raising=False)
    monkeypatch.setenv("PATH", str(tmp_path / "empty"))
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    assert wem_decode.decoder() is None
    exe = tmp_path / "RockForge" / "tools" / "vgmstream" / "vgmstream-cli.exe"
    exe.parent.mkdir(parents=True)
    exe.write_bytes(b"")
    assert wem_decode.decoder() == str(exe)

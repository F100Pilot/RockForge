"""A chord played again right after itself has no sustain, as in the game's
own charts: the tails of a chug were drawn past the next chord in game."""

from __future__ import annotations

from pathlib import Path

import guitarpro as gp

from rockforge.domain.chords import drop_repeated_chord_sustains
from rockforge.domain.music import TabNote, Technique
from rockforge.infrastructure.gpimport.parser import parse_gp_track


def _chord(time: float, sustain: float, frets: tuple[int, ...] = (10, 10, 10),
           **kw: object) -> list[TabNote]:
    return [TabNote(string=s, fret=f, time=time, sustain=sustain, **kw)  # type: ignore[arg-type]
            for s, f in enumerate(frets)]


def _sustains(notes: list[TabNote]) -> list[float]:
    by_time: dict[float, float] = {}
    for n in notes:
        by_time[n.time] = max(by_time.get(n.time, 0.0), n.sustain)
    return [by_time[t] for t in sorted(by_time)]


def test_every_chord_of_a_run_of_the_same_chord_loses_its_sustain() -> None:
    notes = _chord(0.0, 0.5) + _chord(0.5, 0.5) + _chord(1.0, 0.5)
    assert _sustains(drop_repeated_chord_sustains(notes)) == [0.0, 0.0, 0.0]


def test_a_chord_followed_by_another_shape_or_a_single_note_keeps_it() -> None:
    notes = (_chord(0.0, 0.5) + _chord(0.5, 0.5, (12, 12, 12))
             + [TabNote(string=0, fret=10, time=1.0, sustain=0.5)] + _chord(1.5, 0.5))
    assert _sustains(drop_repeated_chord_sustains(notes)) == [0.5, 0.5, 0.5, 0.5]


def test_the_same_chord_after_a_long_rest_is_a_new_one() -> None:
    notes = _chord(0.0, 0.5) + _chord(2.0, 0.5)  # 1.5 s after the first one ends
    assert _sustains(drop_repeated_chord_sustains(notes)) == [0.5, 0.5]


def test_a_repeated_chord_whose_sustain_is_drawn_on_keeps_it() -> None:
    vib = frozenset({Technique.VIBRATO})
    notes = _chord(0.0, 0.5, techniques=vib) + _chord(0.5, 0.5)
    assert _sustains(drop_repeated_chord_sustains(notes)) == [0.5, 0.0]


def _gp5(tmp_path: Path) -> Path:
    """120 BPM: three half-note power chords 10-10-10, then a half note C5 at 12."""
    song = gp.Song()
    song.tempo = 120
    voice = song.tracks[0].measures[0].voices[0]
    voice.beats = []
    for fret in (10, 10, 12):
        beat = gp.Beat(voice)
        beat.status, beat.duration = gp.BeatStatus.normal, gp.Duration(value=2)
        for string in (6, 5, 4):
            note = gp.Note(beat)
            note.string, note.value = string, fret
            beat.notes.append(note)
        voice.beats.append(beat)
    song.newMeasure()
    path = tmp_path / "chug.gp5"
    gp.write(song, str(path))
    return path


def test_a_gp5_chug_has_no_tails_but_the_chord_after_it_does(tmp_path: Path) -> None:
    held = _sustains(parse_gp_track(_gp5(tmp_path), 0).notes)
    assert held[:2] == [0.0, 0.0] and held[2] > 0

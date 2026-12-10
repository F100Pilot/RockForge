"""Chord symbols of the Guitar Pro file ("Am", "G/B") are the names Rocksmith shows on the
chords, instead of names worked out from the pitches; a chord without one keeps the
worked-out name. They reach the arrangement XML, the SNG and the editor, survive the XML
being read back, and are written in the Guitar Pro export."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from pathlib import Path

import guitarpro as gp

from rockforge.application.gp_pipeline import GenerateFromGpUseCase, GpJobSpec
from rockforge.domain.arrangement import SongMetadata
from rockforge.domain.chords import chord_display
from rockforge.domain.music import STANDARD_E_MIDI, TabNote
from rockforge.infrastructure.gpexport.arrangement_writer import write_arrangement_gp5
from rockforge.infrastructure.gpimport.gpif_parser import _chord_names
from rockforge.infrastructure.packaging.dlcbuilder import DlcBuilderPackager
from rockforge.infrastructure.packaging.psarc.sng import from_arrangement, read_sng, write_sng
from rockforge.infrastructure.rsxml.reader import read_arrangement_xml

PRINTED = "Am(add9)/E"  # what no pitch-based naming would come up with


class _Ingestor:
    def fetch(self, source: str, workdir: Path) -> Path:
        workdir.mkdir(parents=True, exist_ok=True)
        path = workdir / "input.wav"
        path.write_bytes(b"RIFF")
        return path


class _Normalizer:
    def normalize(
        self, audio: Path, workdir: Path, offset_s: float = 0.0, pad_start_s: float = 0.0
    ) -> Path:
        return audio


def _chord_beat(voice, shape, name: str = "") -> None:  # noqa: ANN001
    beat = gp.Beat(voice, status=gp.BeatStatus.normal)
    beat.duration = gp.Duration(value=2)
    for string, fret in shape:
        beat.notes.append(gp.Note(beat, value=fret, string=string, type=gp.NoteType.normal))
    if name:
        frets = [-1] * 6
        for string, fret in shape:
            frets[string - 1] = fret
        beat.effect.chord = gp.Chord(
            6, name=name, sharp=False, add=False, firstFret=1, strings=frets
        )
    voice.beats.append(beat)


def _score(path: Path) -> Path:
    song = gp.Song()
    song.title, song.artist, song.tempo = "Chords", "Band", 120
    song.tracks[0].name = "Rhythm Guitar"
    voice = song.tracks[0].measures[0].voices[0]
    _chord_beat(voice, [(5, 0), (4, 2), (3, 2), (2, 0)], PRINTED)  # strings 1 = high e
    _chord_beat(voice, [(6, 3), (5, 2), (4, 0), (3, 0)])  # no symbol: G, named from its notes
    gp.write(song, str(path))
    return path


def test_printed_chord_names_reach_the_xml_the_sng_and_the_xml_read_back(tmp_path: Path) -> None:
    use_case = GenerateFromGpUseCase(
        ingestor=_Ingestor(), normalizer=_Normalizer(), packager=DlcBuilderPackager()
    )
    spec = GpJobSpec(gp_path=_score(tmp_path / "chords.gp5"), audio_source="x.wav", lead_track=0)
    result = use_case.run(spec, SongMetadata(title="Chords", artist="Band"), tmp_path / "w")
    xml_path = next(p for p in result.packaging.xml_paths if "vocals" not in p.name)
    root = ET.parse(xml_path).getroot()
    names = [t.get("chordName") for t in root.findall("chordTemplates/chordTemplate")]
    assert names[0] == PRINTED and names[1] not in ("", PRINTED)  # the G is worked out

    arrangement = read_arrangement_xml(xml_path)
    printed = {n.chord_name for n in arrangement.notes if n.time == arrangement.notes[0].time}
    assert printed == {PRINTED}
    assert {n.chord_name for n in arrangement.notes} == {PRINTED, names[1]}
    sng = read_sng(write_sng(from_arrangement(arrangement)))
    assert [t.name for t in sng.chord_templates][:2] == names[:2]

    # Exported to Guitar Pro: each chord's name over its beat, with its frets as the diagram.
    report = write_arrangement_gp5(arrangement, tmp_path / "corrected.gp5", track_name="Rhythm")
    assert report.notes_written == 8
    beats = gp.parse(str(tmp_path / "corrected.gp5")).tracks[0].measures[0].voices[0].beats
    chords = [(b.effect.chord.name, b.effect.chord.strings) for b in beats if b.effect.chord]
    assert chords == [(PRINTED, [-1, 0, 2, 2, 0, -1]), (names[1], [-1, -1, 0, 0, 2, 3])]


def test_the_printed_name_wins_over_the_worked_out_one() -> None:
    frets = (-1, 0, 2, 2, 1, 0)
    notes = [
        TabNote(string=s, fret=f, time=0.0, sustain=0.5) for s, f in enumerate(frets) if f >= 0
    ]
    assert chord_display(frets, notes, STANDARD_E_MIDI)[1] == "Am"
    named = [TabNote(string=n.string, fret=n.fret, time=0.0, sustain=0.5, chord_name="A-")
             for n in notes]
    assert chord_display(frets, named, STANDARD_E_MIDI)[1] == "A-"


def test_gp7_chord_names_come_from_the_diagram_collection() -> None:
    track = ET.fromstring(
        """<Track><Staves><Staff><Properties>
             <Property name="DiagramCollection"><Items>
               <Item id="0" name="Am"/><Item id="1" name=" G/B "/><Item id="2" name=""/>
             </Items></Property>
             <Property name="Tuning"><Pitches>40 45 50 55 59 64</Pitches></Property>
           </Properties></Staff></Staves></Track>"""
    )
    assert _chord_names(track) == {"0": "Am", "1": "G/B"}

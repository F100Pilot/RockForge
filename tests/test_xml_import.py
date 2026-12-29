# ruff: noqa: E501 — the invented XML is one element per line
"""A Rocksmith arrangement XML compiled to an SNG as authored, and packed.

Every chart here is invented. The port was checked against the game's own
files by hand (an official song's XMLs against its SNGs): identical except the
note hash, the fret numbering flags and what the XMLs themselves lost — see
CLAUDE.md "Building a PSARC from Rocksmith XMLs".
"""

from __future__ import annotations

import json
import struct
from pathlib import Path

import pytest

from rockforge.infrastructure.packaging.psarc import container, crypto
from rockforge.infrastructure.packaging.psarc.sng_io import read_sng, write_sng
from rockforge.infrastructure.packaging.psarc.sng_model import (
    SngDna,
    SngModel,
    SngNewLinkedDifficulty,
    SngNote,
    SngPhraseExtraInfo,
    note_numbers,
)
from rockforge.infrastructure.packaging.psarc.xml_package import (
    XmlChart,
    asset_suffix,
    build_xml_psarc,
    tones_from_game_manifests,
)
from rockforge.infrastructure.packaging.psarc.xml_to_sng import (
    M_CHILD,
    M_CHORD,
    M_CHORD_NOTES,
    M_CHORD_PANEL,
    M_PARENT,
    M_SINGLE,
    M_SLIDE,
    M_SUSTAIN,
    _mark_chord_panels,
    vocals_to_sng,
    xml_to_sng,
)
from rockforge.infrastructure.rsxml.song2014 import (
    Song2014Error,
    XmlChordTemplate,
    read_instrumental,
    read_vocals,
    time_code,
)

pytest.importorskip("cryptography")

SONG = """<?xml version="1.0" encoding="utf-8"?>
<song version="7">
  <title>Invented Song</title>
  <arrangement>{arr}</arrangement>
  <part>1</part>
  <songLength>20.000</songLength>
  <averageTempo>120</averageTempo>
  <tuning string0="0" string1="0" string2="0" string3="0" string4="0" string5="0" />
  <capo>0</capo>
  <artistName>Nobody</artistName>
  <albumName>Nowhere</albumName>
  <albumYear>2001</albumYear>
  <arrangementProperties represent="1" bonusArr="0" pathLead="{lead}" pathRhythm="0" pathBass="{bass}" routeMask="{route}" Metronome="0" />
  <lastConversionDateTime>01-02-03 04:05</lastConversionDateTime>
  <phrases count="3">
    <phrase maxDifficulty="0" name="COUNT" />
    <phrase maxDifficulty="1" name="A" />
    <phrase maxDifficulty="0" name="END" />
  </phrases>
  <newLinkedDiffs count="1"><newLinkedDiff levelBreak="-1" ratio="1.000" phrases="1"><nld_phrase id="1" /></newLinkedDiff></newLinkedDiffs>
  <phraseIterations count="4">
    <phraseIteration time="1.000" phraseId="0" />
    <phraseIteration time="2.000" phraseId="1"><heroLevels><heroLevel difficulty="0" hero="1" /><heroLevel difficulty="1" hero="2" /></heroLevels></phraseIteration>
    <phraseIteration time="6.000" phraseId="1"><heroLevels><heroLevel difficulty="0" hero="1" /><heroLevel difficulty="1" hero="2" /><heroLevel difficulty="1" hero="3" /></heroLevels></phraseIteration>
    <phraseIteration time="18.000" phraseId="2" />
  </phraseIterations>
  <phraseProperties count="1"><phraseProperty phraseId="1" redundant="2" levelJump="-1" empty="0" difficulty="1" /></phraseProperties>
  <chordTemplates count="1">
    <chordTemplate chordName="A5" displayName="A5" finger0="1" finger1="3" finger2="-1" finger3="-1" finger4="-1" finger5="-1" fret0="5" fret1="7" fret2="-1" fret3="-1" fret4="-1" fret5="-1" />
  </chordTemplates>
  <ebeats count="4">
    <ebeat time="1.000" measure="1" /><ebeat time="1.500" measure="-1" />
    <ebeat time="2.000" measure="2" /><ebeat time="2.500" measure="-1" />
  </ebeats>
  <tonebase>Song_clean</tonebase>
  <tonea>Song_clean</tonea>
  <toneb>Song_DIST</toneb>
  <tonec /><toned />
  <tones count="1"><tone time="6.000" id="1" name="Song_DIST" /></tones>
  <sections count="2">
    <section name="verse" number="1" startTime="2.000" />
    <section name="chorus" number="1" startTime="6.000" />
  </sections>
  <events count="2"><event time="2.000" code="dna_riff" /><event time="3.000" code="E3" /></events>
  <levels count="2">
    <level difficulty="0">
      <notes count="1"><note time="2.000" string="0" fret="5" sustain="0.000" /></notes>
      <chords count="0" />
      <anchors count="1"><anchor time="2.000" fret="5" width="4.000" /></anchors>
      <handShapes count="0" />
    </level>
    <level difficulty="1">
      <notes count="3">
        <note time="2.0009" string="0" fret="5" sustain="0.500" linkNext="1" slideTo="7" />
        <note time="2.501" string="0" fret="7" sustain="0.000" />
        <note time="3.000" string="2" fret="0" sustain="0.000" />
      </notes>
      <chords count="1">
        <chord time="6.000" chordId="0" highDensity="0"><chordNote time="6.000" string="0" fret="5" sustain="1.000" /><chordNote time="6.000" string="1" fret="7" sustain="1.000" /></chord>
      </chords>
      <anchors count="2"><anchor time="2.000" fret="5" width="4.000" /><anchor time="6.000" fret="3" width="4.000" /></anchors>
      <handShapes count="1"><handShape chordId="0" startTime="6.000" endTime="7.500" /></handShapes>
    </level>
  </levels>
</song>
"""

VOCALS = """<?xml version="1.0" encoding="utf-8"?>
<vocals count="2">
  <vocal time="2.000" note="60" length="0.400" lyric="Hel-" />
  <vocal time="2.500" note="62" length="0.400" lyric="lo+" />
</vocals>
"""


def _song(tmp_path: Path, name: str = "invented_lead1.xml", arr: str = "Lead",
          lead: int = 1, bass: int = 0, route: int = 1) -> Path:
    path = tmp_path / name
    path.write_text(SONG.format(arr=arr, lead=lead, bass=bass, route=route), encoding="utf-8")
    return path


def test_times_keep_three_decimals_without_rounding() -> None:
    assert time_code("2.0009") == 2000
    assert time_code("10") == 10000
    assert time_code("0.5") == 500
    assert time_code("-1.25") == -1250
    with pytest.raises(Song2014Error):
        time_code("abc")


def test_the_xml_is_read_whole(tmp_path: Path) -> None:
    arr = read_instrumental(_song(tmp_path))
    assert [lv.difficulty for lv in arr.levels] == [0, 1]
    first = arr.phrase_iterations[1]
    # Official files leave the hard level out when it equals Medium.
    assert (first.easy, first.medium, first.hard) == (0, 1, 1)
    assert arr.levels[1].notes[0].time == 2000
    assert arr.levels[1].notes[0].has(1)  # linkNext
    assert arr.levels[1].chords[0].chord_notes[1].fret == 7
    assert arr.tone_names[:2] == ["Song_clean", "Song_DIST"]
    assert arr.new_linked_diffs[0].phrase_ids == [1]
    assert arr.last_conversion == "01-02-03 04:05"


def test_a_level_with_a_note_before_its_first_anchor_is_refused(tmp_path: Path) -> None:
    path = tmp_path / "bad.xml"
    path.write_text(
        SONG.format(arr="Lead", lead=1, bass=0, route=1).replace(
            '<anchor time="2.000" fret="5" width="4.000" /></anchors>\n      <handShapes count="0" />',
            '<anchor time="2.500" fret="5" width="4.000" /></anchors>\n      <handShapes count="0" />',
        ),
        encoding="utf-8",
    )
    with pytest.raises(Song2014Error, match="before its first anchor"):
        read_instrumental(path)


def test_each_level_is_compiled_as_the_xml_has_it(tmp_path: Path) -> None:
    model = xml_to_sng(read_instrumental(_song(tmp_path)))
    assert len(model.arrangements) == 2
    easy, full = model.arrangements
    assert len(easy.notes) == 1 and len(full.notes) == 4
    parent, child, open_note, chord = full.notes
    # A linked slide hands on to the note at its end on the same string.
    assert parent.mask & M_PARENT and parent.mask & M_SLIDE and parent.mask & M_SUSTAIN
    assert child.mask & M_CHILD and child.parent_prev_note == 0
    assert open_note.mask & M_SINGLE and not open_note.mask & M_CHILD
    assert full.anchor_extensions[0].fret == 7
    # A chord with chord notes: its panel, its chord notes and its sustain.
    assert chord.mask & M_CHORD_PANEL and chord.mask & M_CHORD_NOTES
    assert chord.chord_notes_id == 0 and abs(chord.sustain - 1.0) < 1e-6
    assert chord.fingerprint_id == (0, -1) and chord.anchor_fret == 3
    # A fret is numbered when it is new on screen (the 7 too), an open string never.
    assert [n.note_flags for n in full.notes] == [1, 1, 0, 1]
    # Notes linked inside their phrase iteration.
    assert (parent.prev_iter_note, parent.next_iter_note) == (-1, 1)
    assert child.next_iter_note == 2 and open_note.next_iter_note == -1


def test_the_tables_around_the_notes_come_from_the_xml(tmp_path: Path) -> None:
    model = xml_to_sng(read_instrumental(_song(tmp_path)))
    assert [p.phrase_iteration_links for p in model.phrases] == [1, 2, 1]
    assert model.chord_templates[0].notes[:2] == (45, 52)
    assert model.phrase_extra_info == [SngPhraseExtraInfo(1, 1, 0, -1, 2)]
    assert model.new_linked_difficulties == [SngNewLinkedDifficulty(-1, (1,))]
    assert [d.dna_id for d in model.dnas] == [2]
    assert [(t.time, t.tone_id) for t in model.tones] == [(6.0, 1)]
    verse, chorus = model.sections
    assert (verse.start_phrase_iteration_id, verse.end_phrase_iteration_id) == (1, 1)
    # A section's strings are added to the section before it.
    assert verse.string_mask[1] == 0b111 and chorus.string_mask[1] == 0b011
    meta = model.metadata
    assert meta.max_difficulty == 1 and meta.last_conversion == "01-02-03 04:05"
    assert meta.max_notes_and_chords == 4.0  # hard level 1 in both iterations
    assert abs(meta.first_note_time - 2.0) < 1e-6
    assert meta.capo_fret == 255


def test_what_rockforge_never_wrote_now_survives_the_bytes() -> None:
    model = SngModel(
        phrase_extra_info=[SngPhraseExtraInfo(3, 2, 1, -1, 7)],
        new_linked_difficulties=[SngNewLinkedDifficulty(-1, (1, 4))],
        dnas=[SngDna(1.5, 3)],
    )
    back = read_sng(write_sng(model))
    assert back.phrase_extra_info == model.phrase_extra_info
    assert back.new_linked_difficulties == model.new_linked_difficulties
    assert back.dnas == model.dnas
    # The entry is 16 bytes: the old reader skipped 12 and lost its place.
    assert struct.calcsize("<iiibhx") == 16


def test_the_compiled_chart_round_trips_through_the_bytes(tmp_path: Path) -> None:
    model = xml_to_sng(read_instrumental(_song(tmp_path)))
    back = read_sng(write_sng(model))
    assert [len(lv.notes) for lv in back.arrangements] == [1, 4]
    assert back.arrangements[1].notes[1].parent_prev_note == 0
    assert back.sections[0].string_mask == model.sections[0].string_mask


def test_vocals_keep_their_pitches_and_the_empty_metadata(tmp_path: Path) -> None:
    path = tmp_path / "v.xml"
    path.write_text(VOCALS, encoding="utf-8")
    model = vocals_to_sng(read_vocals(path))
    assert [(v.lyric, v.note) for v in model.vocals] == [("Hel-", 60), ("lo+", 62)]
    assert model.metadata.string_count == 0 and model.metadata.max_score == 0.0


def _manifest_with_tones(*keys: str) -> bytes:
    return json.dumps({"Entries": {"x": {"Attributes": {"Tones": [
        {"Key": k, "Name": k, "Volume": "-18", "GearList": {}} for k in keys
    ]}}}}).encode()


def test_a_psarc_is_packed_from_the_xmls_with_their_own_tones(tmp_path: Path) -> None:
    gear = tones_from_game_manifests({"m.json": _manifest_with_tones("song_clean", "Song_dist")})
    charts = [
        XmlChart(asset_suffix("invented_combo1"), read_instrumental(_song(tmp_path, arr="Combo"))),
        XmlChart(asset_suffix("invented_combo2"),
                 read_instrumental(_song(tmp_path, "invented_combo2.xml", arr="Combo"))),
    ]
    bass = _song(tmp_path, "invented_bass.xml", arr="Bass", lead=0, bass=1, route=4)
    bass.write_text(bass.read_text(encoding="utf-8").replace("Song_clean", "Song_bass")
                    .replace("Song_DIST", "Song_bass"), encoding="utf-8")
    charts.append(XmlChart(asset_suffix(bass.stem), read_instrumental(bass)))
    vocals = tmp_path / "v.xml"
    vocals.write_text(VOCALS, encoding="utf-8")
    wem = b"RIFF" + bytes(200)
    out = build_xml_psarc(charts, tmp_path / "out.psarc", wem=wem, vocals=read_vocals(vocals),
                          tone_gear=gear)
    assert out.song_key == "NobodyInventedSong"
    assert out.charts == ["Combo 1", "Combo 2", "Bass"]
    # The bass names no tone with gear, so it takes the path's default; said.
    assert len(out.warnings) == 2 and all(w.startswith("Bass") for w in out.warnings)
    entries = container.unpack(out.path.read_bytes())
    key = "nobodyinventedsong"
    for suffix in ("combo1", "combo2", "bass", "vocals"):
        assert f"songs/bin/generic/{key}_{suffix}.sng" in entries
    combo1 = json.loads(entries[f"manifests/songs_dlc_{key}/{key}_combo1.json"])
    attrs = next(iter(combo1["Entries"].values()))["Attributes"]
    # The tone names find their gear whatever their case.
    assert attrs["Tone_Base"] == "song_clean" and attrs["Tone_B"] == "Song_dist"
    assert [t["Key"] for t in attrs["Tones"]] == ["song_clean", "Song_dist"]
    assert attrs["ArrangementName"] == "Combo" and attrs["SongPartition"] == 1
    # The game's own numbering (Lead 0, Rhythm 1, Combo 2, Bass 3), as the
    # official manifests carry it.
    assert attrs["ArrangementType"] == 2
    assert attrs["NotesHard"] == 4 and attrs["MaxPhraseDifficulty"] == 1
    assert "Metronome" not in attrs["ArrangementProperties"]
    # The vocals' manifest is the one a Guitar Pro build writes, and none has a
    # null: a program reading them (RockSniffer) refuses the song over one.
    sung = json.loads(entries[f"manifests/songs_dlc_{key}/{key}_vocals.json"])
    sung_attrs = next(iter(sung["Entries"].values()))["Attributes"]
    assert sung_attrs["SongXml"] == f"urn:application:xml:{key}_vocals"
    assert sung_attrs["AlbumArt"] == f"urn:image:dds:album_{key}"
    assert "ArrangementType" not in sung_attrs
    for name, data in entries.items():
        if name.endswith((".json", ".hsan")):
            assert b": null" not in data, name
            assert name.endswith(".hsan") or json.loads(data)["IterationVersion"] == 2
    combo2 = json.loads(entries[f"manifests/songs_dlc_{key}/{key}_combo2.json"])
    assert next(iter(combo2["Entries"].values()))["Attributes"]["SongPartition"] == 2
    # The xblock reads each manifest by its entity's name in lower case.
    xblock = entries[f"gamexblocks/nsongs/{key}.xblock"].decode("utf-8")
    for suffix in ("combo1", "combo2", "bass"):
        assert f"urn:database:json-db:{key}_{suffix}\"" in xblock
    # The audio goes in as it is.
    assert wem in entries.values()
    sng = read_sng(crypto.unpack_sng(entries[f"songs/bin/generic/{key}_combo1.sng"]))
    assert len(sng.arrangements) == 2


def _note(time: float, *, string: int = 0, fret: int = 5, chord: int = -1, shape: int = -1,
          anchor: int = 5) -> SngNote:
    mask = (M_CHORD if chord != -1 else M_SINGLE)
    return SngNote(time=time, string=-1 if chord != -1 else string, fret=-1 if chord != -1 else fret,
                   sustain=0.0, bend=0.0, mask=mask, chord_id=chord, anchor_fret=anchor,
                   fingerprint_id=(shape, -1))


def test_a_chord_repeating_what_the_hand_holds_is_drawn_as_an_empty_frame() -> None:
    """The game's own files (381 094 of 382 235 chords): the panel on every
    chord except one whose note before, in the same hand shape, is that chord
    or one of its notes."""
    templates = [XmlChordTemplate(name="C5", display_name="C5", fingers=[-1] * 6,
                                  frets=[8, 10, 10, -1, -1, -1])]
    notes = [
        _note(1.0, chord=0, shape=0),                 # first of the shape
        _note(1.3, string=0, fret=8, shape=0),        # one of its notes
        _note(1.6, chord=0, shape=0),                 # back to it: no panel
        _note(1.9, chord=0, shape=0),                 # the same chord again: no panel
        _note(2.2, string=3, fret=12, shape=0),       # a note that is not the chord's
        _note(2.5, chord=0, shape=0),                 # a panel again
        _note(2.8, chord=0, shape=1),                 # a new hand shape
    ]
    _mark_chord_panels(notes, templates)
    panels = [bool(n.mask & M_CHORD_PANEL) for n in notes if n.mask & M_CHORD]
    assert panels == [True, False, False, True, True]


def test_a_fret_is_numbered_when_it_is_new_on_screen() -> None:
    notes = [
        _note(1.0, fret=5),
        _note(1.5, fret=7),
        _note(2.0, fret=5),               # numbered 1 s ago
        _note(3.5, fret=7),               # numbered 2 s ago
        _note(4.0, fret=5),               # 3 s after it was numbered
        _note(4.2, fret=0),               # an open string, never
        _note(4.5, fret=5, anchor=3),     # the hand moved: numbered again at once
        _note(4.6, fret=5, anchor=3),
        _note(4.7, chord=0, anchor=3),    # a chord with a fret not numbered yet
        _note(4.8, chord=0, anchor=3),
    ]
    assert note_numbers(notes, [(7, 9, -1, 255, 255, 255)]) == [1, 1, 0, 0, 1, 0, 1, 0, 1, 0]

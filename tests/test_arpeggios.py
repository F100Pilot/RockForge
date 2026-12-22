"""Arpeggios: single notes let ring across one chord shape, drawn by Rocksmith
as a shape over them — an "-arp" chord template in a hand shape (the SNG's
Fingerprints2), as Rocksmith2014.NET converts it (ChordTemplate.IsArpeggio,
XmlToSngLevel partitioning the hand shapes, XmlToSngNote's Arpeggio mask).

Guitar Pro carries no arpeggio marking a chart can use, so they are derived
(``chords.arpeggio_spans``); these tests pin what counts as one.
"""

from __future__ import annotations

from dataclasses import replace

from rockforge.domain.arrangement import Arrangement, ArrangementKind, Section, SongMetadata
from rockforge.domain.chords import arpeggio_spans, broken_chords, chart_arpeggios
from rockforge.domain.music import Beat, TabNote, Technique, TempoMap, Tuning
from rockforge.infrastructure.packaging.psarc.sng import (
    CHORD_MASK_ARPEGGIO,
    NOTE_MASK_ARPEGGIO,
    from_arrangement,
    read_sng,
    write_sng,
)
from rockforge.infrastructure.packaging.psarc.sng_build import _chart_hand_shapes
from rockforge.infrastructure.packaging.psarc.sng_model import (
    NOTE_MASK_CHORD,
    NOTE_MASK_STRUM,
    SngNote,
    chord_panel_masks,
)
from rockforge.infrastructure.packaging.psarc.verify import check_sng
from rockforge.infrastructure.rsxml.writer import render_arrangement

RING = frozenset({Technique.LET_RING})
C_SHAPE = ((1, 3), (2, 2), (3, 0), (4, 1))  # C major, string by string


def _c_arpeggio(t0: float = 10.0, step: float = 0.25, **kw: object) -> list[TabNote]:
    return [TabNote(s, f, t0 + k * step, 0.5, RING, **kw)  # type: ignore[arg-type]
            for k, (s, f) in enumerate(C_SHAPE)]


def _groups(notes: list[TabNote]) -> list[list[TabNote]]:
    out: dict[float, list[TabNote]] = {}
    for n in sorted(notes, key=lambda n: n.time):
        out.setdefault(n.time, []).append(n)
    return list(out.values())


def _chart(notes: list[TabNote]) -> Arrangement:
    beats = tuple(Beat(time=round(1.0 + 0.5 * i, 3), measure=(i // 4 + 1) if i % 4 == 0 else -1)
                  for i in range(70))
    return Arrangement(
        kind=ArrangementKind.LEAD, metadata=SongMetadata(title="A", artist="B", song_length=36.0),
        tuning=Tuning(), notes=sorted(notes, key=lambda n: (n.time, n.string)),
        sections=[Section("verse", 1.0, 1)],
        tempo_map=TempoMap(beats=beats, average_bpm=120.0),
    )


def _melody() -> list[TabNote]:
    return [TabNote(5, 5 + k % 3, 2.0 + 0.5 * k, 0.2) for k in range(14)]


def test_single_notes_let_ring_across_a_shape_are_an_arpeggio() -> None:
    notes = [*_c_arpeggio(), TabNote(0, 3, 12.0, 0.3)]
    spans = arpeggio_spans(_groups(notes))
    assert spans == [(0, 3, (-1, 3, 2, 0, 1, -1), 10.75 + 0.5 + 0.001)]
    # ... and the shape stops at the next note when the last one rings on.
    tight = [*_c_arpeggio(), TabNote(0, 3, 11.0, 0.3)]
    assert arpeggio_spans(_groups(tight))[0][3] == 11.0


def test_what_is_not_an_arpeggio() -> None:
    ring_less = [TabNote(s, f, 10.0 + k * 0.25, 0.5) for k, (s, f) in enumerate(C_SHAPE)]
    cases = {
        "not let ring": ring_less,
        "two notes": _c_arpeggio()[:2],
        "a slide moves the hand": _c_arpeggio(slide_to_fret=5),
        "one string, three notes": [TabNote(2, 2, 10.0 + k * 0.25, 0.2, RING) for k in range(3)],
        "wider than one hand": [TabNote(1, 3, 10.0, 0.2, RING), TabNote(2, 5, 10.25, 0.2, RING),
                                TabNote(3, 7, 10.5, 0.2, RING)],
        "a rest between": [*_c_arpeggio()[:2], *_c_arpeggio(13.0)[2:]],
    }
    for why, notes in cases.items():
        assert arpeggio_spans(_groups(notes)) == [], why


def test_a_chord_or_another_fret_on_a_string_ends_it() -> None:
    chord = [TabNote(0, 3, 10.5, 0.2), TabNote(1, 3, 10.5, 0.2)]
    notes = [*_c_arpeggio()[:2], *chord, *[TabNote(s, f, 11.0 + k * 0.25, 0.5, RING)
                                           for k, (s, f) in enumerate(C_SHAPE)]]
    assert [(a, b) for a, b, _, _ in arpeggio_spans(_groups(notes))] == [(3, 6)]
    moved = [*_c_arpeggio(), TabNote(1, 5, 11.0, 0.5, RING), TabNote(2, 5, 11.25, 0.5, RING),
             TabNote(3, 5, 11.5, 0.5, RING)]
    assert [(a, b) for a, b, _, _ in arpeggio_spans(_groups(moved))] == [(0, 3), (4, 6)]
    # Within the same hand: the A string from fret 3 to 2 is another shape.
    near = [*_c_arpeggio(), TabNote(1, 2, 11.0, 0.5, RING), TabNote(2, 3, 11.25, 0.5, RING),
            TabNote(3, 2, 11.5, 0.5, RING)]
    assert [(a, b) for a, b, _, _ in arpeggio_spans(_groups(near))] == [(0, 3), (4, 6)]


def test_the_xml_writes_an_arp_template_and_its_hand_shape() -> None:
    song = render_arrangement(_chart([*_melody(), *_c_arpeggio(20.0)]))
    templates = song.findall("chordTemplates/chordTemplate")
    arp = next(i for i, t in enumerate(templates) if t.get("displayName") == "C-arp")
    assert templates[arp].get("chordName") == "C"
    assert [templates[arp].get(f"fret{i}") for i in range(6)] == ["-1", "3", "2", "0", "1", "-1"]
    shape = next(h for h in song.iter("handShape") if h.get("chordId") == str(arp))
    assert (shape.get("startTime"), shape.get("endTime")) == ("20.000", "21.251")


def test_the_sng_carries_it_in_fingerprints2_with_the_arpeggio_mask() -> None:
    model = from_arrangement(_chart([*_melody(), *_c_arpeggio(20.0)]))
    arp = [i for i, t in enumerate(model.chord_templates) if t.mask & CHORD_MASK_ARPEGGIO]
    assert len(arp) == 1
    template = model.chord_templates[arp[0]]
    assert template.name == "C" and template.fingers[1:5] == (3, 2, -1, 1)
    for model_ in (model, read_sng(write_sng(model))):
        assert check_sng(model_) == []
        # The full chart: every level showing the arpeggio's first note.
        full = [lv for lv in model_.arrangements
                if any(abs(n.time - 20.0) < 1e-6 for n in lv.notes)]
        assert full
        for lv in full:
            assert [(f.chord_id, round(f.start_time, 3)) for f in lv.fingerprints2] == [
                (arp[0], 20.0)]
            for n in lv.notes:
                inside = 20.0 <= n.time < 21.251
                assert (n.fingerprint_id[1] == 0) == inside
                assert bool(n.mask & NOTE_MASK_ARPEGGIO) == inside
                assert n.fingerprint_id[0] == -1


def test_a_phrase_and_an_anchor_stay_out_of_an_arpeggio() -> None:
    notes = [*_melody(), *_c_arpeggio(20.0)]
    assert (20.0, 21.251) in [(round(a, 3), round(b, 3))
                              for a, b in _chart_hand_shapes(_groups(notes))]
    # A hand window that the first notes of the arpeggio still fit would move
    # in the middle of it (fret 1 is outside 2..5): it moves at its start.
    for before in (2, 5):
        chart = _chart([TabNote(5, before, 19.5, 0.2), *_c_arpeggio(20.0)])
        song = render_arrangement(chart)
        assert not [a for a in song.iter("anchor") if 20.0 < float(a.get("time")) < 21.251]
        for lv in from_arrangement(chart).arrangements:
            assert not [a for a in lv.anchors if 20.0 < a.start_time < 21.251]
    # Opening on an open string, which places no anchor of its own: the hand
    # still moves where the arpeggio starts, not at its first fretted note.
    opening = [TabNote(3, 0, 20.0, 0.5, RING), TabNote(1, 3, 20.25, 0.5, RING),
               TabNote(2, 2, 20.5, 0.5, RING), TabNote(4, 1, 20.75, 0.5, RING)]
    chart = _chart([TabNote(5, 9, 19.5, 0.2), *opening])
    for lv in from_arrangement(chart).arrangements:
        assert not [a for a in lv.anchors if 20.0 < a.start_time < 21.251]


def _picked(shape: tuple[tuple[int, int], ...], t0: float = 10.0) -> list[TabNote]:
    return [TabNote(s, f, t0 + 0.25 * k, 0.0) for k, (s, f) in enumerate(shape)]


def test_a_chord_played_apart_without_let_ring_is_found_when_asked() -> None:
    groups = _groups(_picked(C_SHAPE))
    assert arpeggio_spans(groups) == chart_arpeggios(groups, broken=False) == []
    assert chart_arpeggios(groups, broken=True) == broken_chords(groups)
    [(first, last, shape, _end)] = broken_chords(groups)
    assert (first, last, shape) == (0, 3, (-1, 3, 2, 0, 1, -1))


def test_a_melody_that_stays_on_a_string_is_not_a_chord_played_apart() -> None:
    # The same note twice in a row on one string: one fret per string, one hand
    # position, three strings, yet a melody.
    melody = _groups(_picked(((1, 3), (1, 3), (2, 2), (2, 2), (3, 0), (3, 0))))
    assert broken_chords(melody) == []


def test_a_dead_note_ends_a_chord_played_apart() -> None:
    notes = _picked(C_SHAPE)
    notes[1] = TabNote(2, 2, notes[1].time, 0.0, frozenset({Technique.FRET_MUTE}))
    assert broken_chords(_groups(notes)) == []


def test_the_bass_note_of_the_next_chord_is_not_taken_by_the_one_before() -> None:
    # C, up and down, then a G starting on its low string: C is not C/G.
    c = ((1, 3), (2, 2), (3, 0), (4, 1), (3, 0), (2, 2))
    g = ((0, 3), (2, 0), (3, 0), (4, 3))
    groups = _groups(_picked((*c, *g)))
    spans = broken_chords(groups)
    assert [(a, b, shape) for a, b, shape, _ in spans] == [
        (0, 5, (-1, 3, 2, 0, 1, -1)), (6, 9, (3, -1, 0, 0, 3, -1))]


def test_a_chord_played_apart_can_strike_two_strings_together() -> None:
    # An F: the B string alone, then the D and G strings together.
    f = [TabNote(4, 1, 10.0, 0.25), TabNote(2, 3, 10.25, 1.0), TabNote(3, 2, 10.25, 1.0)]
    assert [shape for *_, shape, _ in broken_chords(_groups(f))] == [(-1, -1, 3, 2, 1, -1)]


def test_a_riff_of_pairs_or_a_whole_chord_is_not_a_chord_played_apart() -> None:
    pairs = [TabNote(s, 5, 10.0 + 0.25 * k, 0.0) for k in range(4)
             for s in ((0, 1) if k % 2 else (2, 3))]
    assert broken_chords(_groups(pairs)) == []
    chord = [TabNote(s, 2, 10.0, 0.0) for s in (1, 2, 3)]
    assert broken_chords(_groups([*chord, TabNote(4, 3, 10.25, 0.0)])) == []


def test_a_let_ring_arpeggio_and_one_without_it_do_not_run_into_each_other() -> None:
    # An A minor picked with no let ring right before a C that rings.
    before = [TabNote(s, f, 9.25 + 0.25 * k, 0.5)
              for k, (s, f) in enumerate(((1, 0), (2, 2), (3, 2)))]
    groups = _groups([*before, *_c_arpeggio(10.0)])
    spans = chart_arpeggios(groups, broken=True)
    assert [(a, b) for a, b, *_ in spans] == [(0, 2), (3, 6)]
    assert spans[0][3] == 10.0


def _f_chart(**kw: object) -> Arrangement:
    """The B string alone, then D and G together (the user's screenshot), and
    an ordinary chord after it."""
    f = [TabNote(4, 1, 20.0, 0.25), TabNote(2, 3, 20.25, 0.5), TabNote(3, 2, 20.25, 0.5)]
    chord = [TabNote(s, 5, 22.0, 0.3) for s in (1, 2)]
    return replace(_chart([*_melody(), *f, *chord]), **kw)  # type: ignore[arg-type]


def test_strings_struck_together_inside_an_arpeggio_reach_the_game_as_its_own_charts_do() -> None:
    model = from_arrangement(_f_chart(broken_chords=True))
    [arp] = [i for i, t in enumerate(model.chord_templates) if t.mask & CHORD_MASK_ARPEGGIO]
    assert model.chord_templates[arp].frets == (255, 255, 3, 2, 1, 255)
    for m in (model, read_sng(write_sng(model))):
        assert check_sng(m) == []
        top = next(lv for lv in reversed(m.arrangements)
                   if any(abs(n.time - 20.25) < 1e-4 for n in lv.notes))
        [fp] = top.fingerprints2
        assert (fp.chord_id, round(fp.start_time, 3), round(fp.end_time, 3)) == (arp, 20.0, 20.751)
        pair = next(n for n in top.notes if abs(n.time - 20.25) < 1e-4)
        # A chord of its own template, the arpeggio's mask and shape, and no
        # hand shape of its own.
        assert pair.chord_id >= 0 and pair.chord_id != arp
        assert pair.fingerprint_id == (-1, 0) and pair.mask & NOTE_MASK_ARPEGGIO
        assert all(round(f.start_time, 2) != 20.25 for f in top.fingerprints1)
    chord = next(n for lv in model.arrangements for n in lv.notes if n.time == 22.0)
    assert chord.fingerprint_id[0] >= 0 and chord.fingerprint_id[1] == -1


def test_a_pair_the_arpeggio_has_just_played_is_an_empty_frame() -> None:
    """The panel rule reads the arpeggio's shape when the pair has none of its
    own: drawn whole unless the note before it, in that arpeggio, is part of it."""
    frets = [(255, 255, 3, 2, 255, 255)]

    def pair_after(string: int, fret: int, shape: int) -> bool:
        before = SngNote(1.0, string, fret, 0.0, 0.0, 0, fingerprint_id=(-1, shape))
        pair = SngNote(1.5, -1, -1, 0.0, 0.0, NOTE_MASK_CHORD, chord_id=0,
                       fingerprint_id=(-1, 0))
        return bool(chord_panel_masks([before, pair], frets)[1] & NOTE_MASK_STRUM)

    assert pair_after(4, 1, 0)  # another string of the arpeggio
    assert not pair_after(2, 3, 0)  # one of the pair's own notes
    assert pair_after(2, 3, 1)  # the same note, in the arpeggio before


def test_the_xml_gives_the_same_shapes_and_switched_off_it_is_as_before() -> None:
    def shapes(arr: Arrangement) -> list[tuple[str, str]]:
        song = render_arrangement(arr)
        names = [t.get("displayName") or "" for t in song.iter("chordTemplate")]
        return [(h.get("startTime", ""), names[int(h.get("chordId", "0"))][-4:])
                for h in song.iter("handShape")]

    on, off = shapes(_f_chart(broken_chords=True)), shapes(_f_chart())
    assert [t for t, _ in on] == ["20.000", "22.000"] and on[0][1] == "-arp"
    assert [t for t, _ in off] == ["20.250", "22.000"]
    assert all(not name.endswith("-arp") for _, name in off)
    model = from_arrangement(_f_chart())
    assert not any(lv.fingerprints2 for lv in model.arrangements)
    assert not any(t.mask & CHORD_MASK_ARPEGGIO for t in model.chord_templates)


def test_a_verse_on_one_chord_still_has_phrases() -> None:
    """No phrase starts inside a shape, so one chord played apart for half a
    minute would be a single phrase: the shape starts again every few seconds."""
    pattern = (*C_SHAPE, (3, 0), (2, 2))
    notes = [TabNote(*pattern[k % 6], 1.0 + 0.25 * k, 0.2) for k in range(132)]
    arr = replace(_chart(notes), broken_chords=True)
    spans = chart_arpeggios(_groups(notes), broken=True)
    assert len(spans) >= 4 and all(b[0] == a[1] + 1 for a, b in zip(spans, spans[1:], strict=False))
    assert {shape for *_, shape, _ in spans} == {(-1, 3, 2, 0, 1, -1)}
    model = from_arrangement(arr)
    assert check_sng(model) == []
    # The phrase the 8-bar rule puts at 17 s waits for that shape to end.
    held = [(notes[a].time, end) for a, _, _, end in spans]
    inner = [p.start_time for p in model.phrase_iterations if 2.0 < p.start_time < 33.0]
    assert inner and not any(a + 1e-6 < t < e - 1e-6 for t in inner for a, e in held)
    assert len([p for p in model.phrase_iterations if p.start_time < 34.0]) >= len([
        p for p in from_arrangement(replace(arr, broken_chords=False)).phrase_iterations
        if p.start_time < 34.0]) - 1


def test_the_checker_refuses_a_chord_of_another_shape_inside_an_arpeggio() -> None:
    model = from_arrangement(_f_chart(broken_chords=True))
    [arp] = [i for i, t in enumerate(model.chord_templates) if t.mask & CHORD_MASK_ARPEGGIO]
    model.chord_templates[arp] = replace(model.chord_templates[arp], frets=(255, 255, 4, 2, 1, 255))
    assert "arpeggio_wrong_notes" in {p.code for p in check_sng(model)}

"""Compile a Rocksmith 2014 arrangement XML into an SNG model AS AUTHORED.

``sng_build.from_arrangement`` makes an SNG from RockForge's own chart and
decides the difficulty levels, phrases, anchors and hand shapes itself. An XML
made elsewhere — an official song unpacked, a DLC Builder or EOF chart —
already holds all of that, level by level, and rebuilding it would throw the
author's work away. This is the conversion DLC Builder runs on such a file:
a port of Rocksmith2014.NET's ``ConvertInstrumental.xmlToSng`` with
``XmlToSng``, ``XmlToSngLevel``, ``XmlToSngNote``, ``AccuData``, ``Utils``,
``Midi`` and ``NoteFlagFunctions.onAnchorChange`` (MIT, © 2020 Tapio
Malmberg — see THIRD_PARTY_NOTICES.md), read at its commit 4cf3325.

Two values cannot be reproduced and are written as RockForge always writes
them: the note ``Hash`` (F#'s structural hash of the note record; 0 has been
played in game since 2026-08) and the conversion date (the XML's own when it
has one, else RockForge's fixed one — never the build time).
"""

from __future__ import annotations

import struct
from collections.abc import Sequence
from dataclasses import dataclass, replace

from rockforge.infrastructure.packaging.psarc.sng_model import (
    LAST_CONVERSION,
    SngAnchor,
    SngAnchorExtension,
    SngArrangementLevel,
    SngBeat,
    SngBendData32,
    SngChordNotes,
    SngChordTemplate,
    SngDna,
    SngEvent,
    SngFingerprint,
    SngMetadata,
    SngModel,
    SngNewLinkedDifficulty,
    SngNote,
    SngPhrase,
    SngPhraseExtraInfo,
    SngPhraseIteration,
    SngSection,
    SngTone,
    SngVocal,
    anchor_last_note_time,
    hand_shape_last_note_time,
    note_numbers,
)
from rockforge.infrastructure.rsxml.song2014 import (
    CHORD_ACCENT,
    CHORD_FRET_HAND_MUTE,
    CHORD_HIGH_DENSITY,
    CHORD_IGNORE,
    CHORD_LINK_NEXT,
    CHORD_PALM_MUTE,
    NOTE_ACCENT,
    NOTE_FRET_HAND_MUTE,
    NOTE_HAMMER_ON,
    NOTE_HARMONIC,
    NOTE_IGNORE,
    NOTE_LINK_NEXT,
    NOTE_PALM_MUTE,
    NOTE_PICK_DIRECTION,
    NOTE_PINCH_HARMONIC,
    NOTE_PLUCK,
    NOTE_PULL_OFF,
    NOTE_RIGHT_HAND,
    NOTE_SLAP,
    NOTE_TREMOLO,
    InstrumentalXml,
    Song2014Error,
    XmlAnchor,
    XmlChord,
    XmlChordTemplate,
    XmlNote,
    XmlVocal,
)

# Rocksmith2014.SNG.NoteMask
M_CHORD = 0x00000002
M_OPEN = 0x00000004
M_FRET_HAND_MUTE = 0x00000008
M_TREMOLO = 0x00000010
M_HARMONIC = 0x00000020
M_PALM_MUTE = 0x00000040
M_SLAP = 0x00000080
M_PLUCK = 0x00000100
M_HAMMER_ON = 0x00000200
M_PULL_OFF = 0x00000400
M_SLIDE = 0x00000800
M_BEND = 0x00001000
M_SUSTAIN = 0x00002000
M_TAP = 0x00004000
M_PINCH_HARMONIC = 0x00008000
M_VIBRATO = 0x00010000
M_MUTE = 0x00020000
M_IGNORE = 0x00040000
M_LEFT_HAND = 0x00080000
M_RIGHT_HAND = 0x00100000
M_HIGH_DENSITY = 0x00200000
M_UNPITCHED_SLIDE = 0x00400000
M_SINGLE = 0x00800000
M_CHORD_NOTES = 0x01000000
M_DOUBLE_STOP = 0x02000000
M_ACCENT = 0x04000000
M_PARENT = 0x08000000
M_CHILD = 0x10000000
M_ARPEGGIO = 0x20000000
M_CHORD_PANEL = 0x80000000

BEAT_FIRST_OF_MEASURE = 0b01
BEAT_EVEN_MEASURE = 0b10
CHORD_MASK_ARPEGGIO = 1
CHORD_MASK_NOP = 2

# Uninitialised values found in the anchors of official files that hold no note.
UNINIT_FIRST_NOTE = 3.4028234663852886e38
UNINIT_LAST_NOTE = 1.1754943508222875e-38
FLOAT_MAX = 3.4028234663852886e38

STANDARD_MIDI = (40, 45, 50, 55, 59, 64)
DNA_CODES = {"dna_none": 0, "dna_solo": 1, "dna_riff": 2, "dna_chord": 3}

# The XML note bits that matter for a chord note (XmlChordNoteMask).
_XML_CHORD_NOTE_BITS = (
    NOTE_LINK_NEXT | NOTE_ACCENT | NOTE_TREMOLO | NOTE_FRET_HAND_MUTE | NOTE_HAMMER_ON
    | NOTE_HARMONIC | NOTE_PALM_MUTE | NOTE_PINCH_HARMONIC | NOTE_PLUCK | NOTE_PULL_OFF
    | NOTE_SLAP
)
_MAX_BENDS = 32  # more than 32 bend values crash the game


def f32(x: float) -> float:
    """The single-precision value the game stores (and compares in)."""
    return float(struct.unpack("<f", struct.pack("<f", x))[0])


def ms_to_sec(ms: int) -> float:
    return f32(ms / 1000.0)


def find_pi_id(inclusive: bool, time: int, times: Sequence[int]) -> int:
    i = len(times) - 1
    while i > 0 and not ((inclusive and times[i] == time) or times[i] < time):
        i -= 1
    return i


def find_section_id(time: int, times: Sequence[int]) -> int:
    i = len(times) - 1
    while i > 0 and times[i] > time:
        i -= 1
    return i


def find_anchor(time: int, anchors: Sequence[XmlAnchor]) -> XmlAnchor:
    for a in reversed(anchors):
        if a.time <= time:
            return a
    raise Song2014Error(f"no anchor for the note at {time / 1000:.3f} s")


def find_fingerprint_id(time: float, prints: Sequence[SngFingerprint]) -> int:
    for i, fp in enumerate(prints):
        if fp.start_time > time:
            return -1
        if fp.start_time <= time < fp.end_time:
            return i
    return -1


def _find_index(start: int, time: int, note_times: Sequence[int]) -> int:
    for i in range(start, len(note_times)):
        if note_times[i] >= time:
            return i
    return -1


def find_first_and_last(note_times: Sequence[int], start: int, end: int) -> tuple[int, int] | None:
    if note_times:
        mid = len(note_times) // 2
        begin = mid if note_times[mid] < start else 0
    else:
        begin = 0
    first = _find_index(begin, start, note_times)
    if first == -1 or note_times[first] >= end:
        return None
    i = _find_index(first, end, note_times)
    return first, (len(note_times) - 1 if i == -1 else i - 1)


def midi_note(string: int, fret: int, tuning: Sequence[int], capo: int, bass: bool) -> int:
    if capo > 0 and fret == 0:
        fret = capo
    return STANDARD_MIDI[string] + tuning[string] + fret + (-12 if bass else 0)


def _chord_note_mask(n: XmlNote) -> int:
    m = (
        (M_OPEN if n.fret == 0 else 0)
        | (M_SUSTAIN if n.sustain > 0 else 0)
        | (M_SLIDE if n.is_slide else 0)
        | (M_UNPITCHED_SLIDE if n.is_unpitched_slide else 0)
        | (M_VIBRATO if n.vibrato != 0 else 0)
        | (M_BEND if n.is_bend else 0)
        | (M_TAP if n.tap != 0 else 0)
    )
    if n.mask & _XML_CHORD_NOTE_BITS:
        m |= (
            (M_PARENT if n.has(NOTE_LINK_NEXT) else 0)
            | (M_ACCENT if n.has(NOTE_ACCENT) else 0)
            | (M_TREMOLO if n.has(NOTE_TREMOLO) else 0)
            | (M_MUTE if n.has(NOTE_FRET_HAND_MUTE) else 0)
            | (M_HAMMER_ON if n.has(NOTE_HAMMER_ON) else 0)
            | (M_HARMONIC if n.has(NOTE_HARMONIC) else 0)
            | (M_PALM_MUTE if n.has(NOTE_PALM_MUTE) else 0)
            | (M_PINCH_HARMONIC if n.has(NOTE_PINCH_HARMONIC) else 0)
            | (M_PLUCK if n.has(NOTE_PLUCK) else 0)
            | (M_PULL_OFF if n.has(NOTE_PULL_OFF) else 0)
            | (M_SLAP if n.has(NOTE_SLAP) else 0)
        )
    return m


def _note_mask(parent: int, arpeggio: bool, n: XmlNote) -> int:
    m = (
        M_SINGLE
        | (M_OPEN if n.fret == 0 else 0)
        | (M_SUSTAIN if n.sustain > 0 else 0)
        | (M_SLIDE if n.is_slide else 0)
        | (M_UNPITCHED_SLIDE if n.is_unpitched_slide else 0)
        | (M_TAP if n.tap != 0 else 0)
        | (M_VIBRATO if n.vibrato != 0 else 0)
        | (M_BEND if n.is_bend else 0)
        | (M_LEFT_HAND if n.left_hand != -1 else 0)
        | (M_CHILD if parent != -1 else 0)
        | (M_ARPEGGIO if arpeggio else 0)
    )
    if n.mask:
        m |= (
            (M_PARENT if n.has(NOTE_LINK_NEXT) else 0)
            | (M_ACCENT if n.has(NOTE_ACCENT) else 0)
            | (M_TREMOLO if n.has(NOTE_TREMOLO) else 0)
            | (M_MUTE if n.has(NOTE_FRET_HAND_MUTE) else 0)
            | (M_HAMMER_ON if n.has(NOTE_HAMMER_ON) else 0)
            | (M_HARMONIC if n.has(NOTE_HARMONIC) else 0)
            | (M_IGNORE if n.has(NOTE_IGNORE) else 0)
            | (M_PALM_MUTE if n.has(NOTE_PALM_MUTE) else 0)
            | (M_PINCH_HARMONIC if n.has(NOTE_PINCH_HARMONIC) else 0)
            | (M_PLUCK if n.has(NOTE_PLUCK) else 0)
            | (M_PULL_OFF if n.has(NOTE_PULL_OFF) else 0)
            | (M_RIGHT_HAND if n.has(NOTE_RIGHT_HAND) else 0)
            | (M_SLAP if n.has(NOTE_SLAP) else 0)
        )
    return m


def _is_double_stop(t: XmlChordTemplate) -> bool:
    return sum(1 for f in t.frets if f != -1) == 2


def _chord_mask(t: XmlChordTemplate, sustain: float, chord_notes_id: int,
                arpeggio: bool, c: XmlChord) -> int:
    m = (
        M_CHORD
        | (M_DOUBLE_STOP if _is_double_stop(t) else 0)
        | (M_ARPEGGIO if t.is_arpeggio else 0)
        | (M_SUSTAIN if sustain > 0 else 0)
        | (M_CHORD_NOTES if chord_notes_id != -1 else 0)
        | (M_ARPEGGIO if arpeggio else 0)
    )
    if c.mask:
        m |= (
            (M_ACCENT if c.has(CHORD_ACCENT) else 0)
            | (M_FRET_HAND_MUTE if c.has(CHORD_FRET_HAND_MUTE) else 0)
            | (M_HIGH_DENSITY if c.has(CHORD_HIGH_DENSITY) else 0)
            | (M_IGNORE if c.has(CHORD_IGNORE) else 0)
            | (M_PARENT if c.has(CHORD_LINK_NEXT) else 0)
            | (M_PALM_MUTE if c.has(CHORD_PALM_MUTE) else 0)
        )
    return m


def _bends(n: XmlNote) -> list[SngBendData32]:
    return [SngBendData32(time=ms_to_sec(b.time), step=b.step)
            for b in n.bend_values[:_MAX_BENDS]]


def _entity_time(e: XmlNote | XmlChord) -> int:
    return e.time


def _entity_sustain(e: XmlNote | XmlChord) -> int:
    if isinstance(e, XmlNote):
        return e.sustain
    return e.chord_notes[0].sustain if e.chord_notes else 0


@dataclass
class _Accu:
    """What the conversion gathers across levels (AccuData)."""

    string_masks: list[list[int]]
    chord_notes: list[SngChordNotes]
    chord_notes_ids: dict[tuple[object, ...], int]
    anchor_extensions: list[list[SngAnchorExtension]]
    notes_excl_ignored: list[list[int]]
    notes_all: list[list[int]]
    easy: int = 0
    medium: int = 0
    hard: int = 0
    ignored: int = 0


def _chord_notes_key(cn: SngChordNotes) -> tuple[object, ...]:
    return (
        tuple(cn.note_mask),
        tuple(tuple((b.time, b.step) for b in s) for s in cn.bend_data),
        tuple(cn.slide_to), tuple(cn.slide_unpitch_to), tuple(cn.vibrato),
    )


def _handshape(note_times: Sequence[int], entities: Sequence[XmlNote | XmlChord],
               chord_id: int, start: int, end: int) -> SngFingerprint:
    found = find_first_and_last(note_times, start, end)
    if found is None:
        first_t, last_t = -1.0, -1.0
    else:
        first, last = found
        t = note_times[last] + _entity_sustain(entities[last])
        last_t = -1.0 if t >= end else ms_to_sec(t)
        first_t = ms_to_sec(note_times[first])
    return SngFingerprint(chord_id=chord_id, start_time=ms_to_sec(start), end_time=ms_to_sec(end),
                          first_note_time=first_t, last_note_time=last_t)


def _with_last_note(fp: SngFingerprint, notes: Sequence[SngNote],
                    times: Sequence[float]) -> SngFingerprint:
    if fp.first_note_time == -1.0:
        return fp
    return replace(fp, last_note_time=hand_shape_last_note_time(
        notes, times, fp.start_time, fp.end_time))


def _convert_level(arr: InstrumentalXml, accu: _Accu, pi_times: Sequence[int],
                   difficulty: int) -> SngArrangementLevel:
    level = arr.levels[difficulty]
    entities: list[XmlNote | XmlChord] = sorted([*level.notes, *level.chords], key=_entity_time)
    note_times = [e.time for e in entities]
    iter_times = [pi.time for pi in arr.phrase_iterations]
    section_times = [s.time for s in arr.sections]

    prints = [
        _handshape(note_times, entities, h.chord_id, h.start_time, h.end_time)
        for h in level.hand_shapes
    ]
    arpeggios = [fp for fp in prints if arr.chord_templates[fp.chord_id].is_arpeggio]
    hand_shapes = [fp for fp in prints if not arr.chord_templates[fp.chord_id].is_arpeggio]

    pending: list[tuple[XmlNote | None, int]] = [(None, -1)] * 6
    notes: list[SngNote] = []
    masks = accu.string_masks
    for index, ent in enumerate(entities):
        time_code = ent.time
        seconds = ms_to_sec(time_code)
        pi_id = find_pi_id(True, time_code, iter_times)
        iteration = arr.phrase_iterations[pi_id]
        anchor = find_anchor(time_code, level.anchors)
        section_id = find_section_id(time_code, section_times)
        prev_idx = -1 if index == 0 or note_times[index - 1] < iteration.time else index - 1
        last = index == len(note_times) - 1
        next_idx = -1 if last or note_times[index + 1] >= pi_times[pi_id + 1] else index + 1
        fp_ids = (find_fingerprint_id(seconds, hand_shapes),
                  find_fingerprint_id(seconds, arpeggios))
        arpeggio = fp_ids[1] != -1

        if isinstance(ent, XmlNote):
            s = ent.string
            parent_note, parent_id = pending[s]
            pending[s] = (None, -1)
            parent = (parent_id if parent_id != -1 and parent_note is not None
                      and ent.time - (parent_note.time + parent_note.sustain) <= 2 else -1)
            if ent.has(NOTE_LINK_NEXT):
                pending[s] = (ent, index)
            if ent.is_slide:
                accu.anchor_extensions[difficulty].append(SngAnchorExtension(
                    beat_time=ms_to_sec(time_code + ent.sustain), fret=ent.slide_to))
            if section_id >= 0 and masks:
                masks[section_id][difficulty] |= 1 << s
            note = SngNote(
                time=seconds, string=s, fret=ent.fret, sustain=ms_to_sec(ent.sustain),
                bend=ent.max_bend, mask=_note_mask(parent, arpeggio, ent),
                anchor_fret=anchor.fret, anchor_width=anchor.width,
                chord_id=-1, chord_notes_id=-1,
                phrase_id=iteration.phrase_id, phrase_iteration_id=pi_id,
                fingerprint_id=fp_ids, next_iter_note=next_idx, prev_iter_note=prev_idx,
                parent_prev_note=parent, slide_to=ent.slide_to,
                slide_unpitch_to=ent.slide_unpitch_to, left_hand=ent.left_hand,
                tap=ent.tap if ent.tap > 0 else -1,
                pick_direction=1 if ent.has(NOTE_PICK_DIRECTION) else 0,
                slap=1 if ent.has(NOTE_SLAP) else -1,
                pluck=1 if ent.has(NOTE_PLUCK) else -1,
                vibrato=ent.vibrato, bend_data=_bends(ent),
            )
        else:
            template = arr.chord_templates[ent.chord_id]
            if ent.chord_notes:
                for cn in ent.chord_notes:
                    if section_id >= 0 and masks:
                        masks[section_id][difficulty] |= 1 << cn.string
                sustain = ms_to_sec(ent.chord_notes[0].sustain)
                chord_notes_id = _chord_notes(accu, pending, index, ent)
            else:
                # DLC Builder marks only the strings of chord notes, and an XML
                # written by an older tool has none on most chords; the game's
                # own files mark the template's strings, so those are used here.
                for string_, fret in enumerate(template.frets):
                    if fret != -1 and section_id >= 0 and masks:
                        masks[section_id][difficulty] |= 1 << string_
                sustain, chord_notes_id = 0.0, -1
            note = SngNote(
                time=seconds, string=-1, fret=-1, sustain=sustain, bend=0.0,
                mask=_chord_mask(template, sustain, chord_notes_id, arpeggio, ent),
                anchor_fret=anchor.fret, anchor_width=anchor.width,
                chord_id=ent.chord_id, chord_notes_id=chord_notes_id,
                phrase_id=iteration.phrase_id, phrase_iteration_id=pi_id,
                fingerprint_id=fp_ids, next_iter_note=next_idx, prev_iter_note=prev_idx,
                parent_prev_note=-1, slide_to=-1, slide_unpitch_to=-1, left_hand=-1,
                tap=-1, pick_direction=-1, slap=-1, pluck=-1, vibrato=0,
            )

        ignored = bool(note.mask & M_IGNORE)
        accu.notes_all[difficulty][pi_id] += 1
        if not ignored:
            accu.notes_excl_ignored[difficulty][pi_id] += 1
        if iteration.easy == difficulty:
            accu.easy += 1
        if iteration.medium == difficulty:
            accu.medium += 1
        if iteration.hard == difficulty:
            accu.hard += 1
            if ignored:
                accu.ignored += 1
        notes.append(note)

    anchors = [
        _anchor(arr, level.anchors, notes, note_times, i)
        for i in range(len(level.anchors))
    ]
    # LastNoteTime as the game's charts write it, now the notes carry their
    # Child bits (the fingerprint ids above only needed start/end).
    seconds_times = [n.time for n in notes]
    hand_shapes = [_with_last_note(fp, notes, seconds_times) for fp in hand_shapes]
    arpeggios = [_with_last_note(fp, notes, seconds_times) for fp in arpeggios]
    _mark_chord_panels(notes, arr.chord_templates)
    numbers = note_numbers(notes, [t.frets for t in arr.chord_templates])
    for note, flag in zip(notes, numbers, strict=True):
        note.note_flags = flag
    per_pi = accu.notes_all[difficulty]
    averages = []
    for phrase_id in range(len(arr.phrases)):
        counts = [float(per_pi[i]) for i, pi in enumerate(arr.phrase_iterations)
                  if pi.phrase_id == phrase_id]
        averages.append(f32(sum(counts) / len(counts)) if counts else 0.0)

    return SngArrangementLevel(
        difficulty=difficulty, anchors=anchors,
        anchor_extensions=list(accu.anchor_extensions[difficulty]),
        fingerprints1=hand_shapes, fingerprints2=arpeggios, notes=notes,
        phrase_count=len(averages), avg_notes_per_iteration=averages,
        notes_in_iteration1=list(accu.notes_excl_ignored[difficulty]),
        notes_in_iteration2=list(per_pi),
    )


def _mark_chord_panels(notes: list[SngNote], templates: Sequence[XmlChordTemplate]) -> None:
    """ChordPanel (the chord drawn whole, its notes inside the frame) on every
    chord except one that repeats what the hand already holds: the note before
    it, in the same hand shape, is that same chord or one of its notes. The
    game's own files follow this on 381 094 of 382 235 chords (616 charts of
    two official packs); Rocksmith2014.NET sets it only on chords with chord
    notes, which left every other chord of an imported XML an empty frame."""
    prev: SngNote | None = None
    for note in notes:
        if note.mask & M_CHORD:
            shape = note.fingerprint_id[0]
            repeat = False
            if prev is not None and shape != -1 and prev.fingerprint_id[0] == shape:
                if prev.mask & M_CHORD:
                    repeat = prev.chord_id == note.chord_id
                elif 0 <= prev.string < 6 and 0 <= note.chord_id < len(templates):
                    repeat = templates[note.chord_id].frets[prev.string] == prev.fret
            if repeat:
                note.mask &= ~M_CHORD_PANEL
            else:
                note.mask |= M_CHORD_PANEL
        prev = note


def _chord_notes(accu: _Accu, pending: list[tuple[XmlNote | None, int]],
                 this_id: int, chord: XmlChord) -> int:
    masks = [0] * 6
    for n in chord.chord_notes:
        masks[n.string] = _chord_note_mask(n)
    if not any(masks):
        return -1
    slide_to, unpitch, vibrato = [-1] * 6, [-1] * 6, [0] * 6
    bends: list[list[SngBendData32]] = [[] for _ in range(6)]
    for n in chord.chord_notes:
        slide_to[n.string] = n.slide_to
        unpitch[n.string] = n.slide_unpitch_to
        vibrato[n.string] = n.vibrato
        if n.is_bend:
            bends[n.string] = _bends(n)
        if n.has(NOTE_LINK_NEXT):
            pending[n.string] = (n, this_id)
    cn = SngChordNotes(note_mask=masks, bend_data=bends, slide_to=slide_to,
                       slide_unpitch_to=unpitch, vibrato=vibrato)
    key = _chord_notes_key(cn)
    found = accu.chord_notes_ids.get(key)
    if found is not None:
        return found
    accu.chord_notes_ids[key] = len(accu.chord_notes)
    accu.chord_notes.append(cn)
    return len(accu.chord_notes) - 1


def _anchor(arr: InstrumentalXml, anchors: Sequence[XmlAnchor], notes: Sequence[SngNote],
            note_times: Sequence[int], index: int) -> SngAnchor:
    a = anchors[index]
    start = ms_to_sec(a.time)
    end_ms = (arr.phrase_iterations[-1].time if index == len(anchors) - 1
              else anchors[index + 1].time)
    found = find_first_and_last(note_times, a.time, end_ms)
    if found is None:
        first_t, last_t = UNINIT_FIRST_NOTE, UNINIT_LAST_NOTE
    else:
        fi, li = found
        first_t = notes[fi].time
        if fi > 0:
            prev = notes[fi - 1]
            # An anchor at the end of a slide: where the target note would be.
            if prev.mask & M_SLIDE and f32(f32(prev.time + prev.sustain) - start) < f32(0.001):
                first_t = start
        last_t = anchor_last_note_time(notes[li])
    return SngAnchor(
        start_time=start, end_time=ms_to_sec(end_ms), first_note_time=first_t,
        last_note_time=last_t, fret=a.fret, width=a.width,
        phrase_iteration_id=find_pi_id(True, a.time, [pi.time for pi in arr.phrase_iterations]),
    )


def _beats(arr: InstrumentalXml) -> list[SngBeat]:
    iter_times = [pi.time for pi in arr.phrase_iterations]
    out = []
    counter, measure = 0, -1
    for b in arr.ebeats:
        if b.measure >= 0:
            counter, measure = 0, b.measure
        else:
            counter += 1
        if counter == 0:
            mask = BEAT_FIRST_OF_MEASURE | (BEAT_EVEN_MEASURE if measure % 2 == 0 else 0)
        else:
            mask = 0
        out.append(SngBeat(time=ms_to_sec(b.time), measure=measure, beat=counter,
                           phrase_iteration=find_pi_id(False, b.time, iter_times), mask=mask))
    return out


def xml_to_sng(arr: InstrumentalXml) -> SngModel:
    """The SNG Rocksmith reads for this arrangement, as its XML says."""
    n_levels = len(arr.levels)
    n_pis = len(arr.phrase_iterations)
    accu = _Accu(
        string_masks=[[0] * 36 for _ in arr.sections],
        chord_notes=[], chord_notes_ids={},
        anchor_extensions=[[] for _ in range(n_levels)],
        notes_excl_ignored=[[0] * n_pis for _ in range(n_levels)],
        notes_all=[[0] * n_pis for _ in range(n_levels)],
    )
    pi_times = [pi.time for pi in arr.phrase_iterations] + [arr.song_length]
    bass = arr.is_bass

    phrases = [
        SngPhrase(name=p.name, solo=p.solo, disparity=p.disparity, ignore=p.ignore,
                  max_difficulty=p.max_difficulty,
                  phrase_iteration_links=sum(
                      1 for pi in arr.phrase_iterations if pi.phrase_id == i))
        for i, p in enumerate(arr.phrases)
    ]
    templates = [
        SngChordTemplate(
            mask=(CHORD_MASK_ARPEGGIO if t.is_arpeggio
                  else CHORD_MASK_NOP if t.display_name.endswith("-nop") else 0),
            frets=tuple(t.frets), fingers=tuple(t.fingers),
            notes=tuple(-1 if f == -1 else midi_note(s, f, arr.tuning, arr.capo, bass)
                        for s, f in enumerate(t.frets)),
            name=t.name,
        )
        for t in arr.chord_templates
    ]
    iterations = [
        SngPhraseIteration(phrase_id=pi.phrase_id, start_time=ms_to_sec(pi.time),
                           end_time=ms_to_sec(pi_times[i + 1]),
                           difficulty=(pi.easy, pi.medium, pi.hard))
        for i, pi in enumerate(arr.phrase_iterations)
    ]
    levels = [_convert_level(arr, accu, pi_times, d) for d in range(n_levels)]

    # The string masks of a section are added to the section before it.
    masks = accu.string_masks
    for s in range(len(masks) - 1):
        for d in range(n_levels):
            masks[s][d] |= masks[s + 1][d]

    first_note = FLOAT_MAX
    for lv in levels:
        if lv.notes and lv.notes[0].time < first_note:
            first_note = lv.notes[0].time

    iter_times = [pi.time for pi in arr.phrase_iterations]
    sections = []
    for i, sec in enumerate(arr.sections):
        end = arr.song_length if i == len(arr.sections) - 1 else arr.sections[i + 1].time
        start_pi = find_pi_id(True, sec.time, iter_times)
        end_pi = start_pi + 1
        while end_pi < n_pis and iter_times[end_pi] < end:
            end_pi += 1
        sections.append(SngSection(
            name=sec.name, number=sec.number, start_time=ms_to_sec(sec.time),
            end_time=ms_to_sec(end), start_phrase_iteration_id=start_pi,
            end_phrase_iteration_id=end_pi - 1,
            string_mask=bytes(m & 0xFF for m in masks[i]),
        ))

    hard = accu.hard
    metadata = SngMetadata(
        max_score=100_000.0,
        max_notes_and_chords=float(hard),
        max_notes_and_chords_real=float(hard - accu.ignored),
        points_per_note=100_000.0 / max(1.0, float(hard)),
        first_beat_length=ms_to_sec(arr.ebeats[1].time - arr.ebeats[0].time),
        start_time=ms_to_sec(arr.start_beat),
        capo_fret=255 if arr.capo <= 0 else arr.capo,
        last_conversion=arr.last_conversion or LAST_CONVERSION,
        part=arr.part, song_length=ms_to_sec(arr.song_length),
        string_count=6, tuning=tuple(arr.tuning),
        first_note_time=first_note, first_note_time2=first_note,
        max_difficulty=n_levels - 1,
    )
    return SngModel(
        beats=_beats(arr), phrases=phrases, chord_templates=templates,
        chord_notes=accu.chord_notes, phrase_iterations=iterations,
        events=[SngEvent(time=ms_to_sec(e.time), code=e.code) for e in arr.events],
        tones=[SngTone(time=ms_to_sec(t.time), tone_id=t.tone_id) for t in arr.tone_changes],
        sections=sections, arrangements=levels, metadata=metadata,
        phrase_extra_info=[
            SngPhraseExtraInfo(p.phrase_id, p.difficulty, p.empty, p.level_jump, p.redundant)
            for p in arr.phrase_properties
        ],
        new_linked_difficulties=[
            SngNewLinkedDifficulty(n.level_break, tuple(n.phrase_ids)) for n in arr.new_linked_diffs
        ],
        dnas=[SngDna(time=ms_to_sec(e.time), dna_id=DNA_CODES[e.code])
              for e in arr.events if e.code in DNA_CODES],
    )


def vocals_to_sng(vocals: Sequence[XmlVocal]) -> SngModel:
    """A vocals-only SNG from a vocals XML, syllable by syllable as written.

    The metadata is the empty one DLC Builder writes (``SNG.Empty``), which is
    also what the game's own vocals SNGs carry."""
    empty = SngMetadata(max_score=0.0, first_beat_length=0.0, capo_fret=255,
                        last_conversion="", part=0, string_count=0, tuning=())
    return SngModel(metadata=empty, vocals=[
        SngVocal(time=ms_to_sec(v.time), note=v.note, length=ms_to_sec(v.length), lyric=v.lyric)
        for v in vocals
    ])

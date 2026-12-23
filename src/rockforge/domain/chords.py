"""Best-effort chord naming from a set of sounding pitches.

A chord the Guitar Pro file names (its chord symbol, read into
``TabNote.chord_name``) keeps that name — :func:`chord_display`. The others are
*derived* from the notes actually played. This is a heuristic:
inversions, added tensions and ambiguous voicings are only partially recovered,
and a voicing that matches no template returns ``None`` rather than inventing a
name (the honesty principle — never label what we cannot identify).
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import replace

from rockforge.domain.music import TabNote, Technique, needs_its_sustain

NOTE_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")

# Interval sets (semitones from the root, pitch-class) → quality suffix, in
# priority order: the first template that matches a given root wins, so simpler
# / more common chords are preferred over exotic supersets.
_TEMPLATES: tuple[tuple[frozenset[int], str], ...] = (
    (frozenset({0, 7}), "5"),  # power chord
    (frozenset({0, 4, 7}), ""),  # major
    (frozenset({0, 3, 7}), "m"),  # minor
    (frozenset({0, 3, 6}), "dim"),
    (frozenset({0, 4, 8}), "aug"),
    (frozenset({0, 2, 7}), "sus2"),
    (frozenset({0, 5, 7}), "sus4"),
    (frozenset({0, 4, 7, 11}), "maj7"),
    (frozenset({0, 4, 7, 10}), "7"),
    (frozenset({0, 3, 7, 10}), "m7"),
    (frozenset({0, 3, 6, 10}), "m7b5"),
    (frozenset({0, 3, 6, 9}), "dim7"),
    (frozenset({0, 4, 7, 9}), "6"),
    (frozenset({0, 3, 7, 9}), "m6"),
    (frozenset({0, 4, 7, 2}), "add9"),
    (frozenset({0, 3, 7, 2}), "madd9"),
    (frozenset({0, 4, 7, 10, 2}), "9"),
    (frozenset({0, 3, 7, 10, 2}), "m9"),
    (frozenset({0, 4, 7, 10, 5}), "11"),
)


def name_chord(pitches: list[int]) -> str | None:
    """Name the chord formed by ``pitches`` (MIDI note numbers), or ``None``.

    Needs at least two distinct pitch classes. The lowest pitch is treated as
    the bass: when the best-matching root is not the bass, a slash (e.g.
    ``C/E``) records the inversion. Returns ``None`` for a single pitch class or
    any voicing that matches no known template.
    """
    if len(pitches) < 2:
        return None
    pcs = {p % 12 for p in pitches}
    if len(pcs) < 2:
        return None
    bass_pc = min(pitches) % 12

    # A voicing rooted on the bass wins over an inversion reading of the same
    # notes (D-G-A is Dsus4, not Gsus2/D); only then does template priority
    # (simpler/common chords first) break the tie.
    best: tuple[int, int, int, str] | None = None  # (is_not_bass, priority, root, suffix)
    for root in pcs:
        rel = frozenset((pc - root) % 12 for pc in pcs)
        for priority, (template, suffix) in enumerate(_TEMPLATES):
            if rel == template:
                candidate = (0 if root == bass_pc else 1, priority, root, suffix)
                if best is None or candidate < best:
                    best = candidate
                break

    if best is None:
        return None
    root, suffix = best[2], best[3]
    name = NOTE_NAMES[root] + suffix
    if root != bass_pc:
        name += "/" + NOTE_NAMES[bass_pc]
    return name


# The open chords guitarists learn first, (frets, fingers) low string first. A
# shape in the first frets that is part of one of them is fingered as in it —
# how the hand-made charts finger an E or A power chord (2-3, not 1-2) and a
# C fragment (3-2): the hand is already in that chord. Two fretted notes at
# least — a single one belongs to too many chords to say which.
_OPEN_CHORDS: tuple[tuple[tuple[int, ...], tuple[int, ...]], ...] = (
    ((0, 2, 2, 1, 0, 0), (-1, 2, 3, 1, -1, -1)),   # E
    ((-1, 0, 2, 2, 1, 0), (-1, -1, 2, 3, 1, -1)),  # Am
    ((-1, 0, 2, 2, 2, 0), (-1, -1, 1, 2, 3, -1)),  # A
    ((-1, 3, 2, 0, 1, 0), (-1, 3, 2, -1, 1, -1)),  # C
    ((3, 2, 0, 0, 0, 3), (2, 1, -1, -1, -1, 3)),   # G
)


def _open_chord_fingering(frets: Sequence[int]) -> tuple[int, ...] | None:
    fretted = [(s, f) for s, f in enumerate(frets) if f > 0]
    if len(fretted) < 2 or len(frets) != 6 or max(f for _, f in fretted) > 3:
        return None
    for shape, fingers in _OPEN_CHORDS:
        if all(shape[s] == f for s, f in fretted):
            return tuple(fingers[s] if frets[s] > 0 else -1 for s in range(6))
    return None


def chord_fingering(frets: Sequence[int]) -> tuple[int, ...]:
    """The fretting fingers (1 index .. 4 pinky, -1 none) for a chord shape.

    ``frets`` is one fret per string, lowest string first (-1 not played, 0
    open). Rocksmith shows these numbers on the chord, and its own songs and
    hand-made CDLC carry them; RockForge wrote -1 everywhere. The rule is the
    one those charts follow (79 of the 100 fully fingered shapes in two
    community CDLC the user sent come out identical; the rest are single notes
    of an open chord and wide stretches, where hand-made charts disagree among
    themselves): a part of an open chord (``_OPEN_CHORDS``) as in that chord,
    a root-less power chord 2-3, otherwise finger 1 on the lowest fret, a barre only
    where one is needed — more than four fretted notes, or the top strings all
    on that fret — and the remaining notes by fret, then string, each finger
    at least one above the last and at least as far up as its fret. A shape
    that would need a fifth finger is left unfingered (all -1) rather than
    guessed.
    """
    open_chord = _open_chord_fingering(frets)
    if open_chord is not None:
        return open_chord
    fretted = [(s, f) for s, f in enumerate(frets) if f > 0]
    out = [-1] * len(frets)
    if not fretted:
        return tuple(out)
    if (
        len(fretted) == 2
        and fretted[0][1] == fretted[1][1]
        and fretted[1][0] == fretted[0][0] + 1
        and fretted[0][0] >= 1
    ):
        # A power chord without its root (fifth + octave on the next string
        # up): fingered 2-3, finger 1 kept for the root below — as the charts do.
        out[fretted[0][0]], out[fretted[1][0]] = 2, 3
        return tuple(out)
    low = min(f for _, f in fretted)
    at_low = [s for s, f in fretted if f == low]
    run = sorted(at_low)
    contiguous = run == list(range(run[0], run[-1] + 1))
    highest = max(s for s, _ in fretted)
    barre = 2 <= len(at_low) < len(fretted) and (
        len(fretted) > 4 or (contiguous and run[-1] == highest)
    )
    if barre:
        for s in at_low:
            out[s] = 1
        rest = sorted((f, s) for s, f in fretted if f != low)
    else:
        out[at_low[0]] = 1
        rest = sorted((f, s) for s, f in fretted if s != at_low[0])
    prev = 1
    for f, s in rest:
        finger = max(prev + 1, 1 + f - low)
        if finger > 4:
            return tuple([-1] * len(frets))
        out[s] = finger
        prev = finger
    return tuple(out)


def group_fingering(
    frets: Sequence[int], left_hands: Sequence[int]
) -> tuple[int, ...]:
    """The chord's fingers: the Guitar Pro file's own (``left_hands``, one per
    string, -1 where unknown) when it fingers every fretted note, else
    :func:`chord_fingering`."""
    fretted = [s for s, f in enumerate(frets) if f > 0]
    if fretted and all(0 <= left_hands[s] <= 4 for s in fretted):
        return tuple(left_hands[s] if s in fretted else -1 for s in range(len(frets)))
    return chord_fingering(frets)


def chord_display(
    frets: Sequence[int], notes: Sequence[object], open_midi: Sequence[int], capo: int = 0
) -> tuple[tuple[int, ...], str]:
    """``(fingers, name)`` of a chord template — what the game shows on the
    chord. ``notes`` are the chord's notes (anything with ``string`` and
    ``left_hand``), read for the Guitar Pro file's own fingering; the name is
    the chord symbol the tab prints (a note's ``chord_name``), else
    :func:`name_chord` of the sounding pitches, "" when it has none. A string
    played dead (fret-hand mute, the X of tab) sounds no pitch, so it is left
    out of the name — its fret only says where the hand mutes it (GitHub issue
    #30: a power chord with an X between its strings was named after the X)."""
    left = [-1] * len(frets)
    dead: set[int] = set()
    for n in notes:
        string, hand = getattr(n, "string", -1), getattr(n, "left_hand", -1)
        if 0 <= string < len(left):
            left[string] = hand
            if Technique.FRET_MUTE in getattr(n, "techniques", ()):
                dead.add(string)
    # An open string under a capo sounds at the capo (it is held there, unfingered).
    pitches = [open_midi[s] + (f or capo) for s, f in enumerate(frets)
               if f >= 0 and s not in dead]
    printed = next((name for n in notes if (name := getattr(n, "chord_name", ""))), "")
    return group_fingering(frets, left), printed or name_chord(pitches) or ""


# Two identical chords further apart than this (from the end of one to the
# start of the next) get a hand shape each: the hand has had time to leave.
HAND_SHAPE_BREAK_S = 1.0
# A hand shape ends this long after its last chord's sustain (DLC Builder's
# millisecond resolution; the community references end 1 ms after it).
HAND_SHAPE_TAIL_S = 0.001


def hand_shape_spans(
    groups: Sequence[tuple[float, float, int]],
) -> list[tuple[int, int, int, float]]:
    """The hand shapes over a time-sorted run of note groups.

    ``groups`` is ``(time, sustain, chord_id)`` per note or chord, ``chord_id``
    -1 for a single note. Returns ``(chord_id, first, last, end_time)``: one
    hand shape per run of consecutive identical chords (indices into
    ``groups``), ending just after the last one's sustain and never past the
    next note. That is how the hand-made CDLC the user sent carry them — every
    chord inside one, no single note starting one — and a hand shape is what
    makes the game draw the chord's fingers on the fretboard: the chord
    template alone only names the shape.
    """
    spans: list[tuple[int, int, int, float]] = []
    run: list[int] | None = None  # [chord_id, first, last]

    def close(r: list[int]) -> None:
        t, sus, _ = groups[r[2]]
        end = t + sus + HAND_SHAPE_TAIL_S
        if r[2] + 1 < len(groups):
            end = min(end, groups[r[2] + 1][0])
        spans.append((r[0], r[1], r[2], max(end, t + HAND_SHAPE_TAIL_S)))

    for i, (t, _sus, cid) in enumerate(groups):
        if run is not None and cid >= 0 and cid == run[0]:
            pt, psus, _ = groups[run[2]]
            if t - (pt + psus) <= HAND_SHAPE_BREAK_S:
                run[2] = i
                continue
        if run is not None:
            close(run)
        run = [cid, i, i] if cid >= 0 else None
    if run is not None:
        close(run)
    return spans


# An arpeggio: single notes let ring one after another across several strings,
# one fret per string, inside one hand position — a chord played a string at a
# time. Rocksmith draws it as a shape over those notes (an "-arp" chord
# template in a hand shape, the SNG's Fingerprints2). At least this many notes,
# on as many different strings:
ARPEGGIO_MIN_NOTES = 3
# Lowest to highest fretted note at most this far apart: four frets, one hand.
ARPEGGIO_MAX_FRET_SPAN = 3


def arpeggio_spans(
    groups: Sequence[Sequence[TabNote]],
) -> list[tuple[int, int, tuple[int, ...], float]]:
    """The arpeggios over a time-sorted run of note groups.

    ``groups`` are the notes at each instant; a group of more than one note is
    a chord. Returns ``(first, last, frets, end_time)``: indices into
    ``groups``, one fret per string (-1 unused), and where the shape ends —
    just after the last note's sustain and never past the next note, like
    :func:`hand_shape_spans`.

    Guitar Pro has no arpeggio marking a chart can be read from (its
    "arpeggio" is a strum of one chord), so it is derived: a run of single
    notes each let ring (the shape stays held — what makes it a chord rather
    than a melody), no slide (the hand moves), no rest longer than
    ``HAND_SHAPE_BREAK_S``, each string on one fret, inside
    ``ARPEGGIO_MAX_FRET_SPAN``, at least ``ARPEGGIO_MIN_NOTES`` notes on as many
    strings. A chord, or a note that breaks any of these, ends it.
    """
    def single(g: Sequence[TabNote]) -> TabNote | None:
        if len(g) != 1:
            return None
        n = g[0]
        if (Technique.LET_RING not in n.techniques or n.slide_to_fret is not None
                or n.slide_unpitch_to is not None):
            return None
        return n

    spans: list[tuple[int, int, tuple[int, ...], float]] = []
    run: list[int] = []
    frets: dict[int, int] = {}

    def close() -> None:
        if len(run) >= ARPEGGIO_MIN_NOTES and len(frets) >= ARPEGGIO_MIN_NOTES:
            last = groups[run[-1]][0]
            end = last.time + last.sustain + HAND_SHAPE_TAIL_S
            if run[-1] + 1 < len(groups):
                end = min(end, groups[run[-1] + 1][0].time)
            shape = tuple(frets.get(s, -1) for s in range(6))
            spans.append((run[0], run[-1], shape, max(end, last.time + HAND_SHAPE_TAIL_S)))

    for i, g in enumerate(groups):
        n = single(g)
        if n is not None and run:
            prev = groups[run[-1]][0]
            fretted = [x for x in (*frets.values(), n.fret) if x > 0]
            if (n.time - (prev.time + prev.sustain) <= HAND_SHAPE_BREAK_S
                    and frets.get(n.string, n.fret) == n.fret
                    and (not fretted or max(fretted) - min(fretted) <= ARPEGGIO_MAX_FRET_SPAN)):
                run.append(i)
                frets[n.string] = n.fret
                continue
        close()
        run, frets = ([i], {n.string: n.fret}) if n is not None else ([], {})
    close()
    return spans


# How many notes may start together inside a chord played apart (broken_chords).
BROKEN_CHORD_MAX_TOGETHER = 2
# A chord played apart over and over is one shape for this long at most, then a
# new one where the pattern starts again. The game's own last 1.2 s (median) and
# 11 s at most; no phrase is placed inside a shape, so a verse on one chord
# would otherwise be one phrase.
BROKEN_CHORD_MAX_S = 8.0


def broken_chords(
    groups: Sequence[Sequence[TabNote]],
) -> list[tuple[int, int, tuple[int, ...], float]]:
    """Chords played apart that the tab does not mark (no let ring). Same answer
    as :func:`arpeggio_spans`; :func:`chart_arpeggios` puts the two together.

    A run of single notes and pairs that add up to one hand shape: one fret per
    string, inside ``ARPEGGIO_MAX_FRET_SPAN``, at least ``ARPEGGIO_MIN_NOTES``
    strings and one single note, no slide, no dead note, no rest longer than
    ``HAND_SHAPE_BREAK_S``, and each group on other strings than the one before
    — what tells a chord played apart from a melody or a riff of double stops.
    One that goes on past ``BROKEN_CHORD_MAX_S`` starts a new shape where its
    pattern starts again.

    Measured on the 616 charts of two official packs: it finds 79 % of the 1275
    arpeggios the game's own charts mark, 59 % with the game's exact shape (69 %
    with single notes only; groups of three find no more and add a fifth more
    shapes nobody marked). A little over half of what it finds in
    the charts that mark arpeggios is one of theirs. Those notes never ring
    into the next, so sustain says nothing."""
    def playable(g: Sequence[TabNote]) -> bool:
        return 1 <= len(g) <= BROKEN_CHORD_MAX_TOGETHER and not any(
            Technique.FRET_MUTE in n.techniques or n.slide_to_fret is not None
            or n.slide_unpitch_to is not None for n in g)

    def end_of(g: Sequence[TabNote]) -> float:
        return g[0].time + max(n.sustain for n in g)

    def shape_of(run: Sequence[int]) -> dict[int, int]:
        return {n.string: n.fret for k in run for n in groups[k]}

    spans: list[tuple[int, int, tuple[int, ...], float]] = []
    run: list[int] = []

    def close() -> None:
        frets = shape_of(run)
        if len(frets) >= ARPEGGIO_MIN_NOTES and any(len(groups[k]) == 1 for k in run):
            last = groups[run[-1]]
            end = end_of(last) + HAND_SHAPE_TAIL_S
            if run[-1] + 1 < len(groups):
                end = min(end, groups[run[-1] + 1][0].time)
            spans.append((run[0], run[-1], tuple(frets.get(s, -1) for s in range(6)),
                          max(end, last[0].time + HAND_SHAPE_TAIL_S)))

    for i, g in enumerate(groups):
        if not playable(g):
            close()
            run = []
            continue
        if (run and g[0].time - groups[run[0]][0].time >= BROKEN_CHORD_MAX_S
                and shape_of([i]) == shape_of([run[0]])):
            close()
            run = [i]
            continue
        if run:
            prev = groups[run[-1]]
            frets = shape_of(run)
            fretted = [f for f in (*frets.values(), *(n.fret for n in g)) if f > 0]
            if (g[0].time - end_of(prev) <= HAND_SHAPE_BREAK_S
                    and not {n.string for n in g} & {n.string for n in prev}
                    and all(frets.get(n.string, n.fret) == n.fret for n in g)
                    and (not fretted or max(fretted) - min(fretted) <= ARPEGGIO_MAX_FRET_SPAN)):
                run.append(i)
                continue
        carried = _next_chords_notes(run, groups)
        run = run[:len(run) - len(carried)]
        close()
        if carried and any(groups[carried[0]][0].string == n.string for n in g):
            carried = []
        run = [*carried, i]
    close()
    return spans


def broken_chords_between(
    groups: Sequence[Sequence[TabNote]], taken: Sequence[tuple[float, float]]
) -> list[tuple[int, int, tuple[int, ...], float]]:
    """:func:`broken_chords` over the stretches that the ``(start, end)`` times
    in ``taken`` leave free (their notes are spoken for), none of them running
    into the next taken one."""
    spans: list[tuple[int, int, tuple[int, ...], float]] = []
    stretch: list[int] = []

    def flush(limit: float | None) -> None:
        for first, last, frets, end in broken_chords([groups[k] for k in stretch]):
            spans.append((stretch[first], stretch[last], frets,
                          end if limit is None else min(end, limit)))
        stretch.clear()

    for i, g in enumerate(groups):
        t = g[0].time
        start = next((a for a, b in taken if a - HAND_SHAPE_TAIL_S <= t < b), None)
        if start is None:
            stretch.append(i)
        elif stretch:
            flush(start)
    flush(None)
    return spans


def chart_arpeggios(
    groups: Sequence[Sequence[TabNote]], broken: bool
) -> list[tuple[int, int, tuple[int, ...], float]]:
    """Every arpeggio the built chart carries, in order: those the tab lets ring
    (:func:`arpeggio_spans`) and, with ``broken``, the chords it plays apart
    without saying so. The XML and the SNG both read this one list."""
    ringing = arpeggio_spans(groups)
    if not broken:
        return ringing
    taken = [(groups[first][0].time, end) for first, _last, _frets, end in ringing]
    return sorted([*ringing, *broken_chords_between(groups, taken)])


def _next_chords_notes(run: Sequence[int], groups: Sequence[Sequence[TabNote]]) -> list[int]:
    """The end of a run that belongs to the chord after it: a chord repeated
    note by note and then a note on a string it never used (the bass of the next
    chord) reads as one shape until the change shows a note later."""
    if len(run) <= ARPEGGIO_MIN_NOTES + 1 or len(groups[run[-1]]) != 1:
        return []
    used = [{n.string for n in groups[k]} for k in run]
    if used[-1] & set().union(*used[:-1]) or not used[-2] & set().union(*used[:-2]):
        return []
    return [run[-1]]


# Notes starting within 30 ms of a group's first note form one chord — the XML
# writer, the native SNG and the manifest's technique flags all group this way.
CHORD_EPSILON_S = 0.03


def group_chords(notes: Sequence[TabNote]) -> list[list[TabNote]]:
    """Group simultaneous notes; singletons stay single notes, groups are chords.

    Two notes on ONE string are never a chord, however close (a fast slide
    into its landing note, GitHub issue #11): merged, the second overwrote the
    first in the template and left a link and a slide the game dereferenced
    through a chord with no chord notes — a crash."""
    ordered = sorted(notes, key=lambda n: (n.time, n.string))
    groups: list[list[TabNote]] = []
    for n in ordered:
        if (groups and n.time - groups[-1][0].time <= CHORD_EPSILON_S
                and all(m.string != n.string for m in groups[-1])):
            groups[-1].append(n)
        else:
            groups.append([n])
    return groups


def chord_template_key(group: Sequence[TabNote]) -> tuple[int, ...]:
    """Fret per string (-1 = unused): what makes two chords one chord template,
    in the XML and in the SNG."""
    frets = [-1] * 6
    for n in group:
        frets[n.string] = n.fret
    return tuple(frets)


def drop_repeated_chord_sustains(notes: Sequence[TabNote]) -> list[TabNote]:
    """Clear the sustain of a chord played again right after itself.

    In the game's own charts a chord repeated in its hand shape (drawn as an
    empty frame) never has a sustain, and the chord before such a repeat almost
    never does: 0 of 82 829 frames and 105 of 20 711 chords followed by
    themselves, in the two official packs the user sent. RockForge gave each
    chord of a chug its notated length, and the game drew those tails past the
    next chord even at 100 % speed, where the score showed a gap. A chord is a
    repeat when the note group right before or after it is the same shape (the
    same strings on the same frets) within ``HAND_SHAPE_BREAK_S`` of its end.
    A chord whose sustain carries something the game draws keeps it
    (``needs_its_sustain``)."""
    groups = group_chords(notes)

    def shape(g: Sequence[TabNote]) -> frozenset[tuple[int, int]]:
        return frozenset((n.string, n.fret) for n in g)

    def end(g: Sequence[TabNote]) -> float:
        return g[0].time + max(n.sustain for n in g)

    cleared: set[int] = set()
    for i, g in enumerate(groups):
        if len(g) < 2 or any(needs_its_sustain(n) for n in g):
            continue
        me = shape(g)
        prev = groups[i - 1] if i > 0 else None
        nxt = groups[i + 1] if i + 1 < len(groups) else None
        if ((prev is not None and shape(prev) == me
                and g[0].time - end(prev) <= HAND_SHAPE_BREAK_S)
                or (nxt is not None and shape(nxt) == me
                    and nxt[0].time - end(g) <= HAND_SHAPE_BREAK_S)):
            cleared.update(id(n) for n in g)
    return [replace(n, sustain=0.0) if id(n) in cleared and n.sustain > 0 else n
            for n in notes]


NECK_TOP_FRET = 24


def place_dead_strings_in_chords(notes: Sequence[TabNote]) -> list[TabNote]:
    """A muted string in a chord moved to the chord's lowest fretted fret.

    A tab stores a fret for every dead note ("X"), and it often has nothing to
    do with the chord (GitHub issue #30: an octave 10 X 12 whose X carried fret
    5). Rocksmith draws the X at the fret the note carries, so it showed up
    outside the chord. The hand mutes that string where its index finger lies,
    the chord's lowest fretted fret, so that is where it goes. A slide moves
    with it; a dead note alone, or in a chord with no fretted note, keeps its
    fret, and so does one whose slide would leave the neck."""
    moved: dict[int, TabNote] = {}
    for grp in group_chords(notes):
        frets = [n.fret for n in grp if n.fret > 0
                 and Technique.FRET_MUTE not in n.techniques]
        if not frets:
            continue
        index = min(frets)
        for n in grp:
            if Technique.FRET_MUTE not in n.techniques or n.fret == index:
                continue
            delta = index - n.fret
            slide = n.slide_to_fret
            if slide is not None:
                slide += delta
                if not 0 <= slide <= NECK_TOP_FRET:
                    continue
            unpitch = n.slide_unpitch_to
            if unpitch is not None:
                unpitch += delta
                if not 0 <= unpitch <= NECK_TOP_FRET:
                    continue
            moved[id(n)] = replace(n, fret=index, slide_to_fret=slide,
                                   slide_unpitch_to=unpitch)
    return [moved.get(id(n), n) for n in notes]


def technique_flags(notes: Sequence[TabNote], *, bass: bool) -> dict[str, int]:
    """Which techniques a chart uses — its ArrangementProperties, the same in the
    XML (which DLC Builder copies) and in the native manifest.

    A power chord is a two-note fifth (root and fifth on the next string, two
    frets up), a double stop any other two-note shape, an open chord one with
    an open string; a bass's chords are double stops. Chords are the groups
    every other part of the build makes (:func:`group_chords`). A technique the
    domain cannot express (barre chords, finger-picking, …) is left to 0.
    """
    has = {t for n in notes for t in n.techniques}
    power = double = openc = 0
    for grp in group_chords(notes):
        if len(grp) < 2:
            continue
        if bass:
            double = 1
            continue
        frets = sorted((g.string, g.fret) for g in grp)
        if any(f == 0 for _, f in frets):
            openc = 1
        if len(grp) == 2:
            (s0, f0), (s1, f1) = frets
            if s1 == s0 + 1 and f1 - f0 == 2 and f0 > 0:
                power = 1
            else:
                double = 1
    return {
        "powerChords": power, "doubleStops": double, "openChords": openc,
        "palmMutes": int(Technique.PALM_MUTE in has),
        "fretHandMutes": int(Technique.FRET_MUTE in has),
        "harmonics": int(Technique.HARMONIC in has),
        "pinchHarmonics": int(Technique.PINCH_HARMONIC in has),
        "hopo": int(bool(has & {Technique.HAMMER_ON, Technique.PULL_OFF})),
        "tremolo": int(Technique.TREMOLO in has),
        "slides": int(Technique.SLIDE in has or any(n.slide_to_fret is not None for n in notes)),
        "unpitchedSlides": int(any(n.slide_unpitch_to is not None for n in notes)),
        "bends": int(Technique.BEND in has or any(n.bend_semitones for n in notes)),
        "tapping": int(Technique.TAP in has),
        "vibrato": int(Technique.VIBRATO in has),
        "slapPop": int(bool(has & {Technique.SLAP, Technique.POP})),
        "sustain": int(any(n.sustain > 0 for n in notes)),
        "pickDirection": int(any(n.pick_direction for n in notes)),
    }

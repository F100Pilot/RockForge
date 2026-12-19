"""Read a Rocksmith 2014 instrumental arrangement XML whole, as it is.

Unlike ``reader.py`` (the partial inverse of RockForge's own writer, which
rebuilds a domain chart), this keeps EVERYTHING the XML says — every difficulty
level with its own notes, chords, anchors and hand shapes, the phrases and
their hero levels, linked difficulties, events, tones — so an arrangement
someone else made (an official song unpacked, a DLC Builder or EOF chart) can
be compiled to an SNG exactly as authored (``psarc/xml_to_sng.py``).

The field semantics follow Rocksmith2014.NET's ``Rocksmith2014.XML`` (MIT,
see THIRD_PARTY_NOTICES.md): times are integer MILLISECONDS read by keeping at
most three decimals (never rounding), a binary flag is "1" when its first
character is not "0", and the note/chord mask bits are that library's, so the
conversion ported from it reads the same values.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

# A chart XML is a few MB at most (a dense official bass: ~1.2 MB).
MAX_XML_BYTES = 32 * 1024 * 1024

# Rocksmith2014.XML.NoteMask
NOTE_LINK_NEXT = 1 << 0
NOTE_ACCENT = 1 << 1
NOTE_HAMMER_ON = 1 << 2
NOTE_HARMONIC = 1 << 3
NOTE_IGNORE = 1 << 4
NOTE_FRET_HAND_MUTE = 1 << 5
NOTE_PALM_MUTE = 1 << 6
NOTE_PULL_OFF = 1 << 7
NOTE_TREMOLO = 1 << 8
NOTE_PINCH_HARMONIC = 1 << 9
NOTE_PICK_DIRECTION = 1 << 10
NOTE_SLAP = 1 << 11
NOTE_PLUCK = 1 << 12
NOTE_RIGHT_HAND = 1 << 13

_NOTE_FLAG_ATTRS = (
    ("linkNext", NOTE_LINK_NEXT), ("accent", NOTE_ACCENT), ("hammerOn", NOTE_HAMMER_ON),
    ("harmonic", NOTE_HARMONIC), ("ignore", NOTE_IGNORE), ("mute", NOTE_FRET_HAND_MUTE),
    ("palmMute", NOTE_PALM_MUTE), ("pullOff", NOTE_PULL_OFF), ("tremolo", NOTE_TREMOLO),
    ("harmonicPinch", NOTE_PINCH_HARMONIC), ("pickDirection", NOTE_PICK_DIRECTION),
)
# Signed bytes where anything but -1 sets the flag.
_NOTE_SIGNED_ATTRS = (("slap", NOTE_SLAP), ("pluck", NOTE_PLUCK), ("rightHand", NOTE_RIGHT_HAND))

# Rocksmith2014.XML.ChordMask
CHORD_LINK_NEXT = 1 << 0
CHORD_ACCENT = 1 << 1
CHORD_FRET_HAND_MUTE = 1 << 2
CHORD_HIGH_DENSITY = 1 << 3
CHORD_IGNORE = 1 << 4
CHORD_PALM_MUTE = 1 << 5
CHORD_HOPO = 1 << 6

_CHORD_FLAG_ATTRS = (
    ("linkNext", CHORD_LINK_NEXT), ("accent", CHORD_ACCENT),
    ("fretHandMute", CHORD_FRET_HAND_MUTE), ("highDensity", CHORD_HIGH_DENSITY),
    ("ignore", CHORD_IGNORE), ("palmMute", CHORD_PALM_MUTE), ("hopo", CHORD_HOPO),
)


class Song2014Error(ValueError):
    """The file is not a Rocksmith 2014 arrangement XML we can read."""


def time_code(text: str | None) -> int:
    """Seconds as written in the XML → milliseconds, keeping at most three
    decimals and never rounding (``Utils.TimeCodeFromFloatString``)."""
    if text is None or not text.strip():
        raise Song2014Error("a time is missing")
    s = text.strip()
    negative = s.startswith("-")
    if negative:
        s = s[1:]
    whole, _, decimals = s.partition(".")
    digits = (whole or "0").isdigit() and (not decimals or decimals.isdigit())
    if not (whole or decimals) or not digits:
        raise Song2014Error(f"not a time: {text!r}")
    ms = int(whole or "0") * 1000 + int((decimals[:3] + "000")[:3])
    return -ms if negative else ms


def binary(text: str | None) -> int:
    """``Utils.ParseBinary``: 1 unless the first character is "0" (absent = 0)."""
    if not text:
        return 0
    return 0 if text[0] <= "0" else 1


def _int(text: str | None, default: int = 0) -> int:
    if text is None or not text.strip():
        return default
    try:
        return int(text.strip())
    except ValueError:
        try:
            return int(float(text))
        except ValueError as exc:
            raise Song2014Error(f"not a number: {text!r}") from exc


def _float(text: str | None, default: float = 0.0) -> float:
    if text is None or not text.strip():
        return default
    try:
        return float(text)
    except ValueError as exc:
        raise Song2014Error(f"not a number: {text!r}") from exc


@dataclass
class XmlBendValue:
    time: int
    step: float


@dataclass
class XmlNote:
    time: int
    string: int
    fret: int
    sustain: int = 0
    mask: int = 0
    left_hand: int = -1
    slide_to: int = -1
    slide_unpitch_to: int = -1
    vibrato: int = 0
    tap: int = 0
    max_bend: float = 0.0
    bend_values: list[XmlBendValue] = field(default_factory=list)

    @property
    def is_bend(self) -> bool:
        return bool(self.bend_values)

    @property
    def is_slide(self) -> bool:
        return self.slide_to != -1

    @property
    def is_unpitched_slide(self) -> bool:
        return self.slide_unpitch_to != -1

    def has(self, flag: int) -> bool:
        return bool(self.mask & flag)


@dataclass
class XmlChord:
    time: int
    chord_id: int
    mask: int = 0
    chord_notes: list[XmlNote] = field(default_factory=list)

    def has(self, flag: int) -> bool:
        return bool(self.mask & flag)


@dataclass
class XmlAnchor:
    time: int
    fret: int
    width: int


@dataclass
class XmlHandShape:
    chord_id: int
    start_time: int
    end_time: int


@dataclass
class XmlLevel:
    difficulty: int
    notes: list[XmlNote] = field(default_factory=list)
    chords: list[XmlChord] = field(default_factory=list)
    anchors: list[XmlAnchor] = field(default_factory=list)
    hand_shapes: list[XmlHandShape] = field(default_factory=list)


@dataclass
class XmlPhrase:
    name: str
    max_difficulty: int = 0
    disparity: int = 0
    ignore: int = 0
    solo: int = 0


@dataclass
class XmlPhraseIteration:
    time: int
    phrase_id: int
    easy: int = 0
    medium: int = 0
    hard: int = 0


@dataclass
class XmlNewLinkedDiff:
    level_break: int
    phrase_ids: list[int]


@dataclass
class XmlPhraseProperty:
    phrase_id: int
    redundant: int
    level_jump: int
    empty: int
    difficulty: int


@dataclass
class XmlChordTemplate:
    name: str
    display_name: str
    frets: list[int]
    fingers: list[int]

    @property
    def is_arpeggio(self) -> bool:
        return self.display_name.endswith("-arp")


@dataclass
class XmlEbeat:
    time: int
    measure: int


@dataclass
class XmlSection:
    name: str
    number: int
    time: int


@dataclass
class XmlEvent:
    time: int
    code: str


@dataclass
class XmlToneChange:
    time: int
    tone_id: int
    name: str


@dataclass
class InstrumentalXml:
    title: str = ""
    arrangement: str = ""
    part: int = 1
    cent_offset: float = 0.0
    song_length: int = 0
    average_tempo: float = 120.0
    tuning: list[int] = field(default_factory=lambda: [0] * 6)
    capo: int = 0
    title_sort: str = ""
    artist: str = ""
    artist_sort: str = ""
    album: str = ""
    album_sort: str = ""
    year: int = 0
    arrangement_properties: dict[str, int] = field(default_factory=dict)
    phrases: list[XmlPhrase] = field(default_factory=list)
    phrase_iterations: list[XmlPhraseIteration] = field(default_factory=list)
    new_linked_diffs: list[XmlNewLinkedDiff] = field(default_factory=list)
    phrase_properties: list[XmlPhraseProperty] = field(default_factory=list)
    chord_templates: list[XmlChordTemplate] = field(default_factory=list)
    ebeats: list[XmlEbeat] = field(default_factory=list)
    tone_base: str = ""
    tone_names: list[str] = field(default_factory=lambda: [""] * 4)
    tone_changes: list[XmlToneChange] = field(default_factory=list)
    sections: list[XmlSection] = field(default_factory=list)
    events: list[XmlEvent] = field(default_factory=list)
    levels: list[XmlLevel] = field(default_factory=list)
    last_conversion: str = ""
    album_art: str = ""

    @property
    def start_beat(self) -> int:
        return self.ebeats[0].time if self.ebeats else 0

    @property
    def is_bass(self) -> bool:
        return self.arrangement_properties.get("pathBass", 0) == 1


@dataclass
class XmlVocal:
    time: int
    note: int
    length: int
    lyric: str


def _note(el: ET.Element) -> XmlNote:
    a = el.attrib
    mask = 0
    for name, flag in _NOTE_FLAG_ATTRS:
        if binary(a.get(name)):
            mask |= flag
    for name, flag in _NOTE_SIGNED_ATTRS:
        if a.get(name) is not None and _int(a.get(name), -1) != -1:
            mask |= flag
    note = XmlNote(
        time=time_code(a.get("time")),
        string=_int(a.get("string")),
        fret=_int(a.get("fret")),
        sustain=time_code(a["sustain"]) if a.get("sustain") else 0,
        mask=mask,
        left_hand=_int(a.get("leftHand"), -1),
        slide_to=_int(a.get("slideTo"), -1),
        slide_unpitch_to=_int(a.get("slideUnpitchTo"), -1),
        vibrato=_int(a.get("vibrato")),
        tap=_int(a.get("tap")),
        max_bend=_float(a.get("bend")),
    )
    note.bend_values = [
        XmlBendValue(time_code(bv.get("time")), _float(bv.get("step")))
        for bv in el.findall("bendValues/bendValue")
    ]
    return note


def _chord(el: ET.Element) -> XmlChord:
    a = el.attrib
    mask = 0
    for name, flag in _CHORD_FLAG_ATTRS:
        if binary(a.get(name)):
            mask |= flag
    return XmlChord(
        time=time_code(a.get("time")),
        chord_id=_int(a.get("chordId")),
        mask=mask,
        chord_notes=[_note(n) for n in el.findall("chordNote")],
    )


def _text(root: ET.Element, tag: str) -> str:
    el = root.find(tag)
    return (el.text or "").strip() if el is not None else ""


def _root(path: Path) -> ET.Element:
    if path.stat().st_size > MAX_XML_BYTES:
        raise Song2014Error(f"{path.name} is larger than an arrangement XML can be")
    try:
        return ET.parse(path).getroot()
    except ET.ParseError as exc:
        raise Song2014Error(f"{path.name} is not valid XML: {exc}") from exc


def is_vocals_xml(path: Path) -> bool:
    return _root(path).tag == "vocals"


def read_instrumental(path: Path) -> InstrumentalXml:
    """Every part of an instrumental arrangement XML (``<song>``)."""
    root = _root(path)
    if root.tag != "song":
        raise Song2014Error(f"{path.name} is not a Rocksmith arrangement (<{root.tag}>)")
    if root.find("levels") is None:
        raise Song2014Error(f"{path.name} has no difficulty levels")
    arr = InstrumentalXml(
        title=_text(root, "title"),
        arrangement=_text(root, "arrangement"),
        part=_int(_text(root, "part"), 1),
        cent_offset=_float(_text(root, "centOffset")),
        song_length=time_code(_text(root, "songLength") or "0"),
        average_tempo=_float(_text(root, "averageTempo"), 120.0),
        capo=_int(_text(root, "capo")),
        title_sort=_text(root, "songNameSort"),
        artist=_text(root, "artistName"),
        artist_sort=_text(root, "artistNameSort"),
        album=_text(root, "albumName"),
        album_sort=_text(root, "albumNameSort"),
        year=_int(_text(root, "albumYear")),
        last_conversion=_text(root, "lastConversionDateTime"),
        album_art=_text(root, "albumArt"),
    )
    tuning = root.find("tuning")
    if tuning is not None:
        arr.tuning = [_int(tuning.get(f"string{i}")) for i in range(6)]
    props = root.find("arrangementProperties")
    if props is not None:
        arr.arrangement_properties = {k: _int(v) for k, v in props.attrib.items()}

    arr.phrases = [
        XmlPhrase(
            name=p.get("name", ""),
            max_difficulty=_int(p.get("maxDifficulty")),
            disparity=binary(p.get("disparity")),
            ignore=binary(p.get("ignore")),
            solo=binary(p.get("solo")),
        )
        for p in root.findall("phrases/phrase")
    ]
    for pi in root.findall("phraseIterations/phraseIteration"):
        it = XmlPhraseIteration(time=time_code(pi.get("time")), phrase_id=_int(pi.get("phraseId")))
        for hl in pi.findall("heroLevels/heroLevel"):
            d = _int(hl.get("difficulty"))
            hero = _int(hl.get("hero"))
            if hero == 1:
                it.easy = d
            elif hero == 2:
                it.medium = d
            elif hero == 3:
                it.hard = d
        # In official files the hard level is missing when it equals Medium.
        if it.hard == 0 and it.medium != 0:
            it.hard = it.medium
        arr.phrase_iterations.append(it)
    arr.new_linked_diffs = [
        XmlNewLinkedDiff(
            level_break=_int(n.get("levelBreak")),
            phrase_ids=[_int(p.get("id")) for p in n.findall("nld_phrase")],
        )
        for n in root.findall("newLinkedDiffs/newLinkedDiff")
    ]
    arr.phrase_properties = [
        XmlPhraseProperty(
            phrase_id=_int(p.get("phraseId")), redundant=_int(p.get("redundant")),
            level_jump=_int(p.get("levelJump")), empty=_int(p.get("empty")),
            difficulty=_int(p.get("difficulty")),
        )
        for p in root.findall("phraseProperties/phraseProperty")
    ]
    arr.chord_templates = [
        XmlChordTemplate(
            name=c.get("chordName", ""),
            display_name=c.get("displayName", ""),
            frets=[_int(c.get(f"fret{i}"), -1) for i in range(6)],
            fingers=[_int(c.get(f"finger{i}"), -1) for i in range(6)],
        )
        for c in root.findall("chordTemplates/chordTemplate")
    ]
    arr.ebeats = [
        XmlEbeat(time_code(b.get("time")), _int(b.get("measure"), -1))
        for b in root.findall("ebeats/ebeat")
    ]
    arr.tone_base = _text(root, "tonebase")
    arr.tone_names = [_text(root, f"tone{c}") for c in "abcd"]
    arr.tone_changes = [
        XmlToneChange(time_code(t.get("time")), _int(t.get("id")), t.get("name", ""))
        for t in root.findall("tones/tone")
    ]
    arr.sections = [
        XmlSection(s.get("name", ""), _int(s.get("number")), time_code(s.get("startTime")))
        for s in root.findall("sections/section")
    ]
    arr.events = [
        XmlEvent(time_code(e.get("time")), e.get("code", ""))
        for e in root.findall("events/event")
    ]
    for lv in root.findall("levels/level"):
        arr.levels.append(XmlLevel(
            difficulty=_int(lv.get("difficulty")),
            notes=[_note(n) for n in lv.findall("notes/note")],
            chords=[_chord(c) for c in lv.findall("chords/chord")],
            anchors=[
                XmlAnchor(time_code(a.get("time")), _int(a.get("fret")),
                          int(_float(a.get("width"), 4)))
                for a in lv.findall("anchors/anchor")
            ],
            hand_shapes=[
                XmlHandShape(_int(h.get("chordId")), time_code(h.get("startTime")),
                             time_code(h.get("endTime")))
                for h in lv.findall("handShapes/handShape")
            ],
        ))
    _check(arr, path)
    return arr


def _check(arr: InstrumentalXml, path: Path) -> None:
    """What the conversion relies on, refused here with the file's name rather
    than as an index error halfway through it."""
    name = path.name
    if len(arr.ebeats) < 2:
        raise Song2014Error(f"{name}: the beat grid needs two beats at least")
    if not arr.phrase_iterations:
        raise Song2014Error(f"{name}: there are no phrase iterations")
    for pi in arr.phrase_iterations:
        if not 0 <= pi.phrase_id < len(arr.phrases):
            raise Song2014Error(f"{name}: a phrase iteration names phrase {pi.phrase_id}")
    for i, lv in enumerate(arr.levels):
        if lv.difficulty != i:
            raise Song2014Error(f"{name}: the levels are not numbered 0, 1, 2…")
        for c in lv.chords:
            if not 0 <= c.chord_id < len(arr.chord_templates):
                raise Song2014Error(f"{name}: a chord names template {c.chord_id}")
        for n in [*lv.notes, *(cn for c in lv.chords for cn in c.chord_notes)]:
            if not 0 <= n.string <= 5:
                raise Song2014Error(f"{name}: a note is on string {n.string}")
        first = min([n.time for n in lv.notes] + [c.time for c in lv.chords], default=None)
        if first is not None and (not lv.anchors or lv.anchors[0].time > first):
            raise Song2014Error(f"{name}: level {i} has a note before its first anchor")
        for h in lv.hand_shapes:
            if not 0 <= h.chord_id < len(arr.chord_templates):
                raise Song2014Error(f"{name}: a hand shape names template {h.chord_id}")


def read_vocals(path: Path) -> list[XmlVocal]:
    """A vocals XML (``<vocals>``): its syllables, as written."""
    root = _root(path)
    if root.tag != "vocals":
        raise Song2014Error(f"{path.name} is not a Rocksmith vocals file (<{root.tag}>)")
    return [
        XmlVocal(
            time=time_code(v.get("time")), note=_int(v.get("note"), 254),
            length=time_code(v.get("length") or "0"), lyric=v.get("lyric", ""),
        )
        for v in root.findall("vocal")
    ]

"""GenerateFromGpUseCase — builds the arrangements from a Guitar Pro file.

Notes/frets/techniques/tempo/sections come exactly from a GP3/GP4/GP5 file;
the recording is only normalized and packaged. Synchronization is the one thing
the GP file cannot know, so it is a single user-supplied number: offset_s = the
moment (seconds) at which the song's first note is actually heard in the
recording (negative when bar 1 comes before the recording starts, see
MIN_OFFSET_S). The score (note/beat/section times) and the GP's measure-anchored
lyrics are shifted forward to land there, so note 0 lines up with where the
music starts; the recording itself is left untouched (its own intro provides the
lead-in). Crucially we do NOT pad the audio by offset_s as well — doing so would
move the music forward by the same amount and re-open the gap, which is the bug
that made the chart and audio drift apart.

The one exception is the minimum lead-in: DLC Builder's phrase generator needs
room before the first note for the count-in (it errors outright when content
starts at time 0). When offset_s is below MIN_LEAD_S we prepend just the
shortfall as silence so there is always room — see MIN_LEAD_S.
"""

from __future__ import annotations

import math
import wave
from bisect import bisect_right
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field, replace
from pathlib import Path

from rockforge.application.ports import (
    AudioIngestor,
    AudioNormalizer,
    Packager,
    PackagingResult,
    VocalEvent,
)
from rockforge.domain.arrangement import (
    Arrangement,
    ArrangementKind,
    ConfidenceLabel,
    Section,
    SongMetadata,
    ToneChange,
)
from rockforge.domain.bar_edits import BarEdit, edit_grid
from rockforge.domain.errors import IngestionError
from rockforge.domain.game_text import missing_chars
from rockforge.domain.hand import HandPosition, notes_outside
from rockforge.domain.music import (
    BASS_LOW_TUNING_LIMIT,
    BendPoint,
    TabNote,
    Technique,
    TempoMap,
    Tuning,
    apply_sustain_gap,
    extend_grid_back,
    resolve_links,
)
from rockforge.domain.tone import Tone, is_bass_tone
from rockforge.infrastructure.gpimport.parser import (
    GpSection,
    ParsedGpTrack,
    inspect_gp,
    parse_gp_track,
)
from rockforge.infrastructure.rsxml.vocals import (
    distribute_syllables,
    enforce_max_line_words,
    parse_lyrics,
)


@dataclass(frozen=True)
class PipelineResult:
    packaging: PackagingResult
    note_counts: dict[str, int]
    warnings: tuple[str, ...]
    # Lyrics extracted from a GP file (recording clock, i.e. un-padded), so the
    # worker can surface them in the "Letras" editor / tab viewer. Empty unless
    # GP-embedded lyrics were used (not when the user supplied LRC/editor rows).
    gp_lyrics: tuple[VocalEvent, ...] = ()
    # The notes of the track the GP lyrics are sung on, as (time, length, midi)
    # in the same recording clock — a reference the viewer can play to hear
    # where the words should fall. midi is None when the file gives no pitch.
    vocal_melody: tuple[tuple[float, float, int | None], ...] = ()
    # Whether the GP file carries lyrics at all (used or not), so the editor can
    # offer to go back to them after its own rows replaced them.
    gp_has_lyrics: bool = False
    # (old, new) when the Lead track's chart was built under the other of its
    # two names (Lead beside a Rhythm, Combined alone): the worker moves the
    # job's per-chart edits to the new name, as the build just did.
    chart_rename: tuple[str, str] | None = None

# Minimum lead-in before the first note. DLC Builder's PhraseGenerator inserts a
# count-in phrase before the arrangement content and fails ("no room for an empty
# phrase before the arrangement content starts") when content begins at time 0;
# EOF likewise advises a few seconds of silence at the start. When the user's
# sync point is below this, the shortfall is added as silence.
MIN_LEAD_S = 2.0
# Bar 1 may start BEFORE the recording (count-in bars the recording does not
# have): a negative offset_s. The lead-in pad then grows by that much, so the
# chart keeps its place against the audio (score_shift - pad_start_s == offset_s).
# Bounded like PDF-to-GP5's "Início" field.
MIN_OFFSET_S = -60.0


def recording_pad(offset_s: float, lead_in_s: float) -> float:
    """The silence the build puts before the recording: the shortfall of the
    recording's start (``offset_s``) up to MIN_LEAD_S, plus the user's own
    "Silêncio inicial". Bar 1 then sits at ``offset_s`` + this in the bundle
    (``max(offset_s, MIN_LEAD_S) + lead_in_s``). The one place the API reads it
    from too (the tone suggestions' clock, the anchor re-expression), so the
    two can never disagree with the build."""
    return max(0.0, MIN_LEAD_S - offset_s) + max(0.0, lead_in_s)


# Metrical ratios a beat tracker confuses the true pulse with — not just the
# octave (½/2) but also the triplet / compound-meter grid (⅓, ⅔, 3/2, 3). A
# GP file whose recording is the SAME song has a true tempo ratio near 1, so a
# detected tempo that lands 50% high (3/2) or a third off is almost always one
# of these grid confusions, NOT a real tempo difference. Including them lets the
# suggestion snap back to ~1.0 instead of proposing a bogus ×1.5 scale.
_TEMPO_METRICAL_FACTORS = (1 / 4, 1 / 3, 1 / 2, 2 / 3, 1.0, 3 / 2, 2.0, 3.0, 4.0)


def suggest_tempo_scale(gp_bpm: float, detected_bpm: float) -> float:
    """Metrically-corrected tempo_scale aligning the GP tempo to a detected one.

    Beat trackers routinely report a tempo at the wrong metrical level — an
    octave off (half/double) or on the triplet/compound grid (e.g. 1.5× the true
    pulse). Since the GP file and the recording are the same song, the true ratio
    is near 1, so we pick the metrical multiple of ``detected_bpm``
    (``_TEMPO_METRICAL_FACTORS``) whose resulting scale sits closest to 1.0 —
    fixing the "the BPM jumps ~50%" case where only ½/1/2 were tried
    and a 3/2 detection had no nearby octave to snap to. "Closest to 1.0" is
    measured in LOG space: ``abs(scale - 1)`` is asymmetric (a candidate an
    octave high scores 0.5, one an octave low scores 1.0), so on a genuinely
    ambiguous half/double pair it always preferred the FASTER reading — the
    "always a higher tempo, never a lower one" bias, which then compresses the
    chart. ``abs(log(scale))`` treats the two directions alike.
    ``tempo_scale = gp_bpm / effective_recording_bpm`` because the GP timeline is
    stretched/compressed to the recording's tempo (parser scales the effective BPM
    inversely). Used both for whole-song sync and for a local re-tempo from a point.
    """
    if gp_bpm <= 0 or detected_bpm <= 0:
        raise IngestionError("gp_bpm and detected_bpm must be positive to suggest a tempo")
    candidates = [detected_bpm * f for f in _TEMPO_METRICAL_FACTORS]
    best = min(candidates, key=lambda b: abs(math.log(gp_bpm / b)))
    return gp_bpm / best


# One stored correction round: anchors, or a bar/beat inserted or removed.
SyncStage = list[tuple[float, float]] | BarEdit


@dataclass(frozen=True)
class ArrangementSync:
    """Per-arrangement chart-timing overrides (tempo + drift anchors).

    These only touch one arrangement's own note/beat/section/lyric times, so
    dragging a note in the Lead chart never moves the Rhythm chart. The sync
    *offset* is deliberately NOT here: all arrangements share one audio track,
    so where the recording starts is a property of the recording, shared by
    every arrangement (a per-arrangement offset would desync the charts from
    each other against the same .wem). Per-arrangement uniform shifts are still
    available as a single-anchor round.
    """

    tempo_scale: float = 1.0
    sync_anchor_stages: list[SyncStage] = field(default_factory=list)


@dataclass(frozen=True)
class ArrangementTones:
    """One arrangement's own tone setup: which of the song's tones is its base,
    which four it can switch to, and where it switches — so a Lead can take a
    solo tone where the Rhythm keeps its crunch (Rocksmith's tones are per
    arrangement). The gear definitions (``GpJobSpec.tones``) stay song-level."""

    tone_base: str | None = None
    tone_names: list[str] = field(default_factory=list)
    tone_changes: list[ToneChange] = field(default_factory=list)


@dataclass(frozen=True)
class NoteOverride:
    """One in-app note-editor edit: upserts a note at (time, string), or
    deletes the note already there when ``deleted`` is True (the other fields
    are then ignored). Bundle-clock time, like tone_changes/section_overrides
    — the note editor places these directly on the already-warped score, so
    no extra per-arrangement time-warp is applied to them."""

    time: float
    string: int
    fret: int = 0
    sustain: float = 0.0
    techniques: frozenset[Technique] = field(default_factory=frozenset)
    bend_semitones: float = 0.0
    slide_to_fret: int | None = None
    deleted: bool = False
    # Run on into the next note on the string without a new pick (Rocksmith's
    # linkNext — a slide that then holds its landing note). None = keep what
    # the note had (when its fret and slide are unchanged).
    link_next: bool | None = None
    # An unpitched slide (a slide in/out with no landing note): the fret it
    # heads to; -1 = none, None = keep what the note had.
    slide_unpitch_to: int | None = None
    # The bend's shape (GitHub issue #21): points along the note, position a
    # fraction of its length, step in half-steps — rise, hold, release,
    # pre-bend. None = keep the note's own curve while its bend is unchanged;
    # () = a plain bend that rises across the note.
    bend_points: tuple[BendPoint, ...] | None = None


# How far an edit's time may sit from the note it targets. The editor only
# ever sees times read back from the built XML, which the writer rounds to the
# millisecond (``rsxml/writer.py``), while the notes here carry the parser's
# full-precision float — so an exact (6-decimal) match silently missed about
# half of them: a deleted note stayed in the song and an edited one gained a
# twin beside it. Two notes on one string are never this close.
NOTE_OVERRIDE_MATCH_S = 0.005

# Techniques the built XML has no attribute for, so the viewer never sees them
# on a note and no edit can say whether to keep them: an edit that hits a note
# keeps these from the note itself. Let ring is what marks an arpeggio
# (``arpeggio_spans``) — changing one fret of one cut its arpeggio (BUG-0413).
# Every other technique travels through ``/arrangements`` and back with the
# edit; ``test_every_technique_reaches_the_note_editor_or_is_kept_by_the_build``
# holds the two lists together.
TECHNIQUES_KEPT_BY_AN_EDIT = frozenset({Technique.LET_RING})


def _with_bend(ov: NoteOverride) -> frozenset[Technique]:
    """An edit's techniques with BEND exactly when it bends (GitHub issue #21):
    the note editor sends the amount, and the writer only writes a bend — its
    ``bend`` attribute and ``<bendValues>`` — for a note marked BEND, so an
    amount alone was built as no bend at all."""
    techniques = frozenset(ov.techniques)
    if ov.bend_semitones > 0:
        return techniques | {Technique.BEND}
    return techniques - {Technique.BEND}


def _apply_note_overrides(
    notes: list[TabNote], overrides: list[NoteOverride]
) -> list[TabNote]:
    """Merge in-app note edits on top of the GP-parsed notes.

    Keyed by (time, string) — an override either replaces the note on that
    string within ``NOTE_OVERRIDE_MATCH_S`` of its time (upsert) or removes it
    (deleted=True); with no such note, an upsert inserts a new one. A replaced
    note keeps its own exact time, so it stays in step with the notes around
    it. Not applied inside _warp_parsed_track: overrides are placed by the user
    on the ALREADY-warped score, so they land directly in the final coordinate
    space rather than needing to be warped again.
    """
    merged = list(notes)
    for ov in overrides:
        hit = min(
            (
                i for i, n in enumerate(merged)
                if n.string == ov.string and abs(n.time - ov.time) <= NOTE_OVERRIDE_MATCH_S
            ),
            key=lambda i: abs(merged[i].time - ov.time),
            default=None,
        )
        if ov.deleted:
            if hit is not None:
                del merged[hit]
            continue
        if hit is None:
            merged.append(TabNote(
                string=ov.string, fret=ov.fret, time=ov.time, sustain=ov.sustain,
                techniques=_with_bend(ov), bend_semitones=ov.bend_semitones,
                bend_points=ov.bend_points or () if ov.bend_semitones > 0 else (),
                slide_to_fret=ov.slide_to_fret, link_next=bool(ov.link_next),
                slide_unpitch_to=(ov.slide_unpitch_to
                                  if ov.slide_unpitch_to is not None and ov.slide_unpitch_to >= 0
                                  else None),
            ))
            continue
        # An edit patches the note it hits — replace(), never a fresh TabNote,
        # which dropped every field the editor does not show (a bend's curve,
        # the link to the next note, the fingering, the pick direction): a
        # sustain dragged on a bend-and-release made it a plain bend.
        old = merged[hit]
        merged[hit] = replace(
            old, string=ov.string, fret=ov.fret, sustain=ov.sustain,
            techniques=_with_bend(ov) | (old.techniques & TECHNIQUES_KEPT_BY_AN_EDIT),
            bend_semitones=ov.bend_semitones,
            slide_to_fret=ov.slide_to_fret,
            # what described the old pitch or bend no longer does
            bend_points=(
                () if ov.bend_semitones <= 0
                else ov.bend_points if ov.bend_points is not None
                else old.bend_points if ov.bend_semitones == old.bend_semitones else ()
            ),
            left_hand=old.left_hand if ov.fret == old.fret else -1,
            link_next=(ov.link_next if ov.link_next is not None
                       else old.link_next and ov.fret == old.fret
                       and ov.slide_to_fret == old.slide_to_fret),
            slide_unpitch_to=(old.slide_unpitch_to if ov.slide_unpitch_to is None
                              else ov.slide_unpitch_to if ov.slide_unpitch_to >= 0 else None),
        )
    return sorted(merged, key=lambda n: (n.time, n.string))


@dataclass(frozen=True)
class TrackMerge:
    """A second GP track folded into a chart (``GpJobSpec.merge_tracks``).
    ``bars``: the chart bars (1-based, as played) whose notes are taken, None =
    every bar; ``only_empty``: only bars where the chart itself plays no note —
    to fill a sparse Lead with parts of the Rhythm without touching what the
    Lead already plays."""

    track: int
    bars: frozenset[int] | None = None
    only_empty: bool = False


def track_merges(stored: object) -> dict[str, TrackMerge]:
    """``params["merge_tracks"]`` as the API stores it — chart → {track, bars,
    only_empty} — or as it was first stored, chart → track index (every bar).
    Anything else is skipped: the API already refused it on the way in."""
    out: dict[str, TrackMerge] = {}
    for kind, value in (stored.items() if isinstance(stored, dict) else ()):
        if isinstance(value, int) and not isinstance(value, bool):
            out[str(kind)] = TrackMerge(track=value)
        elif isinstance(value, dict) and isinstance(value.get("track"), int):
            bars = value.get("bars")
            out[str(kind)] = TrackMerge(
                track=int(value["track"]),
                bars=frozenset(int(b) for b in bars) if isinstance(bars, list) else None,
                only_empty=bool(value.get("only_empty")),
            )
    return out


def bar_starts(tempo_map: TempoMap) -> list[tuple[float, int]]:
    """(time, bar number) of every bar of a parsed track, as played. The grid's
    last downbeat is the closing bar line (``close_beat_grid``), not a bar."""
    downbeats = [(b.time, b.measure) for b in tempo_map.beats if b.measure > 0]
    return downbeats[:-1] if len(downbeats) > 1 else downbeats


def bar_of(starts: list[tuple[float, int]], t: float) -> int:
    """The bar a note starting at ``t`` belongs to (the first bar for one before
    it, the last for one past the grid — an overfull last bar)."""
    i = bisect_right([s for s, _ in starts], t + 1e-6) - 1
    return starts[max(0, i)][1] if starts else 1


def merge_parsed_tracks(
    primary: ParsedGpTrack, extra: ParsedGpTrack, merge: TrackMerge | None = None,
) -> tuple[ParsedGpTrack, int, int]:
    """The notes of ``extra`` folded into ``primary``'s chart, with how many
    were dropped because they collide and how many were left out by the bar
    choice. A note on a string the primary already plays at that instant
    (within ``NOTE_OVERRIDE_MATCH_S``) is dropped — the primary's wins;
    sustains are trimmed again, since a note of one track can now ring into
    the next note of the other on the same string. Both come from one file,
    so they share the bars: the longer beat grid is kept (an overfull last
    bar may reach further on one track)."""
    starts = bar_starts(primary.tempo_map if primary.tempo_map.beats else extra.tempo_map)
    played = {bar_of(starts, n.time) for n in primary.notes}
    wanted = merge.bars if merge is not None else None
    only_empty = merge is not None and merge.only_empty
    by_string: dict[int, list[float]] = {}
    for n in primary.notes:
        by_string.setdefault(n.string, []).append(n.time)
    kept, dropped, outside = [], 0, 0
    for n in extra.notes:
        bar = bar_of(starts, n.time)
        if (wanted is not None and bar not in wanted) or (only_empty and bar in played):
            outside += 1
            continue
        if any(abs(t - n.time) <= NOTE_OVERRIDE_MATCH_S for t in by_string.get(n.string, ())):
            dropped += 1
            continue
        kept.append(n)
    notes = apply_sustain_gap(sorted([*primary.notes, *kept], key=lambda n: (n.time, n.string)))
    grid = max((primary.tempo_map, extra.tempo_map),
               key=lambda m: m.beats[-1].time if m.beats else 0.0)
    return replace(primary, notes=notes, tempo_map=grid), dropped, outside


@dataclass(frozen=True)
class GpJobSpec:
    gp_path: Path
    audio_source: str
    # Each arrangement is an OPTIONAL, independently-assigned slot: the user maps a
    # GP track to it (or leaves it empty). Nothing is auto-generated — the song
    # gets exactly the arrangements assigned here. When ALL are empty, tracks are
    # auto-picked as a convenience (lead+rhythm, or a lone track → Combined).
    lead_track: int | None = None
    rhythm_track: int | None = None
    combo_track: int | None = None
    # Optional SECOND Lead/Rhythm charts from other GP tracks — produced as
    # non-representative "Alternate" arrangements the player can pick in game.
    alt_lead_track: int | None = None
    alt_rhythm_track: int | None = None
    # A 4/5-string bass track → the Bass arrangement (folded onto four strings).
    bass_track: int | None = None
    offset_s: float = 0.0  # second in the recording where the song's first note is heard
    # Extra silence (seconds) prepended at the very start, on top of the
    # automatic MIN_LEAD_S lead-in — user-controlled "intro silence" that pushes
    # the whole bundle (audio + notes + lyrics) later together. 0 = none.
    lead_in_s: float = 0.0
    # Where the song ends, in seconds of the recording file ("Fim da música").
    # None = the recording's end. The game stops at the song's length, which
    # used to be the last note + 1 s — a chart that rests through the outro cut
    # the rest of the recording (GitHub issue #10). Never before the last note.
    song_end_s: float | None = None
    # Multiplicative stretch (>1) / compression (<1) of the whole musical
    # timeline, applied at parse time around the song's start — corrects a
    # constant GP-vs-recording tempo mismatch (the linear part of sync drift)
    # in one move, before any sync_anchor_stages fine-tuning. Used as the
    # default for arrangements without an explicit arrangement_sync override.
    tempo_scale: float = 1.0
    lrc_text: str | None = None
    tone_base: str | None = None
    tone_names: list[str] = field(default_factory=list)
    tone_changes: list[ToneChange] = field(default_factory=list)
    # Full gear definitions for the referenced tones (built in the tone editor).
    # When present they are serialized into the .rs2dlc so the tones work in-game;
    # tone_base/tone_names reference these by key.
    tones: list[Tone] = field(default_factory=list)
    # Manual drift-correction rounds. Each round is a list of (chart_time_s,
    # corrected_time_s) anchor pairs, expressed in the timeline produced by the
    # *previous* round (i.e. as shown in the tab viewer at the time the user
    # drew them) — round 0 is in the raw post-offset_s timeline. Rounds are
    # applied in order via piecewise-linear stretch/compress, so corrections
    # made in separate sessions (after reloading a completed job) compose
    # correctly instead of overwriting each other. Default for arrangements
    # without an explicit arrangement_sync override. A stage may also be a
    # BarEdit (a bar or beat inserted/removed), applied in its place in that
    # order, so the rounds after it are in the timeline it left.
    sync_anchor_stages: list[SyncStage] = field(default_factory=list)
    # Per-arrangement tempo + drift overrides, keyed by ArrangementKind.value
    # ("Lead"/"Rhythm"/"Combined"). An arrangement absent here falls back to the
    # job-level tempo_scale / sync_anchor_stages above.
    arrangement_sync: dict[str, ArrangementSync] = field(default_factory=dict)
    # Per-arrangement tone setups, keyed like arrangement_sync. An arrangement
    # absent here uses the song-level tone_base / tone_names / tone_changes.
    arrangement_tones: dict[str, ArrangementTones] = field(default_factory=dict)
    # Where each bar starts in the recording, from an external source — today
    # Songsterr's human-marked per-measure video timestamps. When set, the
    # parser re-times the score onto them (relative to bar 1, so offset_s keeps
    # its meaning) before tempo_scale and the anchor stages, which then only
    # correct whatever those times got wrong. Empty = the file's own timing.
    bar_times: tuple[float, ...] = ()
    # Move the bar times that sit off between their neighbours back where the
    # tab's tempo puts them (``sync_map.smooth_bar_times``) — GitHub issue #26,
    # a Songsterr video's marks jittering by 0.1-0.3 s. Off by default.
    smooth_bar_times: bool = False
    # When False, the mute/attack techniques (palm mute, slap, pop, tap) are
    # stripped from every note so they import as plain notes. These are the
    # techniques that change the Rocksmith note sprite (the palm-mute chevron
    # looks like pop/slap "wings"); some GP files mark them where the user wants
    # clean notes, so this is an opt-out.
    import_mute_techniques: bool = True
    # Edited per-word lyrics from the in-app lyrics editor (recording-clock
    # times, before pad_start_s). Takes precedence over lrc_text and GP-embedded
    # lyrics when present.
    lyrics_events: list[VocalEvent] | None = None
    # Optional cover-art image (jpg/png), copied into the bundle and recorded
    # in rockforge_project.json; see Packager.package's cover_art parameter.
    cover_art: Path | None = None
    # When False, the native PSARC's SNG is built with a single full-chart level
    # (no Dynamic Difficulty) — a safety valve for songs where DD misbehaves.
    dynamic_difficulty: bool = True
    # Chords played apart that the tab does not let ring are built as arpeggios
    # too; False keeps only those with let ring.
    broken_chords: bool = True
    # Per-arrangement tuning override, keyed by ArrangementKind.value → the six
    # MIDI pitches (low to high; four for the Bass). An arrangement absent here
    # keeps the tuning read from its GP track. Lets the user re-tune an
    # arrangement in the song settings without touching the GP file.
    tuning_overrides: dict[str, tuple[int, ...]] = field(default_factory=dict)
    # How far the recording sits from A440, in cents — the same for every chart,
    # since they share one recording. Guitar Pro files carry no such value, so
    # without this every chart said 0; the game's tuner then asked for A440 on a
    # recording that is not there. None keeps what the parser read.
    cent_offset: float | None = None
    # The Bass chart's reference pitch (``BASS_REFERENCES``): "auto" writes it
    # an octave up at 220 Hz only below BASS_LOW_TUNING_LIMIT (DLC Builder's
    # rule); "a220" always does — what bass players in a low tuning use so the
    # game registers their notes; "a440" never does.
    bass_reference: str = "auto"
    # In-app section-editor overrides (bundle-clock times, like tone_changes —
    # no per-arrangement warp applied). When set (even to an empty list),
    # REPLACES the GP-parsed section markers for EVERY arrangement; None keeps
    # each arrangement's own GP-authored sections untouched.
    section_overrides: list[Section] | None = None
    # In-app note-editor edits, keyed by ArrangementKind.value — unlike
    # tone_changes/section_overrides these are genuinely per-arrangement (Lead
    # and Rhythm have entirely different note content), so each kind's list is
    # independent; an arrangement absent here (or with an empty list) is
    # completely unaffected. Applied AFTER parsing/warp/mute-stripping, so the
    # user always edits the FINAL note set, and a manual edit is never
    # silently stripped by import_mute_techniques=False.
    note_overrides: dict[str, list[NoteOverride]] = field(default_factory=dict)
    # The FHP editor's fret-hand positions, keyed by ArrangementKind.value.
    # Bundle-clock times, like note_overrides (placed on the built score; the
    # viewer carries them through any pending sync change before sending). A
    # chart absent here gets the automatic FHPs; a list is ALL its FHPs.
    hand_positions: dict[str, list[HandPosition]] = field(default_factory=dict)
    # A second GP track whose notes are folded into a chart, keyed by
    # ArrangementKind.value → which track and which of its bars: for a part
    # split across two tracks (Songsterr often splits one guitarist into "Lead"
    # and "Rhythm"), or to fill a chart's empty bars with another track's.
    merge_tracks: dict[str, TrackMerge] = field(default_factory=dict)

    def tones_for(self, kind: ArrangementKind) -> ArrangementTones:
        """This arrangement's tone setup, else the song-level one."""
        own = self.arrangement_tones.get(kind.value)
        if own is not None:
            return own
        return ArrangementTones(
            tone_base=self.tone_base, tone_names=list(self.tone_names),
            tone_changes=list(self.tone_changes),
        )

    def sync_for(self, kind: ArrangementKind) -> ArrangementSync:
        """Resolve the tempo/drift overrides for one arrangement, falling back
        to the job-level defaults when no per-arrangement entry exists."""
        override = self.arrangement_sync.get(kind.value)
        if override is not None:
            return override
        return ArrangementSync(
            tempo_scale=self.tempo_scale, sync_anchor_stages=self.sync_anchor_stages
        )



# Techniques that alter the in-game note sprite (chevron/"wings"); dropped when
# import_mute_techniques is False.
_MUTE_TECHNIQUES = frozenset(
    {Technique.PALM_MUTE, Technique.SLAP, Technique.POP, Technique.TAP}
)


# The viewer reads the chart's times from the built XML, to the millisecond, so a
# correction placed on the first (or last) beat may sit a hair past the real one.
_WARP_EDGE_S = 0.001


def _build_time_warp(anchors: list[tuple[float, float]]) -> Callable[[float], float]:
    """Piecewise-linear remap built from (chart_time, corrected_time) points.

    A single anchor is a uniform shift applied everywhere (e.g. "the whole
    song's lead-in is off by X"). With two or more anchors (an excerpt drag),
    notes outside the anchor range are left untouched (identity) — only the
    excerpt between the first and last anchor is rigidly shifted/stretched;
    notes before/after it keep their original position. One within
    ``_WARP_EDGE_S`` of either end is on it.
    """
    if not anchors:
        return lambda t: t
    pts = sorted(anchors, key=lambda p: p[0])

    def warp(t: float) -> float:
        if len(pts) == 1:
            x0, y0 = pts[0]
            return t + (y0 - x0)
        if t < pts[0][0] - _WARP_EDGE_S or t > pts[-1][0] + _WARP_EDGE_S:
            return t
        inside = min(max(t, pts[0][0]), pts[-1][0])
        (x0, y0), (x1, y1) = next(
            (a, b) for a, b in zip(pts, pts[1:], strict=False) if a[0] <= inside <= b[0]
        )
        if x1 == x0:
            return t + (y0 - x0)
        return y0 + (y1 - y0) * (t - x0) / (x1 - x0)

    return warp


# The song never ends before the last note has rung this long.
SONG_TAIL_S = 1.0


def _audio_length(path: Path) -> float | None:
    """Seconds of the normalized recording (a WAV, already padded to the bundle
    clock), or None when it cannot be read — the song then ends after its last
    note, as it always did."""
    try:
        with wave.open(str(path), "rb") as w:
            rate = w.getframerate()
            return w.getnframes() / rate if rate > 0 else None
    except (OSError, EOFError, wave.Error):
        return None


def _song_length(
    content_end: float,
    audio_end: float | None,
    song_end_s: float | None,
    pad_start_s: float,
    warnings: list[str],
) -> float:
    """Where the game stops the song, in the bundle clock: the recording's end
    (or the user's own end point), never before the last note's tail."""
    floor = content_end + SONG_TAIL_S
    if song_end_s is None:
        return max(floor, audio_end) if audio_end is not None else floor
    end = song_end_s + pad_start_s
    if audio_end is not None and end > audio_end:
        warnings.append(
            f"the song end ({song_end_s:.3f}s) is after the recording ends — "
            "it ends with the recording"
        )
        end = audio_end
    if end < floor:
        warnings.append(
            f"the song end ({song_end_s:.3f}s) is before the last note — "
            f"it ends {SONG_TAIL_S:g}s after the last note instead"
        )
        end = floor
    return end


# What is kept per chart, keyed by the chart's built name (GpJobSpec fields;
# the job's params use the same names, plus "marked_attacks").
PER_CHART_FIELDS = (
    "note_overrides", "hand_positions", "arrangement_sync", "arrangement_tones",
    "tuning_overrides", "merge_tracks",
)


def lead_chart_rename(
    built: set[ArrangementKind], combo_track: int | None,
) -> tuple[str, str] | None:
    """``(old, new)`` when the Lead track's chart has a name other than the one
    its edits may be kept under: it is built as Lead beside a Rhythm and as
    Combined alone (the lone-Lead rule), so adding or removing the Rhythm
    renames it. None when nothing can have been renamed."""
    lead, combined = ArrangementKind.LEAD.value, ArrangementKind.COMBINED.value
    if ArrangementKind.LEAD in built and ArrangementKind.COMBINED not in built:
        return combined, lead
    if (ArrangementKind.COMBINED in built and ArrangementKind.LEAD not in built
            and combo_track is None):
        return lead, combined
    return None


def carry_chart_edits(
    fields: Mapping[str, object], old: str, new: str,
) -> dict[str, dict[str, object]]:
    """The per-chart dicts of ``fields`` whose entry under ``old`` moves to
    ``new`` (only those, and only where ``new`` has none of its own)."""
    out: dict[str, dict[str, object]] = {}
    for name, data in fields.items():
        if isinstance(data, Mapping) and old in data and new not in data:
            out[name] = {**{k: v for k, v in data.items() if k != old}, new: data[old]}
    return out


def _follow_the_lead_chart(
    spec: GpJobSpec, rename: tuple[str, str] | None, warnings: list[str],
) -> GpJobSpec:
    """Every edit kept under the chart's old name (notes, sync, FHPs, tones,
    tuning, merge) stopped applying when the Rhythm was added or removed,
    without a word (BUG-0376): carry them over to its new name."""
    if rename is None:
        return spec
    old, new = rename
    changes = carry_chart_edits({n: getattr(spec, n) for n in PER_CHART_FIELDS}, old, new)
    if not changes:
        return spec
    warnings.append(
        f"{new}: the edits kept for this track as {old} ({', '.join(changes)}) were "
        f"carried over — the chart is now built as {new}"
    )
    return replace(spec, **changes)  # type: ignore[arg-type]


def _check_anchor_order(anchors: list[tuple[float, float]]) -> None:
    """Reject a round of sync anchors whose corrected times contradict their
    chart-time order (e.g. a later note anchored to an earlier recording instant
    than an earlier note) — such a pair makes ``_build_time_warp`` fold back on
    itself, warping the beat grid out of chronological order and crashing deep
    inside ``TempoMap`` with no clue which correction caused it. Two clicks of
    "Mover seguintes" that both touch the arrangement's last note (each anchoring
    it at a different moment) are the usual way to create this by accident.

    Also rejects two anchors sharing the EXACT SAME chart time but anchored to
    different recording instants: the strict ``x1 > x0`` comparison below skips
    a tied pair entirely, so that contradiction previously passed validation
    unnoticed and ``_build_time_warp`` silently picked whichever of the two
    matched first in its scan — exactly the "warped into nonsense" outcome this
    check exists to prevent.
    """
    pts = sorted(anchors, key=lambda p: p[0])
    for (x0, y0), (x1, y1) in zip(pts, pts[1:], strict=False):
        if x1 == x0:
            if y1 != y0:
                raise IngestionError(
                    "sync corrections conflict: two corrections both anchor "
                    f"chart time {x0:.2f}s, but to different recording instants "
                    f"({y0:.2f}s and {y1:.2f}s). Remove or adjust one of "
                    "these corrections (check the pending anchors list)."
                )
            continue
        if y1 <= y0:  # equal too: everything between would collapse onto one instant
            raise IngestionError(
                "sync corrections conflict: the point at "
                f"{x1:.2f}s (chart time) is anchored to {y1:.2f}s, which is not AFTER "
                f"the point at {x0:.2f}s anchored to {y0:.2f}s — later chart time "
                "cannot land earlier in the recording. Remove or adjust one of "
                "these corrections (check the pending anchors list)."
            )


def _refuse_empty_charts(
    gp_path: Path, tracks: list[tuple[ArrangementKind, int]],
    parsed: dict[ArrangementKind, ParsedGpTrack],
) -> None:
    """A chart with no notes left cannot be built: say which one and which GP
    track it came from, instead of the bare "arrangement has no notes" the
    arrangement's own validation raises later (issue #7 — a script driving the
    API could not tell which of its tracks was the empty one)."""
    empty = [(kind, idx) for kind, idx in tracks if kind in parsed and not parsed[kind].notes]
    if not empty:
        return
    try:
        names = {t.index: t.name for t in inspect_gp(gp_path).tracks}
    except Exception:  # noqa: BLE001 — the name is a courtesy, the error is the point
        names = {}
    charts = "; ".join(
        f"{kind.value} (GP track {idx + 1}"
        + (f' "{names[idx]}"' if names.get(idx) else "")
        + ")"
        for kind, idx in empty
    )
    raise IngestionError(
        f"no notes to chart for {charts}: the GP track has no notes (a vocal, percussion "
        "or empty track?). Pick another track for that arrangement, or merge one in "
        "(merge_tracks)."
    )


def _strip_mute_techniques(p: ParsedGpTrack) -> ParsedGpTrack:
    """Return a copy of the track with palm mute / slap / pop / tap removed."""
    notes = [
        replace(n, techniques=frozenset(n.techniques - _MUTE_TECHNIQUES))
        if n.techniques & _MUTE_TECHNIQUES else n
        for n in p.notes
    ]
    return replace(p, notes=notes)


def _warp_parsed_track(p: ParsedGpTrack, warp: Callable[[float], float]) -> ParsedGpTrack:
    """Apply a time remap to every timestamp of a parsed track (notes, beats, sections, lyrics).

    A sync correction can locally stretch the timeline (a chart interval mapped
    to a wider corrected interval): a note's warped sustain scales by that same
    local factor, which can re-inflate — or even exceed — a sustain that
    ``apply_sustain_gap`` already trimmed to a small gap at parse time (the
    "tall sustain pillars"/fused chord boxes bug, first fixed for the un-warped
    timeline in 4147d89). Re-applying the gap AFTER warping restores the
    invariant regardless of what the correction did to the local tempo.
    """
    from rockforge.domain.music import Beat, TempoMap

    # replace(), not a fresh TabNote: rebuilding it field by field silently
    # dropped every field it did not list (bend curves, fingering, pick
    # direction, unpitched slide-outs) the moment a song had a sync correction.
    notes = apply_sustain_gap([
        replace(
            n,
            time=warp(n.time),
            sustain=max(0.0, warp(n.time + n.sustain) - warp(n.time)),
        )
        for n in p.notes
    ])
    beats = tuple(Beat(time=warp(b.time), measure=b.measure) for b in p.tempo_map.beats)
    # The warp is identity outside its anchors, so anchors with no point at the
    # chart's ends can push the grid back across the unmoved part — say which
    # bar instead of TempoMap's bare "beats must be in chronological order".
    for i in range(1, len(beats)):
        if beats[i].time <= beats[i - 1].time:
            raise IngestionError(
                f"a sync correction moves the beat at {p.tempo_map.beats[i].time:.2f}s "
                f"(chart time) to {beats[i].time:.2f}s, not after the one before it "
                f"({beats[i - 1].time:.2f}s): the chart would run backwards there. "
                "Remove or adjust the correction near that point (check the pending "
                "anchors list)."
            )
    sections = [GpSection(name=s.name, start_time=warp(s.start_time)) for s in p.sections]
    lyrics = [type(line)(time=warp(line.time), text=line.text) for line in p.lyrics]
    lyric_notes = (
        tuple(replace(n, time=warp(n.time), end=warp(n.end)) for n in p.lyric_notes)
        if p.lyric_notes is not None
        else None
    )
    return replace(
        p,
        notes=notes,
        tempo_map=TempoMap(
            beats=beats,
            average_bpm=p.tempo_map.average_bpm,
            beats_per_measure=p.tempo_map.beats_per_measure,
        ),
        sections=sections,
        lyrics=lyrics,
        lyric_notes=lyric_notes,
    )


def _apply_bar_edit(
    p: ParsedGpTrack, edit: BarEdit, chart: str, warnings: list[str],
) -> ParsedGpTrack:
    """A bar or beat inserted into the chart's grid, or taken out with its
    notes; everything after it moves by exactly that length (``edit_grid``)."""
    from rockforge.domain.music import TempoMap

    try:
        grid, steps = edit_grid(p.tempo_map.beats, edit)
    except ValueError as exc:
        raise IngestionError(
            f"{chart}: cannot apply \"{edit.describe()}\" — {exc}. Go back to the "
            "previous version, or create the project again."
        ) from exc
    notes, lyric_notes = list(p.notes), p.lyric_notes
    sections, lyrics = list(p.sections), list(p.lyrics)
    dropped = 0
    for step in steps:
        kept = [n for n in notes if not step.drops(n.time)]
        dropped += len(notes) - len(kept)
        notes = [
            replace(n, time=step.at(n.time),
                    sustain=max(0.0, step.end(n.time + n.sustain) - step.at(n.time)))
            for n in kept
        ]
        if lyric_notes is not None:
            lyric_notes = tuple(
                replace(n, time=step.at(n.time), end=max(step.at(n.time), step.end(n.end)))
                for n in lyric_notes if not step.drops(n.time)
            )
        sections = [GpSection(name=s.name, start_time=step.at(s.start_time)) for s in sections]
        lyrics = [type(line)(time=step.at(line.time), text=line.text) for line in lyrics]
    # A removed bar can bring two sections to one instant: the later one, which
    # the music after it belongs to, stays.
    sections = [s for i, s in enumerate(sections)
                if i + 1 == len(sections) or sections[i + 1].start_time - s.start_time > 1e-6]
    warnings.append(
        f"{chart}: {edit.describe()}"
        + (f" ({dropped} note(s) in it removed)" if dropped else "")
    )
    return replace(
        p,
        notes=apply_sustain_gap(notes),
        tempo_map=TempoMap(
            beats=tuple(grid), average_bpm=p.tempo_map.average_bpm,
            beats_per_measure=p.tempo_map.beats_per_measure,
        ),
        sections=sections,
        lyrics=lyrics,
        lyric_notes=lyric_notes,
    )


def auto_pick_tracks(gp_path: Path) -> tuple[int | None, int | None]:
    """Heuristic track selection by name when the user does not choose.

    Returns (lead, rhythm); falls back to the first 6-string non-percussion
    track as a combined arrangement (rhythm slot left None).
    """
    info = inspect_gp(gp_path)
    eligible = [t for t in info.tracks if not t.is_percussion and t.string_count == 6]
    if not eligible:
        return None, None
    lead = next((t.index for t in eligible if "lead" in t.name.lower()), None)
    # never the Lead's track again: "Lead/Rhythm Guitar" would fill both slots
    # and the build refuses two charts on one track
    rhythm = next((t.index for t in eligible
                   if "rhythm" in t.name.lower() and t.index != lead), None)
    if lead is None and rhythm is None:
        return eligible[0].index, None
    return lead, rhythm


def auto_pick_bass(gp_path: Path) -> int | None:
    """The bass track when the user does not choose: a 4/5-string track named
    "bass", else the only 4/5-string track (none when there are several)."""
    eligible = [
        t for t in inspect_gp(gp_path).tracks
        if not t.is_percussion and t.string_count in (4, 5)
    ]
    named = next((t.index for t in eligible if "bass" in t.name.lower()), None)
    if named is not None:
        return named
    return eligible[0].index if len(eligible) == 1 else None


@dataclass
class GenerateFromGpUseCase:
    ingestor: AudioIngestor
    normalizer: AudioNormalizer
    packager: Packager

    @staticmethod
    def _merge_into(
        spec: GpJobSpec, kind: ArrangementKind, p: ParsedGpTrack, merge: TrackMerge,
        score_shift: float, tempo_scale: float, warnings: list[str],
    ) -> ParsedGpTrack:
        """``p`` with the notes of GP track ``merge.track`` folded in (only in the
        bars chosen), or ``p`` as it was — saying why — when that track cannot
        share its frets (another tuning, capo or instrument)."""
        extra_idx = merge.track
        try:
            extra = parse_gp_track(
                spec.gp_path, extra_idx, score_shift, tempo_scale, spec.bar_times or None,
                bass=kind.is_bass, smooth=spec.smooth_bar_times,
            )
        except (IngestionError, IndexError, ValueError) as exc:
            warnings.append(f"{kind.value}: track {extra_idx + 1} was not merged ({exc})")
            return p
        if extra.tuning.midi != p.tuning.midi or extra.capo != p.capo:
            warnings.append(
                f"{kind.value}: track {extra_idx + 1} was not merged — its tuning or capo "
                "differs, so the same fret would sound another note"
            )
            return p
        merged, dropped, outside = merge_parsed_tracks(p, extra, merge)
        added = len(merged.notes) - len(p.notes)
        msg = f"{kind.value}: {added} note(s) of track {extra_idx + 1} merged into the chart"
        if merge.bars is not None or merge.only_empty:
            where = "the chosen bars" if merge.bars is not None else "the bars it leaves empty"
            if merge.bars is not None and merge.only_empty:
                where = "the chosen bars it leaves empty"
            msg += f", from {where} ({outside} of its notes elsewhere left out)"
        if dropped:
            msg += (f"; {dropped} left out where this chart already plays that string "
                    "at the same moment")
        warnings.append(msg)
        return merged

    def run(
        self,
        spec: GpJobSpec,
        metadata: SongMetadata,
        workdir: Path,
        on_stage: Callable[[str], None] | None = None,
    ) -> PipelineResult:
        def stage(name: str) -> None:
            if on_stage is not None:
                on_stage(name)

        if spec.offset_s < MIN_OFFSET_S:
            raise IngestionError(
                f"sync offset must be >= {MIN_OFFSET_S:g} s — it is the second in the "
                "recording where bar 1 starts (negative: before the recording starts)"
            )

        warnings: list[str] = []
        # Place the first note at the recording's music start (offset_s); pad only
        # the shortfall up to MIN_LEAD_S so the count-in phrase always has room.
        # The score shifts by the full content time; the audio (and thus an LRC
        # synced to it) shifts only by what silence we actually prepend.
        pad_start_s = recording_pad(spec.offset_s, spec.lead_in_s)
        score_shift = spec.offset_s + pad_start_s  # max(offset_s, MIN_LEAD_S) + lead_in_s

        stage("ingest")
        raw = self.ingestor.fetch(spec.audio_source, workdir)
        stage("normalize")
        normalized = self.normalizer.normalize(raw, workdir, pad_start_s=pad_start_s)

        stage("parse_gp")
        # Explicit per-arrangement track assignment: each slot the user filled maps
        # its track to that arrangement kind, verbatim. Combo is a first-class slot,
        # not derived. Only when NOTHING is assigned do we auto-pick a sensible
        # default (lead+rhythm, or a lone track → Combined).
        slots: list[tuple[ArrangementKind, int | None]] = [
            (ArrangementKind.LEAD, spec.lead_track),
            (ArrangementKind.RHYTHM, spec.rhythm_track),
            (ArrangementKind.COMBINED, spec.combo_track),
            (ArrangementKind.ALTERNATE_LEAD, spec.alt_lead_track),
            (ArrangementKind.ALTERNATE_RHYTHM, spec.alt_rhythm_track),
            (ArrangementKind.BASS, spec.bass_track),
        ]
        if all(idx is None for _, idx in slots):
            lead_idx, rhythm_idx = auto_pick_tracks(spec.gp_path)
            bass_idx = auto_pick_bass(spec.gp_path)
            if lead_idx is None and rhythm_idx is None and bass_idx is None:
                raise IngestionError("no eligible guitar or bass track found in the GP file")
            warnings.append(
                "tracks auto-selected by name heuristic — confirm they are the right ones"
            )
            slots = [
                (ArrangementKind.LEAD, lead_idx),
                (ArrangementKind.RHYTHM, rhythm_idx),
                (ArrangementKind.BASS, bass_idx),
            ]

        tracks: list[tuple[ArrangementKind, int]] = [
            (kind, idx) for kind, idx in slots if idx is not None
        ]
        # A lone Lead (no other guitar chart assigned — a Bass beside it does not
        # count) is a single all-in-one chart → Combined, the conventional
        # single-arrangement choice.
        guitars = [i for i, (kind, _) in enumerate(tracks) if not kind.is_bass]
        if len(guitars) == 1 and tracks[guitars[0]][0] is ArrangementKind.LEAD:
            tracks[guitars[0]] = (ArrangementKind.COMBINED, tracks[guitars[0]][1])
        chosen = [idx for _, idx in tracks]
        if len(chosen) != len(set(chosen)):
            raise IngestionError("each arrangement must use a different GP track")
        rename = lead_chart_rename({kind for kind, _ in tracks}, spec.combo_track)
        spec = _follow_the_lead_chart(spec, rename, warnings)

        # Each arrangement is parsed and drift-corrected independently with its
        # own tempo_scale / sync_anchor_stages, so corrections never leak
        # between charts. The offset (and thus the shared audio lead-in) is
        # common to all of them.
        parsed: dict[ArrangementKind, ParsedGpTrack] = {}
        for kind, idx in tracks:
            sync = spec.sync_for(kind)
            p = parse_gp_track(
                spec.gp_path, idx, score_shift, sync.tempo_scale, spec.bar_times or None,
                bass=kind.is_bass, smooth=spec.smooth_bar_times,
            )
            warnings.extend(f"{kind.value}: {w}" for w in p.warnings)
            merge = spec.merge_tracks.get(kind.value)
            if merge is None and kind is ArrangementKind.COMBINED and spec.combo_track is None:
                merge = spec.merge_tracks.get(ArrangementKind.LEAD.value)  # a lone Lead
            if merge is not None and merge.track != idx:
                p = self._merge_into(spec, kind, p, merge, score_shift, sync.tempo_scale,
                                     warnings)
            for stage_anchors in sync.sync_anchor_stages:
                if isinstance(stage_anchors, BarEdit):
                    p = _apply_bar_edit(p, stage_anchors, kind.value, warnings)
                    continue
                if not stage_anchors:
                    continue
                _check_anchor_order(stage_anchors)
                p = _warp_parsed_track(p, _build_time_warp(stage_anchors))
            parsed[kind] = p

            if sync.tempo_scale != 1.0:
                warnings.append(
                    f"{kind.value}: tempo scaled by {sync.tempo_scale:.3f}× "
                    f"({1.0 / sync.tempo_scale:.1%} of the GP tempo) to match the recording"
                )
            rounds_only = [s for s in sync.sync_anchor_stages if not isinstance(s, BarEdit)]
            points = sum(len(s) for s in rounds_only)
            if points:
                rounds = sum(1 for s in rounds_only if s)
                warnings.append(
                    f"{kind.value}: {points} manual drift-correction point(s) across "
                    f"{rounds} round(s) applied to the chart"
                )

        if not spec.import_mute_techniques:
            stripped = sum(
                1 for p in parsed.values() for n in p.notes if n.techniques & _MUTE_TECHNIQUES
            )
            parsed = {kind: _strip_mute_techniques(p) for kind, p in parsed.items()}
            if stripped:
                warnings.append(
                    f"palm mute / slap / pop / tap removed from {stripped} note(s) on request "
                    "(imported as plain notes)"
                )

        for kind_value, note_ov in spec.note_overrides.items():
            match = next((k for k in parsed if k.value == kind_value), None)
            if match is None or not note_ov:
                continue
            p = parsed[match]
            parsed[match] = replace(p, notes=_apply_note_overrides(p.notes, note_ov))
            warnings.append(
                f"{kind_value}: {len(note_ov)} manual note edit(s) from the in-app editor applied"
            )

        # Last, after every move a note can make (sync rounds, edits): a link
        # whose pair was separated, re-fretted or re-timed is cleared, and a
        # surviving one ends exactly where its next note starts.
        parsed = {kind: replace(p, notes=resolve_links(p.notes)) for kind, p in parsed.items()}
        _refuse_empty_charts(spec.gp_path, tracks, parsed)

        stage("build_arrangements")
        # The chart the GP lyrics fall back to (when the file names no vocal
        # track): the first guitar chart, the Bass only when it is alone — the
        # viewer's lyricRefArr follows the same order.
        first = next(
            (p for k, p in parsed.items() if not k.is_bass), next(iter(parsed.values()))
        )
        content_end = max(
            max((n.time + n.sustain for n in p.notes), default=0.0) for p in parsed.values()
        )
        song_length = _song_length(
            content_end, _audio_length(normalized), spec.song_end_s, pad_start_s, warnings
        )
        metadata = SongMetadata(
            title=metadata.title,
            artist=metadata.artist,
            album=metadata.album,
            year=metadata.year,
            song_length=song_length,
        )
        confidence = {
            "notes": ConfidenceLabel.MEASURED,  # exact from the authored GP file
            "sync_offset": ConfidenceLabel.HEURISTIC,  # manual user offset
            "lyrics": ConfidenceLabel.HEURISTIC if not spec.lrc_text else ConfidenceLabel.MEASURED,
        }
        def _tuning_for(kind: ArrangementKind, parsed_tuning: Tuning) -> Tuning:
            override = spec.tuning_overrides.get(kind.value)
            cents = parsed_tuning.cent_offset if spec.cent_offset is None else spec.cent_offset
            if kind.is_bass:
                tuning = (
                    Tuning.for_bass(override, cents) if override is not None and len(override) == 4
                    else replace(parsed_tuning, cent_offset=cents)
                )
                low = tuning.needs_low_tuning_fix()
                if spec.bass_reference == "a220" and not tuning.low_tuning_fixed:
                    warnings.append(
                        f"{kind.value}: written an octave up at 220 Hz (A220), as chosen — "
                        "tune the bass's reference to A220 in the game"
                    )
                    tuning = tuning.with_low_tuning_fix()
                elif spec.bass_reference == "a440" and low:
                    warnings.append(
                        f"{kind.value}: tuning below {BASS_LOW_TUNING_LIMIT} semitones kept at "
                        "A440, as chosen — the game may not detect its lowest notes"
                    )
                elif spec.bass_reference == "auto" and low:
                    # DLC Builder's I41: the game does not detect a bass's notes
                    # in a tuning this low unless written an octave up at 220 Hz.
                    warnings.append(
                        f"{kind.value}: tuning below {BASS_LOW_TUNING_LIMIT} semitones — written "
                        "an octave up at 220 Hz (DLC Builder's low-tuning fix) so the game "
                        "detects its notes"
                    )
                    tuning = tuning.with_low_tuning_fix()
                return tuning
            midi = override if override is not None and len(override) == 6 else parsed_tuning.midi
            return Tuning(midi=midi, cent_offset=cents)

        # Section-editor overrides replace the GP-parsed markers identically for
        # EVERY arrangement (job-level, like tone_changes — no per-arrangement
        # warp applied to the override times, which are already in bundle
        # clock). None keeps each arrangement's own GP-authored sections.
        # Sorted by time; the NUMBER is assigned downstream by
        # domain.number_sections (per name, 1-based) in both the XML writer and
        # the SNG builder, so it is left at the default here rather than being
        # set by position — which numbered the first Solo "2" just because an
        # Intro preceded it.
        override_sections = (
            [
                Section(name=s.name, start_time=s.start_time)
                for s in sorted(spec.section_overrides, key=lambda s: s.start_time)
            ]
            if spec.section_overrides is not None
            else None
        )

        def _sections_for(p: ParsedGpTrack) -> list[Section]:
            if override_sections is not None:
                return override_sections
            # Same as above: the number is assigned per name downstream.
            return [Section(name=s.name, start_time=s.start_time) for s in p.sections]

        def _tone_setup(kind: ArrangementKind) -> tuple[ArrangementTones, list[Tone]]:
            setup = spec.tones_for(kind)
            tones = list(spec.tones)
            if not tones:
                return setup, tones
            # The song's set holds the guitar's tones and the bass's alike (the
            # detection offers both). A chart takes only its own instrument's
            # (GitHub issue #9: a guitar amp on the bass; BUG-0377: a bass amp
            # as the guitar's base once only a bass preset had been "used").
            fits = [t for t in tones if is_bass_tone(t) == kind.is_bass]
            if kind.value in spec.arrangement_tones:
                if not (setup.tone_base or setup.tone_names or setup.tone_changes):
                    # A set of its own that names nothing is the standard tone, not
                    # the project's first: that one was made for another chart.
                    return setup, []
                # Its own set may name any tone; with no base named the game
                # takes the first, so the chart's own instrument goes first.
                if setup.tone_base is None:
                    fit_ids = {id(t) for t in fits}
                    tones = fits + [t for t in tones if id(t) not in fit_ids]
                return setup, tones
            if len(fits) == len(tones):
                return setup, tones
            if kind.is_bass:
                warnings.append(
                    f"{kind.value}: the song's guitar tones are left to the guitar charts — "
                    + ("the bass uses the song's bass tones" if fits
                       else "the bass uses the default bass tone")
                )
            else:
                warnings.append(
                    f"{kind.value}: the song's bass tones are left to the bass chart — "
                    + ("this chart uses the song's guitar tones" if fits
                       else "this chart uses the default guitar tone")
                )
            keys = {t.key for t in fits}
            return ArrangementTones(
                tone_base=setup.tone_base if setup.tone_base in keys else None,
                tone_names=[n for n in setup.tone_names if n in keys],
                tone_changes=[c for c in setup.tone_changes if c.name in keys],
            ), fits

        tone_setups = {kind: _tone_setup(kind) for kind in parsed}
        grids = {kind: extend_grid_back(p.tempo_map) for kind, p in parsed.items()}
        for kind, p in parsed.items():
            if grids[kind] is not p.tempo_map and p.tempo_map.beats:
                warnings.append(
                    f"{kind.value}: bar 1 starts {p.tempo_map.beats[0].time:.1f}s into the "
                    "recording — beats were added before it so the game plays the intro "
                    "instead of starting there"
                )
        arrangements = [
            Arrangement(
                kind=kind,
                metadata=metadata,
                tuning=_tuning_for(kind, p.tuning),
                tempo_map=grids[kind],
                notes=p.notes,
                capo=p.capo,
                sections=_sections_for(p),
                stage_confidence=dict(confidence),
                tone_base=tone_setups[kind][0].tone_base,
                tone_names=list(tone_setups[kind][0].tone_names),
                tone_changes=list(tone_setups[kind][0].tone_changes),
                tones=tone_setups[kind][1],
                hand_positions=sorted(spec.hand_positions.get(kind.value) or []),
                broken_chords=spec.broken_chords,
            )
            for kind, p in parsed.items()
        ]
        for arr in arrangements:
            if not arr.hand_positions:
                continue
            outside = notes_outside(arr.hand_positions, [(n.time, n.fret) for n in arr.notes])
            warnings.append(
                f"{arr.kind.value}: {len(arr.hand_positions)} fret-hand position(s) from the "
                "FHP editor"
                + (f"; {len(outside)} note(s) outside their hand position (first at "
                   f"{outside[0]:.3f}s)" if outside else "")
            )

        stage("lyrics")
        vocals: list[VocalEvent] = []
        lyrics_from_gp = False
        if spec.lyrics_events:
            vocals = [
                VocalEvent(time=e.time + pad_start_s, length=e.length, lyric=e.lyric)
                for e in spec.lyrics_events
            ]
            warnings.append("lyrics from the in-app editor (per-word timing) used")
        elif spec.lrc_text:
            # Lyric timestamps (LRC or UltraStar TXT) are synced to the recording as
            # supplied, so they only move by the silence we actually prepended
            # (pad_start_s) — not by the full score shift, which also absorbs the
            # score's own zero offset.
            vocals = parse_lyrics(spec.lrc_text, pad_start_s)
            if not vocals:
                warnings.append("lyrics file contained no recognizable timestamped lines")
        elif first.lyrics:
            # GP lyrics carry per-syllable note alignment implicitly: each
            # syllable lands on the next note attack OF THE TRACK THEY ARE SUNG
            # ON (usually a vocal track). Distribute the text over those
            # (already warped + offset) attacks, as Guitar Pro does; the charted
            # guitar's notes are only the fallback when the file does not say.
            gp_lines = [(line.time, line.text) for line in first.lyrics]
            if first.lyric_notes:
                # The vocal line also says how long each syllable is sung and
                # where it breathes (its rests), which is where phrases end.
                sung = sorted(first.lyric_notes, key=lambda n: n.time)
                vocals = distribute_syllables(
                    gp_lines,
                    [n.time for n in sung],
                    ends=[n.end for n in sung],
                    rests_before=[n.rest_before for n in sung],
                )
                source = "the track they are written on"
            else:
                vocals = distribute_syllables(gp_lines, sorted({n.time for n in first.notes}))
                source = "this chart (the file does not say which track they are sung on)"
            lyrics_from_gp = True
            warnings.append(
                f"lyrics taken from the GP file, one syllable per note of {source} "
                "(melismas — one syllable held over several notes — are not "
                "modelled and may drift until the next line)"
            )

        if pad_start_s > 0.0:
            warnings.append(
                f"sync offset was {spec.offset_s:.2f}s; added {pad_start_s:.2f}s of silence to "
                f"reach the {MIN_LEAD_S:.0f}s minimum lead-in DLC Builder needs for the "
                f"count-in. The song's first note now plays at {score_shift:.2f}s — use the "
                f"visual sync tool if the chart and audio still drift."
            )

        vocals = enforce_max_line_words(vocals)  # cap long lyric lines in-game
        unshown = missing_chars(" ".join(
            [metadata.title, metadata.artist, metadata.album, *(v.lyric for v in vocals)]))
        if unshown:
            warnings.append(
                "the game's font cannot draw "
                + ", ".join(f"'{c}'" for c, _r in unshown)
                + " — in the .psarc they are written as "
                + ", ".join(f"'{r}'" for _c, r in unshown)
                + " (the name and the lyrics keep them here and in the DLC Builder files)"
            )

        stage("package")
        packaging = self.packager.package(
            arrangements,
            normalized,
            workdir / "bundle",
            vocals=vocals or None,
            cover_art=spec.cover_art,
            dynamic_difficulty=spec.dynamic_difficulty,
        )
        if packaging.wem_path is None and packaging.wem_error:
            warnings.append(
                "no .wem produced: Wwise was found but the conversion failed — "
                f"{packaging.wem_error}"
            )
        elif packaging.wem_path is None:
            warnings.append(
                "no .wem produced: no usable Wwise installation found "
                "(Settings → Software says what was found)"
            )
        if packaging.psarc_path is None:
            warnings.append(
                "no PSARC produced: final packing is delegated to DLC Builder "
                "(bundle is import-ready); configure ROCKFORGE_PSARC_PACKER_CMD to automate it"
            )
        # Surface GP-embedded lyrics to the editor/tab viewer in the recording
        # clock (un-padded): the build re-adds pad_start_s, so subtract it here
        # to round-trip correctly. Only when the lyrics actually came from the GP
        # file (not user-supplied LRC/editor rows, which the editor already has).
        gp_lyrics = (
            tuple(
                VocalEvent(time=max(0.0, v.time - pad_start_s), length=v.length, lyric=v.lyric)
                for v in vocals
            )
            if lyrics_from_gp
            else ()
        )
        vocal_melody = tuple(
            (max(0.0, n.time - pad_start_s), max(0.0, n.end - n.time), n.midi)
            for n in sorted(first.lyric_notes or (), key=lambda n: n.time)
        )
        return PipelineResult(
            packaging=packaging,
            note_counts={a.kind.value: len(a.notes) for a in arrangements},
            warnings=tuple(warnings),
            gp_lyrics=gp_lyrics,
            vocal_melody=vocal_melody,
            gp_has_lyrics=bool(first.lyrics),
            chart_rename=rename,
        )

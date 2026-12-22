"""The built charts as the viewer reads them: the GP file's tracks and every
arrangement's notes, bars, beats, sections, tuning and pending-edit state."""

from __future__ import annotations

import math
from pathlib import Path
from typing import cast

from fastapi import APIRouter, HTTPException
from pydantic import ValidationError

from rockforge.domain.bar_edits import BarEdit, bar_edit_from_stage, source_bars
from rockforge.domain.chords import arpeggio_spans, group_chords, name_chord
from rockforge.domain.music import BASS_STANDARD_MIDI, STANDARD_E_MIDI, TabNote, Technique
from rockforge.infrastructure.db.models import Job, JobStatus
from rockforge.infrastructure.rsxml.reader import chord_template_names, note_flags, section_elements
from rockforge.interfaces.api import app as api
from rockforge.interfaces.api.schemas import (
    ArpeggioOut,
    ArrangementNoteOut,
    ArrangementOut,
    BarOut,
    HandPositionOut,
    NoteOverrideIn,
    SectionOut,
)

router = APIRouter()


def _broken_chords(
    notes: list[ArrangementNoteOut], known: list[ArpeggioOut], open_midi: list[int], capo: int
) -> list[ArpeggioOut]:
    """The chords the chart plays one string at a time that the build does not
    mark (no let ring in the tab), so the viewer can show the shape under them."""
    groups = group_chords([
        TabNote(string=n.string, fret=n.fret, time=n.time, sustain=n.sustain,
                techniques=frozenset({Technique.FRET_MUTE} if "mute" in n.techniques else ()),
                slide_to_fret=n.slide_to if n.slide_to >= 0 else None)
        for n in notes
    ])
    # The stretches between the known ones: their notes are spoken for.
    stretches: list[list[list[TabNote]]] = [[]]
    for g in groups:
        if any(k.start - 1e-3 <= g[0].time < k.end for k in known):
            stretches.append([])
        else:
            stretches[-1].append(g)
    out: list[ArpeggioOut] = []
    for stretch in stretches:
        for first, _last, frets, end in arpeggio_spans(stretch, let_ring=False):
            start = stretch[first][0].time
            following = min((k.start for k in known if k.start > start), default=end)
            # An open string under a capo sounds at the capo.
            pitches = [open_midi[s] + (f or capo) for s, f in enumerate(frets) if f >= 0]
            out.append(ArpeggioOut(start=start, end=min(end, following), frets=list(frets),
                                   name=name_chord(pitches) or "", in_game=False))
    return out


@router.get("/jobs/{job_id}/gp-tracks")
def get_gp_tracks(job_id: str) -> dict[str, object]:
    """The GP file's tracks plus the current track→arrangement assignment and
    per-arrangement tuning, so the song settings can re-map them post-creation."""
    from rockforge.infrastructure.gpimport.parser import inspect_gp

    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        if job.source_type != "gp":
            raise HTTPException(422, "not a Guitar Pro job")
        params = dict(job.params or {})
    gp_path = Path(str(params.get("gp_path", "")))
    if not gp_path.exists():
        raise HTTPException(409, "the Guitar Pro file is no longer on the work volume")
    from rockforge.domain.errors import IngestionError

    try:
        info = inspect_gp(gp_path)
    except IngestionError as exc:  # stored before the parser grew stricter
        raise HTTPException(422, str(exc)) from exc
    return {
        "tracks": [
            {"index": t.index, "name": t.name, "string_count": t.string_count,
             "is_percussion": t.is_percussion, "tuning_midi": list(t.tuning_midi)}
            for t in info.tracks
        ],
        "assignment": {
            "lead": params.get("lead_track"), "rhythm": params.get("rhythm_track"),
            "combo": params.get("combo_track"), "alt_lead": params.get("alt_lead_track"),
            "alt_rhythm": params.get("alt_rhythm_track"), "bass": params.get("bass_track"),
        },
        "tuning_overrides": params.get("tuning_overrides") or {},
        "bass_reference": params.get("bass_reference") or "auto",
        "merge_tracks": api._clean_merge_tracks(params.get("merge_tracks")),
    }


@router.get("/jobs/{job_id}/gp-bars")
def get_gp_bars(job_id: str) -> dict[str, object]:
    """Notes per bar of every track of the job's GP file (the merge picker)."""
    from rockforge.domain.errors import IngestionError

    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        if job.source_type != "gp":
            raise HTTPException(422, "not a Guitar Pro job")
        params = dict(job.params or {})
    gp_path = Path(str(params.get("gp_path", "")))
    if not gp_path.is_file():
        raise HTTPException(409, "the Guitar Pro file is no longer on the work volume")
    try:
        return api._gp_bar_map(gp_path)
    except IngestionError as exc:
        raise HTTPException(422, str(exc)) from exc


# The GP track each arrangement is built from, as /jobs/gp stores the choice.
_TRACK_PARAM_OF_KIND = {
    "Lead": "lead_track",
    "Rhythm": "rhythm_track",
    "Combined": "combo_track",
    "Alternate Lead": "alt_lead_track",
    "Alternate Rhythm": "alt_rhythm_track",
    "Bass": "bass_track",
}


def _track_of_kind(params: dict[str, object], kind: str) -> int | None:
    """The GP track arrangement ``kind`` was built from, as ``gp_pipeline`` assigns
    them: a lone Lead (no other guitar chart; a Bass does not count) is built as
    Combined. None when the tracks were auto-picked."""
    assigned = {
        k: v for k, p in _TRACK_PARAM_OF_KIND.items()
        if isinstance(v := params.get(p), int) and not isinstance(v, bool)
    }
    if kind == "Combined" and [k for k in assigned if k != "Bass"] == ["Lead"]:
        return assigned["Lead"]
    return assigned.get(kind)


@router.get("/jobs/{job_id}/arrangements", response_model=list[ArrangementOut])
def get_arrangements(job_id: str) -> list[ArrangementOut]:
    """Parsed arrangement data for human review (tab viewer, tuning confirmation)."""
    import xml.etree.ElementTree as ET

    with api._session_factory() as session:
        job = session.get(Job, job_id)
        if job is None or job.status is not JobStatus.COMPLETED or not job.bundle_dir:
            raise HTTPException(404, "arrangements not available")
        job_params = dict(job.params or {})

    # Per-arrangement tempo scale, falling back to the job-level default.
    default_scale = api._param_number(job_params.get("tempo_scale", 1.0) or 1.0, 1.0)
    arr_sync = job_params.get("arrangement_sync") or {}

    raw_hand_ov = job_params.get("hand_positions")
    hand_ov = raw_hand_ov if isinstance(raw_hand_ov, dict) else {}
    sections_edited = isinstance(job_params.get("section_overrides"), list)
    raw_note_ov = job_params.get("note_overrides")
    note_ov = raw_note_ov if isinstance(raw_note_ov, dict) else {}

    def committed_note_overrides(kind: str) -> list[NoteOverrideIn]:
        rows = note_ov.get(kind)
        if not isinstance(rows, list):
            return []
        out_rows: list[NoteOverrideIn] = []
        for row in rows:
            if isinstance(row, dict):
                try:
                    out_rows.append(NoteOverrideIn(**row))
                except ValidationError:  # a hand-edited params row; skip it
                    continue
        return out_rows

    def scale_for(kind: str) -> float:
        entry = arr_sync.get(kind) if isinstance(arr_sync, dict) else None
        if isinstance(entry, dict):
            return float(entry.get("tempo_scale", default_scale) or default_scale)
        return default_scale

    raw_estimated = job_params.get("estimated_bars")
    estimated = raw_estimated if isinstance(raw_estimated, dict) else {}

    def bar_edits_for(kind: str) -> list[BarEdit]:
        entry = arr_sync.get(kind) if isinstance(arr_sync, dict) else None
        own = entry if isinstance(entry, dict) and "sync_anchor_stages" in entry else job_params
        edits: list[BarEdit] = []
        for stage in cast("list[object]", own.get("sync_anchor_stages") or []):
            try:
                edit = bar_edit_from_stage(stage)
            except ValueError:
                continue
            if edit is not None:
                edits.append(edit)
        return edits

    def estimated_bars_for(kind: str, sources: list[int | None]) -> list[int]:
        track = _track_of_kind(job_params, kind)
        bars = estimated.get(str(track)) if track is not None else None
        found = [b for b in bars if isinstance(b, int)] if isinstance(bars, list) else []
        if not sources:
            return found
        # The converter numbered the score's bars: renumber them as built.
        built = {src: i + 1 for i, src in enumerate(sources) if src is not None}
        return [built[b] for b in found if b in built]

    raw_marked = job_params.get("marked_attacks")
    marked = raw_marked if isinstance(raw_marked, dict) else {}

    def marked_for(kind: str) -> list[float]:
        times = marked.get(kind)
        if not isinstance(times, list):
            return []
        return [float(t) for t in times if isinstance(t, (int, float))]

    synced_kinds = api._synced_arrangements(job_params, job.bundle_dir)
    out: list[ArrangementOut] = []
    for xml_path in sorted(Path(job.bundle_dir).glob("arrangement_*.xml")):
        root = ET.parse(xml_path).getroot()
        if root.tag != "song":
            continue  # skip the vocals XML (root <vocals>) — not an instrument tab
        tuning_el = root.find("tuning")
        offsets = (
            [int(tuning_el.get(f"string{i}", "0")) for i in range(6)]
            if tuning_el is not None
            else [0] * 6
        )
        props = root.find("arrangementProperties")
        is_bass = props is not None and props.get("pathBass") == "1"
        open_midi = BASS_STANDARD_MIDI if is_bass else STANDARD_E_MIDI

        def parse_note(el: ET.Element, chord: bool) -> ArrangementNoteOut:
            # Every flag the XML carries, as the reader reads them: a list of
            # its own here left out the dead note ("mute") and then tremolo and
            # pinch harmonic, so the score never showed them and an edit of the
            # note in the viewer dropped them from the build (BUG-0413).
            techs = [t.value for t in note_flags(el)]
            bend = el.get("bend", "0")
            try:
                bend_semitones = int(round(float(bend)))
            except ValueError:
                bend_semitones = 0
            if bend_semitones:
                techs.append("bend")
            time = float(el.get("time", "0"))
            bend_curve: list[list[float]] = []
            for b in el.iter("bendValue"):
                try:
                    bt, step = float(b.get("time", "0")), float(b.get("step", "0"))
                except ValueError:
                    continue
                if math.isfinite(bt) and math.isfinite(step):
                    bend_curve.append([round(max(0.0, bt - time), 4), step])
            bend_curve.sort(key=lambda p: p[0])
            if el.get("slideTo", "-1") != "-1":
                techs.append("slide")
            slide_to = int(el.get("slideTo", "-1"))
            unpitched = slide_to < 0 and int(el.get("slideUnpitchTo", "-1")) >= 0
            if unpitched:
                slide_to = int(el.get("slideUnpitchTo", "-1"))
            return ArrangementNoteOut(
                time=time,
                string=int(el.get("string", "0")),
                fret=int(el.get("fret", "0")),
                sustain=float(el.get("sustain", "0")),
                chord=chord,
                techniques=techs,
                bend_semitones=bend_semitones,
                bend_curve=bend_curve if bend_semitones else [],
                slide_to=slide_to,
                slide_unpitched=unpitched,
                link_next=el.get("linkNext") == "1",
            )

        notes = [parse_note(el, False) for el in root.findall("levels/level/notes/note")]
        # Chords: the name the chart gives each (its template's: the tab's chord
        # symbol when it printed one), else one worked out from the pitches its
        # chordNotes sound. pitch = standard open-string MIDI + this arrangement's
        # tuning offset + fret.
        template_names = chord_template_names(root)
        chord_notes: list[ArrangementNoteOut] = []
        for chord_el in root.findall("levels/level/chords/chord"):
            members = [parse_note(el, True) for el in chord_el.findall("chordNote")]
            # A dead string (X) sounds no pitch: it is not part of the name.
            pitches = [open_midi[m.string] + offsets[m.string] + m.fret
                       for m in members if "mute" not in m.techniques]
            chord_id = int(chord_el.get("chordId", "-1") or -1)
            cname = template_names.get(chord_id) or name_chord(pitches)
            for m in members:
                m.chord_name = cname
            chord_notes.extend(members)
        all_notes = sorted(notes + chord_notes, key=lambda n: (n.time, n.string))
        kind = api._built_arrangement_kind(xml_path, root)
        # Bar downbeats for the viewer's measure numbering: ebeats with a real
        # measure number (>0); off-beats carry measure="-1".
        ebeats = root.findall("ebeats/ebeat")
        bars = [
            BarOut(measure=int(eb.get("measure", "-1")), time=float(eb.get("time", "0")))
            for eb in ebeats
            if int(eb.get("measure", "-1")) > 0
        ]
        if bars and ebeats and int(ebeats[-1].get("measure", "-1")) > 0:
            # The grid ends on the song's closing bar line (``close_beat_grid``):
            # the end of the last bar, not a bar of its own to number or align.
            bars.pop()
        # Every beat (downbeats + off-beats) — the snap grid the tab viewer's
        # note drag quantizes to.
        beats = [float(eb.get("time", "0")) for eb in ebeats]
        edits = bar_edits_for(kind)
        sources = (source_bars(len(bars), edits) or []) if edits else []
        # Song-structure markers, for the section editor — the writer always
        # appends a synthetic "noguitar" sentinel at the very end (to mark
        # where the phrase timeline ends); that one is a structural closer,
        # not a user-facing section, so it's excluded here.
        sections = [
            SectionOut(
                time=float(el.get("startTime", "0")),
                name=el.get("name", "?"),
                number=int(el.get("number", "1")),
            )
            for el in section_elements(root)
        ]
        # Arpeggios: the hand shapes over an "-arp" chord template.
        templates = root.findall("chordTemplates/chordTemplate")
        arpeggios = [
            ArpeggioOut(start=float(hs.get("startTime", "0")), end=float(hs.get("endTime", "0")),
                        name=templates[cid].get("chordName", "") or "",
                        frets=[int(templates[cid].get(f"fret{s}", "-1")) for s in range(6)])
            for hs in root.findall("levels/level/handShapes/handShape")
            if 0 <= (cid := int(hs.get("chordId", "-1"))) < len(templates)
            and (templates[cid].get("displayName", "") or "").endswith("-arp")
        ]
        capo = int(root.findtext("capo", "0") or 0)
        arpeggios += _broken_chords(
            all_notes, arpeggios, [m + o for m, o in zip(open_midi, offsets, strict=False)], capo)
        arpeggios.sort(key=lambda a: a.start)
        out.append(
            ArrangementOut(
                kind=kind,
                tuning_offsets=offsets,
                string_count=4 if is_bass else 6,
                capo=capo,
                cent_offset=float(root.findtext("centOffset", "0")),
                average_bpm=float(root.findtext("averageTempo", "0")),
                tempo_scale=scale_for(kind),
                note_count=len(notes),
                chord_count=len(root.findall("levels/level/chords/chord")),
                notes=all_notes,
                bars=bars,
                beats=beats,
                beat_measures=[int(eb.get("measure", "-1")) for eb in ebeats],
                source_bars=sources,
                sections=sections,
                note_overrides=committed_note_overrides(kind),
                hand_positions=[
                    HandPositionOut(
                        time=float(a.get("time", "0")), fret=int(a.get("fret", "1")),
                        width=round(float(a.get("width", "4"))),
                    )
                    for a in root.findall("levels/level/anchors/anchor")
                ],
                hand_positions_edited=bool(hand_ov.get(kind)),
                sections_edited=sections_edited,
                sync_confirmed=kind in synced_kinds,
                estimated_bars=estimated_bars_for(kind, sources),
                marked_attacks=marked_for(kind),
                arpeggios=arpeggios,
            )
        )
    # The build's own order (Lead, Rhythm, Combined, the alternates), not the
    # file names' alphabetical one, which put the alternates first.
    out.sort(key=lambda a: api._build_order(a.kind))
    # What the game calls each chart ("LEAD 1", "LEAD 2", "RHYTHM") — the same
    # numbering the PSARC's SongPartition carries, so the tabs read as in game.
    from rockforge.domain.arrangement import ArrangementKind, game_names

    known = [a for a in out if a.kind in {k.value for k in ArrangementKind}]
    for a, name in zip(known, game_names([ArrangementKind(a.kind) for a in known]), strict=True):
        a.game_name = name
    return out

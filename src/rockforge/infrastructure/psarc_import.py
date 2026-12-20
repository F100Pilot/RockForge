"""A Rocksmith ``.psarc`` read back into what a RockForge project is made of.

"Existe alguma forma de colocar o psarc das músicas que já tinha criado, no
RockForge e ele desmontar?" (2026-12-20, after the user's projects were lost
with an emptied Downloads folder). A project is built from a Guitar Pro file and
a recording, so this reads a PSARC and makes both:

- every instrument chart's notes at its HARDEST level (each phrase at its own
  ceiling — ``preview.at_level``, what the game plays at full difficulty), as
  domain ``TabNote``s with the techniques the note masks carry;
- the bars of the first chart (Lead, Combo, Rhythm, alternates, Bass) as the
  Guitar Pro file's bars, every other chart placed on them by bar and fraction
  of bar, and the bar times kept to put each bar back where it played
  (``bar_times``, the Songsterr machinery);
- the tones of each chart (manifest ``Tones`` + Tone_Base/A-D, the SNG's tone
  changes), the lyrics (the vocals SNG), the cover (the 256 px DDS), the song's
  name, artist, album and year, and the main ``.wem``.

Honest limits, said in ``warnings``: the notes are rewritten as notated rhythm
on a grid of sixteenths (``arrangement_writer``), so a triplet moves; anything
the game's charts carry that a Guitar Pro file does not (DD levels, phrases,
hand shapes, FHPs) is not kept — RockForge builds them again.
"""

from __future__ import annotations

import bisect
import io
import json
import statistics
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from rockforge.domain.arrangement import Arrangement, ArrangementKind, Section, SongMetadata
from rockforge.domain.music import (
    BASS_STANDARD_MIDI,
    MAX_FRET,
    STANDARD_E_MIDI,
    WIDE_VIBRATO_DEPTH,
    Beat,
    BendPoint,
    TabNote,
    Technique,
    TempoMap,
    Tuning,
)
from rockforge.i18n import tr
from rockforge.infrastructure.packaging.psarc import sng_model as m

# The order the charts take, and which one gives the Guitar Pro file its bars.
KIND_ORDER = (
    ArrangementKind.LEAD, ArrangementKind.COMBINED, ArrangementKind.RHYTHM,
    ArrangementKind.ALTERNATE_LEAD, ArrangementKind.ALTERNATE_RHYTHM, ArrangementKind.BASS,
)
# A chart whose bars sit this far from the first chart's is said to be moved.
MOVED_S = 0.005
# Section names RockForge's own SNGs carry (the DLC Builder phrase generator):
# they say nothing about the song, so a chart with only these gets none.
PLAIN_SECTIONS = frozenset({"riff", "noguitar"})

_MASK_TECHNIQUES = (
    (m.NOTE_MASK_HAMMERON, Technique.HAMMER_ON), (m.NOTE_MASK_PULLOFF, Technique.PULL_OFF),
    (m.NOTE_MASK_HARMONIC, Technique.HARMONIC),
    (m.NOTE_MASK_PINCHHARMONIC, Technique.PINCH_HARMONIC),
    (m.NOTE_MASK_PALMMUTE, Technique.PALM_MUTE), (m.NOTE_MASK_MUTE, Technique.FRET_MUTE),
    (m.NOTE_MASK_FRETHANDMUTE, Technique.FRET_MUTE), (m.NOTE_MASK_TREMOLO, Technique.TREMOLO),
    (m.NOTE_MASK_TAP, Technique.TAP), (m.NOTE_MASK_SLAP, Technique.SLAP),
    (m.NOTE_MASK_PLUCK, Technique.POP), (m.NOTE_MASK_ACCENT, Technique.ACCENT),
    (m.NOTE_MASK_IGNORE, Technique.IGNORE),
)
# A chord's own bits that hold for every string of it.
_CHORD_WIDE = (m.NOTE_MASK_PALMMUTE | m.NOTE_MASK_FRETHANDMUTE | m.NOTE_MASK_ACCENT
               | m.NOTE_MASK_IGNORE)


class PsarcImportError(Exception):
    """The file cannot become a project (the message says why, in the user's language)."""


@dataclass
class ImportedChart:
    kind: ArrangementKind
    arrangement: Arrangement
    tone_base: str | None = None
    tone_names: list[str] = field(default_factory=list)
    tone_changes: list[tuple[float, str]] = field(default_factory=list)  # PSARC clock


@dataclass
class PsarcSong:
    title: str
    artist: str
    album: str
    year: int | None
    charts: list[ImportedChart]
    bar_times: list[float]  # where each bar starts in the PSARC's audio
    tones: list[dict[str, Any]] = field(default_factory=list)
    lyrics: list[dict[str, Any]] = field(default_factory=list)  # PSARC clock
    cover_png: bytes | None = None
    wem: bytes | None = None
    cent_offset: float | None = None
    bass_a220: bool = False
    warnings: list[str] = field(default_factory=list)


def _manifests(entries: dict[str, bytes]) -> list[dict[str, Any]]:
    """Every arrangement manifest's Attributes, in name order."""
    out: list[dict[str, Any]] = []
    for name in sorted(entries):
        if not (name.startswith("manifests/") and name.endswith(".json")):
            continue
        try:
            doc = json.loads(entries[name].decode("utf-8-sig"))
        except (UnicodeDecodeError, ValueError):
            continue
        found = doc.get("Entries") if isinstance(doc, dict) else None
        for entry in found.values() if isinstance(found, dict) else []:
            attrs = entry.get("Attributes") if isinstance(entry, dict) else None
            if isinstance(attrs, dict):
                out.append(attrs)
    return out


def _asset(attrs: dict[str, Any]) -> str:
    """'urn:application:musicgame-song:mysong_lead' → 'mysong_lead'."""
    return str(attrs.get("SongAsset") or "").rsplit(":", 1)[-1].lower()


def _kinds(
    manifests: list[dict[str, Any]], warnings: list[str]
) -> list[tuple[ArrangementKind, dict[str, Any]]]:
    """Each instrument manifest with the chart it becomes: the first Lead/Rhythm
    the main one (Representative first), a second one its alternate; a chart
    with no place left is named in the warnings."""
    main = {"Lead": ArrangementKind.LEAD, "Rhythm": ArrangementKind.RHYTHM,
            "Combo": ArrangementKind.COMBINED, "Bass": ArrangementKind.BASS}
    second = {"Lead": ArrangementKind.ALTERNATE_LEAD, "Rhythm": ArrangementKind.ALTERNATE_RHYTHM}
    instruments = [a for a in manifests if str(a.get("ArrangementName")) in main]

    def representative(a: dict[str, Any]) -> int:
        props = a.get("ArrangementProperties")
        return 0 if isinstance(props, dict) and props.get("represent") == 1 else 1

    instruments.sort(key=representative)
    taken: dict[ArrangementKind, dict[str, Any]] = {}
    for attrs in instruments:
        name = str(attrs["ArrangementName"])
        props = attrs.get("ArrangementProperties")
        path = props if isinstance(props, dict) else {}
        options = [main[name]]
        if name == "Combo":
            # A second Combo goes where its path is (an official song can carry
            # three): an alternate Lead or Rhythm, said in the warnings.
            alts = [ArrangementKind.ALTERNATE_LEAD, ArrangementKind.ALTERNATE_RHYTHM]
            options += alts[::-1] if path.get("pathRhythm") == 1 else alts
        elif name in second:
            options.append(second[name])
        for kind in options:
            if kind not in taken:
                taken[kind] = attrs
                if kind.is_alternate and name == "Combo":
                    warnings.append(tr(
                        f"a pista Combo \"{_asset(attrs)}\" entrou como {kind.value}",
                        f"the Combo chart \"{_asset(attrs)}\" came in as {kind.value}",
                    ))
                break
        else:
            warnings.append(tr(
                f"a pista {name} \"{_asset(attrs)}\" ficou de fora: um projeto tem uma "
                f"pista {name} e, no máximo, uma alternativa",
                f"the {name} chart \"{_asset(attrs)}\" was left out: a project has one "
                f"{name} chart and at most one alternate",
            ))
    return [(k, taken[k]) for k in KIND_ORDER if k in taken]


def _downbeats(model: m.SngModel) -> list[float]:
    return [b.time for b in model.beats if b.mask & 1]


def _beat_grid(model: m.SngModel) -> tuple[Beat, ...]:
    """The chart's beats from bar 1 on (a lead-in before it is not a bar)."""
    down = _downbeats(model)
    if not down:
        raise PsarcImportError(tr(
            "a pista não tem compassos marcados no .sng",
            "the chart has no bars marked in its .sng",
        ))
    beats: list[Beat] = []
    bar = 0
    for b in sorted(model.beats, key=lambda x: x.time):
        if b.time < down[0] - 1e-6:
            continue
        if b.mask & 1:
            bar += 1
            beats.append(Beat(time=b.time, measure=bar))
        else:
            beats.append(Beat(time=b.time, measure=-1))
    return tuple(beats)


def _tuning(model: m.SngModel, kind: ArrangementKind, cent: float) -> Tuning:
    offsets = list(model.metadata.tuning)[:6] + [0] * (6 - len(model.metadata.tuning))
    standard = BASS_STANDARD_MIDI if kind.is_bass else STANDARD_E_MIDI
    midi = tuple(max(0, min(127, s + int(o))) for s, o in zip(standard, offsets, strict=True))
    return Tuning(midi=midi, cent_offset=cent if kind.is_bass else 0.0,  # type: ignore[arg-type]
                  bass=kind.is_bass)


def _techniques(mask: int, vibrato: int, bent: bool, slides: bool) -> frozenset[Technique]:
    out = {t for bit, t in _MASK_TECHNIQUES if mask & bit}
    if mask & m.NOTE_MASK_VIBRATO or vibrato > 0:
        out.add(Technique.VIBRATO)
        if vibrato >= WIDE_VIBRATO_DEPTH:
            out.add(Technique.WIDE_VIBRATO)
    if bent:
        out.add(Technique.BEND)
    if slides:
        out.add(Technique.SLIDE)
    return frozenset(out)


def _tab_note(time: float, sustain: float, string: int, fret: int, mask: int,
              bends: list[m.SngBendData32], slide_to: int, slide_unpitch: int,
              vibrato: int, left_hand: int, pick: int, chord_name: str) -> TabNote:
    sustain = max(0.0, sustain)
    peak = max((b.step for b in bends), default=0.0)
    points: tuple[BendPoint, ...] = ()
    if peak > 0 and sustain > 0:
        points = tuple(
            BendPoint(position=min(1.0, max(0.0, (b.time - time) / sustain)),
                      step=max(0.0, b.step))
            for b in bends
        )
    return TabNote(
        string=string, fret=fret, time=time, sustain=sustain,
        techniques=_techniques(mask, vibrato, peak > 0, slide_to >= 0),
        bend_semitones=round(peak, 3) if peak > 0 else 0.0,
        slide_to_fret=slide_to if 0 <= slide_to <= MAX_FRET else None,
        slide_unpitch_to=slide_unpitch if 0 <= slide_unpitch <= MAX_FRET else None,
        bend_points=points,
        left_hand=left_hand if 0 <= left_hand <= 4 else -1,
        pick_direction=2 if pick == 1 else 0,
        link_next=bool(mask & m.NOTE_MASK_PARENT),
        chord_name=chord_name,
    )


def _notes(model: m.SngModel, strings: int) -> tuple[list[TabNote], int]:
    """The hardest level's notes, chords split into their strings; the count of
    notes that cannot be a TabNote (a string or fret out of range)."""
    from rockforge.infrastructure.packaging.psarc.preview import at_level

    sng_notes, _ = at_level(model, len(model.arrangements) - 1)
    out: list[TabNote] = []
    bad = 0
    for n in sng_notes:
        if n.chord_id < 0:
            if 0 <= n.string < strings and 0 <= n.fret <= MAX_FRET:
                out.append(_tab_note(
                    n.time, n.sustain, n.string, n.fret, n.mask, n.bend_data, n.slide_to,
                    n.slide_unpitch_to, n.vibrato, n.left_hand, n.pick_direction, ""))
            else:
                bad += 1
            continue
        if not 0 <= n.chord_id < len(model.chord_templates):
            bad += 1
            continue
        tpl = model.chord_templates[n.chord_id]
        cn = (model.chord_notes[n.chord_notes_id]
              if 0 <= n.chord_notes_id < len(model.chord_notes) else None)
        for s, fret in enumerate(tpl.frets):
            if fret < 0 or fret == 255:
                continue
            if not (s < strings and fret <= MAX_FRET):
                bad += 1
                continue
            mask = (cn.note_mask[s] if cn else 0) | (n.mask & _CHORD_WIDE)
            out.append(_tab_note(
                n.time, n.sustain, s, fret, mask, cn.bend_data[s] if cn else [],
                cn.slide_to[s] if cn else -1, cn.slide_unpitch_to[s] if cn else -1,
                cn.vibrato[s] if cn else 0, tpl.fingers[s] if s < len(tpl.fingers) else -1,
                -1, tpl.name))
    out.sort(key=lambda t: (t.time, t.string))
    return out, bad


def _on_grid(t: float, own: list[float], main: list[float]) -> float | None:
    """A time of one chart's bars at the same bar and fraction of the first
    chart's bars (None past the last bar the first chart has)."""
    k = bisect.bisect_right(own, t + 1e-6) - 1
    if k < 0:
        return t - own[0] + main[0]
    if k >= len(main):
        return None
    own_len = own[k + 1] - own[k] if k + 1 < len(own) else (own[k] - own[k - 1] if k else 1.0)
    main_len = (main[k + 1] - main[k] if k + 1 < len(main)
                else (main[k] - main[k - 1] if k else own_len))
    frac = (t - own[k]) / own_len if own_len > 0 else 0.0
    return main[k] + frac * main_len


def _sections(model: m.SngModel) -> list[Section]:
    names = [s.name.strip() for s in model.sections]
    if all(n.casefold() in PLAIN_SECTIONS for n in names):
        return []
    return [Section(name=s.name.strip().capitalize(), start_time=s.start_time)
            for s in model.sections if s.name.strip().casefold() != "noguitar"]


def _cover(entries: dict[str, bytes]) -> bytes | None:
    """The largest album-art DDS as PNG, or None for RockForge's one-colour placeholder."""
    arts = sorted((n for n in entries if n.startswith("gfxassets/album_art/")
                   and n.endswith(".dds")), key=lambda n: len(entries[n]))
    if not arts:
        return None
    try:
        from PIL import Image
    except ImportError:
        return None
    try:
        with Image.open(io.BytesIO(entries[arts[-1]])) as img:
            rgb = img.convert("RGB")
            if all(lo == hi for lo, hi in rgb.getextrema()):  # type: ignore[misc]
                return None
            buf = io.BytesIO()
            rgb.save(buf, "PNG")
            return buf.getvalue()
    except (OSError, ValueError):
        return None


def _tone_keys(tones: list[dict[str, Any]]) -> dict[str, str]:
    """A tone name as a manifest slot spells it → the key of its gear (the game's
    own manifests spell one tone 'IsThisLove_Bass' in a slot and '..._bass' in Tones)."""
    return {str(t["key"]).casefold(): str(t["key"]) for t in tones}


def read_psarc_song(path: Path) -> PsarcSong:
    """Read ``path`` (a .psarc); raises PsarcImportError."""
    from rockforge.infrastructure.packaging.psarc import container, crypto
    from rockforge.infrastructure.packaging.psarc.sng import read_sng
    from rockforge.infrastructure.tone_collection import tone_from_dto

    try:
        entries = container.read_entries(path, lambda n: n.endswith(
            (".sng", ".json", ".wem", ".dds")))
    except ImportError as exc:
        raise PsarcImportError(tr(
            "ler um PSARC precisa do extra [psarc] (pip install -e \".[psarc]\")",
            "reading a PSARC needs the [psarc] extra (pip install -e \".[psarc]\")",
        )) from exc
    except (ValueError, OSError) as exc:
        raise PsarcImportError(tr(
            f"o ficheiro não é um PSARC que se consiga ler: {exc}",
            f"the file is not a PSARC that can be read: {exc}",
        )) from exc

    warnings: list[str] = []
    manifests = _manifests(entries)
    sngs = {Path(n).stem.lower(): n for n in entries if n.endswith(".sng")}

    def model(asset: str) -> m.SngModel | None:
        name = sngs.get(asset)
        if name is None:
            return None
        try:
            return read_sng(crypto.unpack_sng(entries[name]))
        except (ValueError, OSError, IndexError) as exc:
            warnings.append(tr(f"o ficheiro {name} não se consegue ler: {exc}",
                               f"{name} cannot be read: {exc}"))
            return None

    first = manifests[0] if manifests else {}
    year = first.get("SongYear")
    song = PsarcSong(
        title=str(first.get("SongName") or path.stem), artist=str(first.get("ArtistName") or ""),
        album=str(first.get("AlbumName") or ""),
        year=int(year) if isinstance(year, (int, float)) and 0 < year < 10000 else None,
        charts=[], bar_times=[], warnings=warnings,
    )

    loaded: list[tuple[ArrangementKind, dict[str, Any], m.SngModel]] = []
    for kind, attrs in _kinds(manifests, warnings):
        sng = model(_asset(attrs))
        if sng is None or not sng.arrangements:
            warnings.append(tr(f"a pista {kind.value} não tem notas que se leiam",
                               f"the {kind.value} chart has no notes that can be read"))
            continue
        loaded.append((kind, attrs, sng))
    if not loaded:
        raise PsarcImportError(tr(
            "o PSARC não tem nenhuma pista de guitarra ou baixo que se consiga ler",
            "the PSARC has no guitar or bass chart that can be read",
        ))

    main_kind, _, main_model = loaded[0]
    grid = _beat_grid(main_model)
    main_down = [b.time for b in grid if b.measure > 0]
    spans = [b - a for a, b in zip([x.time for x in grid], [x.time for x in grid[1:]], strict=False)
             if b > a]
    bpm = 60.0 / statistics.median(spans) if spans else 120.0
    tempo = TempoMap(beats=grid, average_bpm=bpm)
    meta = SongMetadata(title=song.title, artist=song.artist, album=song.album, year=song.year,
                        song_length=main_model.metadata.song_length)

    tone_by_key: dict[str, dict[str, Any]] = {}
    for _kind, attrs, _sng in loaded:
        for dto in attrs.get("Tones") or []:
            tone = tone_from_dto(dto)
            if tone is not None:
                tone_by_key.setdefault(str(tone["key"]), tone)
    song.tones = list(tone_by_key.values())
    keys = _tone_keys(song.tones)

    for kind, attrs, sng in loaded:
        cent = float(attrs.get("CentOffset") or 0.0)
        if kind.is_bass and cent <= -1100:
            song.bass_a220 = True
        elif not kind.is_bass and song.cent_offset is None:
            if abs(cent) <= 50:
                song.cent_offset = cent or None
            else:
                warnings.append(tr(
                    f"o desvio de afinação de {cent:.0f} cents não foi trazido (só até ±50)",
                    f"the tuning offset of {cent:.0f} cents was not kept (only up to ±50)",
                ))
        tuning = _tuning(sng, kind, cent)
        notes, bad = _notes(sng, tuning.string_count)
        if bad:
            warnings.append(tr(
                f"{kind.value}: {bad} nota(s) fora das cordas ou dos trastes ficaram de fora",
                f"{kind.value}: {bad} note(s) off the strings or frets were left out",
            ))
        own_down = _downbeats(sng)
        if kind is not main_kind and own_down and (
            len(own_down) != len(main_down)
            or max(abs(a - b) for a, b in zip(own_down, main_down, strict=False)) > MOVED_S
        ):
            moved, placed = 0.0, []
            for n in notes:
                t = _on_grid(n.time, own_down, main_down)
                if t is None:
                    continue
                end = _on_grid(n.time + n.sustain, own_down, main_down)
                moved = max(moved, abs(t - n.time))
                placed.append(_moved(n, t, (end - t) if end is not None else n.sustain))
            notes = placed
            if moved > MOVED_S:
                warnings.append(tr(
                    f"{kind.value} tinha compassos seus; foi posta nos compassos de "
                    f"{main_kind.value} (até {moved * 1000:.0f} ms) — acerta-a na Sincronização",
                    f"{kind.value} had bars of its own; it was put on {main_kind.value}'s bars "
                    f"(up to {moved * 1000:.0f} ms) — adjust it in Sync",
                ))
        early = sum(1 for n in notes if n.time < main_down[0] - 1e-6)
        if early:
            warnings.append(tr(
                f"{kind.value}: {early} nota(s) antes do compasso 1 ficaram de fora",
                f"{kind.value}: {early} note(s) before bar 1 were left out",
            ))
        capo = sng.metadata.capo_fret if sng.metadata.capo_fret != m.NO_CAPO else 0
        arrangement = Arrangement(
            kind=kind, metadata=meta, tuning=tuning, tempo_map=tempo, notes=notes,
            sections=_sections(sng) if kind is main_kind else [],
            capo=capo if 0 < capo <= MAX_FRET else 0,
        )
        slots = [str(attrs.get(f"Tone_{s}") or "") for s in "ABCD"]
        names = [keys.get(n.casefold(), "") for n in slots]
        base = keys.get(str(attrs.get("Tone_Base") or "").casefold())
        changes = [(t.time, names[t.tone_id]) for t in sng.tones
                   if 0 <= t.tone_id < 4 and names[t.tone_id]]
        song.charts.append(ImportedChart(
            kind=kind, arrangement=arrangement, tone_base=base,
            tone_names=[n for n in names if n], tone_changes=changes,
        ))

    from rockforge.infrastructure.gpexport.arrangement_writer import _measure_grid

    song.bar_times = [start for start, _end, _beats in _measure_grid(song.charts[0].arrangement)]

    vocal = next((a for a in manifests if str(a.get("ArrangementName")) == "Vocals"), None)
    vocals = model(_asset(vocal)) if vocal else None
    if vocals is not None:
        song.lyrics = [
            {"time": round(v.time, 3), "length": round(max(0.0, v.length), 3), "lyric": v.lyric}
            for v in vocals.vocals if v.lyric
        ]
    song.cover_png = _cover(entries)
    wems = sorted((n for n in entries if n.endswith(".wem")), key=lambda n: len(entries[n]))
    song.wem = entries[wems[-1]] if wems else None
    return song


def _moved(n: TabNote, time: float, sustain: float) -> TabNote:
    from dataclasses import replace

    return replace(n, time=time, sustain=max(0.0, sustain))

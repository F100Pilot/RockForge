"""A game-ready ``.psarc`` from Rocksmith arrangement XMLs, as they are.

For a song whose charts already exist as Rocksmith 2014 XML — an official song
unpacked, a DLC Builder or EOF project — rather than a Guitar Pro file. Each
XML is compiled by ``xml_to_sng`` exactly as authored (its own difficulty
levels, anchors, hand shapes, phrases); everything around it is RockForge's
usual packing (``manifest``, ``gamedata``, ``soundbank``, ``container``), so the
archive has the layout the native PSARC already proved in game.

The audio is the game's own format already: a Wwise ``.wem`` is packed as it
is (with a generated SoundBank), so no Wwise is needed. Tones are the
``ToneDto`` dictionaries a game manifest carries, handed over as they are.
"""

from __future__ import annotations

import json
import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path

from rockforge import i18n
from rockforge.domain.arrangement import ArrangementKind
from rockforge.domain.game_text import game_text
from rockforge.infrastructure.packaging.gear.default_tones import default_tone
from rockforge.infrastructure.packaging.psarc import (
    container,
    crypto,
    gamedata,
    manifest,
    soundbank,
)
from rockforge.infrastructure.packaging.psarc.sng_io import write_sng
from rockforge.infrastructure.packaging.psarc.sng_model import SngModel
from rockforge.infrastructure.packaging.psarc.xml_to_sng import vocals_to_sng, xml_to_sng
from rockforge.infrastructure.packaging.tone_dto import tone_dto
from rockforge.infrastructure.rsxml.song2014 import InstrumentalXml, XmlVocal

# ArrangementName → the manifest's ArrangementType as the game's own songs
# number it (Lead 0, Rhythm 1, Combo 2, Bass 3: 527 of the 545 Combo manifests
# of two official packs carry 2, every Rhythm 1). RockForge's own builds use
# DLC Builder's numbering (Combo 1, Rhythm 2), which the game also plays; a
# chart read as the game authored it takes the game's.
_ARR_TYPE = {"Lead": 0, "Rhythm": 1, "Combo": 2, "Bass": 3}
_ARR_NAMES = {name.casefold(): name for name in _ARR_TYPE}


@dataclass
class XmlChart:
    """One instrumental chart: its asset suffix ("combo1", "bass") and its XML."""

    suffix: str
    xml: InstrumentalXml


@dataclass
class XmlPackage:
    path: Path
    song_key: str
    charts: list[str]
    warnings: list[str] = field(default_factory=list)


def asset_suffix(stem: str) -> str:
    """The part of a file name after the song's key ("isthislove_combo1" →
    "combo1"), lower case, letters and digits only."""
    tail = stem.rsplit("_", 1)[-1] if "_" in stem else stem
    return re.sub(r"[^a-z0-9]", "", tail.casefold()) or "arr"


def arrangement_name(chart: InstrumentalXml) -> str:
    """Lead / Rhythm / Combo / Bass, as the XML names it, else from its path."""
    named = _ARR_NAMES.get(chart.arrangement.strip().casefold())
    if named:
        return named
    props = chart.arrangement_properties
    if props.get("pathBass"):
        return "Bass"
    if props.get("pathRhythm"):
        return "Rhythm"
    return "Lead"


def _route_mask(chart: InstrumentalXml, name: str) -> int:
    props = chart.arrangement_properties
    if props.get("routeMask") in (1, 2, 4):
        return int(props["routeMask"])
    if props.get("pathBass") or name == "Bass":
        return 4
    if props.get("pathRhythm") or name == "Rhythm":
        return 2
    return 1


def _kind_for(chart: InstrumentalXml, name: str) -> ArrangementKind:
    """The RockForge path a chart's default tone comes from."""
    if name == "Bass" or chart.arrangement_properties.get("pathBass"):
        return ArrangementKind.BASS
    if name == "Rhythm" or chart.arrangement_properties.get("pathRhythm"):
        return ArrangementKind.RHYTHM
    return ArrangementKind.LEAD


def _properties(chart: InstrumentalXml, name: str) -> dict[str, int]:
    """The XML's own ArrangementProperties (it is the author's statement of
    what the chart holds), less the editor-only Metronome flag."""
    props = {k: int(v) for k, v in chart.arrangement_properties.items() if k != "Metronome"}
    props.setdefault("represent", 1)
    props.setdefault("bonusArr", 0)
    props["routeMask"] = _route_mask(chart, name)
    return props


def _tone_fields(chart: InstrumentalXml, name: str, gear: dict[str, dict[str, object]],
                 warnings: list[str], label: str) -> dict[str, object]:
    """Tone_Base / Tone_A..D as the XML names them, with every named tone's gear.

    A tone with no gear is left out of the slots and said; a chart with no
    usable base tone gets DLC Builder's default for its path, as RockForge's
    own charts do."""
    # A name finds its gear whatever its case: the game's own files spell the
    # same tone "IsThisLove_Bass" in the slot and "IsThisLove_bass" in Tones.
    by_folded = {k.casefold(): k for k in gear}

    def key_of(name: str) -> str:
        return by_folded.get(name.casefold(), "") if name else ""

    named = [chart.tone_base, *chart.tone_names]
    missing = sorted({n for n in named if n and not key_of(n)})
    if missing:
        warnings.append(i18n.tr(
            "{chart}: sem o equipamento do(s) tom(ns) {tones}",
            "{chart}: no gear for the tone(s) {tones}",
        ).format(chart=label, tones=", ".join(missing)))
    slots = [key_of(n) for n in chart.tone_names]
    base = key_of(chart.tone_base) or next((n for n in slots if n), "")
    dtos: list[dict[str, object]] = []
    for key in [base, *slots]:
        if key and all(d.get("Key") != key for d in dtos):
            dtos.append(gear[key])
    if not base:
        default = default_tone(_kind_for(chart, name), chart.tone_base or None)
        warnings.append(i18n.tr(
            "{chart}: sem tom próprio, vai o tom por defeito {tone}",
            "{chart}: no tone of its own, the default {tone} is used",
        ).format(chart=label, tone=default.name))
        return {"Tone_A": "", "Tone_B": "", "Tone_C": "", "Tone_D": "",
                "Tone_Base": default.key, "Tone_Multiplayer": "", "Tones": [tone_dto(default)]}
    return {"Tone_A": slots[0], "Tone_B": slots[1], "Tone_C": slots[2], "Tone_D": slots[3],
            "Tone_Base": base, "Tone_Multiplayer": "", "Tones": dtos}


def _manifest(chart: InstrumentalXml, model: SngModel, song_key: str, asset: str, name: str,
              partition: int, title: str, artist: str, album: str, year: int,
              tones: dict[str, object]) -> tuple[dict[str, object], tuple[str, dict[str, object]]]:
    pid = manifest.persistent_id(song_key, asset)
    key_lower = song_key.lower()
    stats = manifest.stats_from_model(model)
    hard = int(stats["note_count"])  # type: ignore[call-overload]
    easy = int(stats["easy_count"])  # type: ignore[call-overload]
    medium = int(stats["medium_count"])  # type: ignore[call-overload]
    song_length = round(model.metadata.song_length, 3)
    diff = manifest._difficulty_fields(stats, song_length)
    props = _properties(chart, name)
    representative = int(props.get("represent", 1))
    tuning = {f"string{i}": chart.tuning[i] for i in range(6)}
    common: dict[str, object] = {
        "AlbumArt": f"urn:image:dds:album_{key_lower}",
        "AlbumName": album, "AlbumNameSort": game_text(chart.album_sort) or album,
        "ArrangementName": name,
        "ArtistName": artist, "ArtistNameSort": game_text(chart.artist_sort) or artist,
        "CentOffset": chart.cent_offset,
        "DLC": True, "DLCKey": song_key,
        "DNA_Chords": 0, "DNA_Riffs": 0, "DNA_Solo": 0,
        "EasyMastery": diff["EasyMastery"], "MediumMastery": diff["MediumMastery"],
        "LeaderboardChallengeRating": 0,
        "ManifestUrn": f"urn:database:json-db:{asset}",
        "MasterID_RDV": manifest._master_id(pid),
        "NotesEasy": easy, "NotesMedium": medium, "NotesHard": hard,
        "PersistentID": pid,
        "Representative": representative,
        "RouteMask": props["routeMask"],
        "Shipping": True, "SKU": "RS2",
        "SongDiffEasy": diff["SongDiffEasy"], "SongDiffMed": diff["SongDiffMed"],
        "SongDiffHard": diff["SongDiffHard"], "SongDifficulty": diff["SongDifficulty"],
        "SongKey": song_key, "SongLength": song_length,
        "SongName": title, "SongNameSort": game_text(chart.title_sort) or title,
        "SongYear": year,
        "Tuning": tuning,
    }
    attributes: dict[str, object] = {
        **common,
        "ArrangementProperties": props,
        "ArrangementSort": 0,
        "ArrangementType": _ARR_TYPE[name],
        "BlockAsset": f"urn:emergent-world:{key_lower}",
        "CapoFret": max(chart.capo, 0),
        "Chords": {}, "ChordTemplates": [],
        "DynamicVisualDensity": manifest._DYNAMIC_VISUAL_DENSITY,
        "FullName": f"{song_key}_{name}",
        "LastConversionDateTime": model.metadata.last_conversion,
        "MasterID_PS3": -1, "MasterID_XBox360": -1,
        "MaxPhraseDifficulty": stats["max_phrase_difficulty"],
        "PhraseIterations": stats["phrase_iterations"],
        "Phrases": stats["phrases"],
        "Sections": stats["sections"],
        "PreviewBankPath": f"song_{key_lower}_preview.bnk",
        "RelativeDifficulty": 0,
        "Score_MaxNotes": hard,
        "Score_PNV": (100_000.0 / hard) if hard else 0,
        "ShowlightsXML": f"urn:application:xml:{key_lower}_showlights",
        "SongAsset": f"urn:application:musicgame-song:{asset}",
        "SongAverageTempo": chart.average_tempo,
        "SongBank": f"song_{key_lower}.bnk",
        "SongEvent": f"Play_{song_key}",
        "SongOffset": -round(chart.start_beat / 1000.0, 3),
        "SongPartition": partition,
        "SongXml": f"urn:application:xml:{asset}",
        "TargetScore": 100_000,
        "Techniques": manifest._techniques(model),
        **tones,
    }
    full: dict[str, object] = {
        "Entries": {pid: {"Attributes": attributes}}, "InsertRoot": manifest._ENTRIES_ROOT}
    return full, (pid, {"Attributes": common})


def build_xml_psarc(
    charts: Sequence[XmlChart],
    out_path: Path,
    *,
    wem: bytes,
    title: str = "",
    artist: str = "",
    album: str = "",
    year: int = 0,
    vocals: Sequence[XmlVocal] | None = None,
    tone_gear: dict[str, dict[str, object]] | None = None,
    showlights: bytes | None = None,
    album_art: dict[int, bytes] | None = None,
    cover: Path | None = None,
    volume: float = 0.0,
    app_id: str = manifest.APP_ID,
) -> XmlPackage:
    """Pack ``charts`` (+ ``vocals``) and the ``wem`` audio into ``out_path``.

    ``tone_gear`` maps a tone key to its game ``ToneDto``; ``album_art`` the
    64/128/256 DDS textures, else ``cover`` is encoded, else a placeholder."""
    if not charts:
        raise ValueError("no arrangement to pack")
    first = charts[0].xml
    title = title or first.title
    artist = artist or first.artist
    album = album or first.album
    year = year or first.year
    song_key = manifest.song_key_from_title(artist, title)
    key_lower = song_key.lower()
    # What the game shows, in characters its font has (domain.game_text).
    title, artist, album = game_text(title), game_text(artist), game_text(album)
    gear = tone_gear or {}
    warnings: list[str] = []

    seen: set[str] = set()
    files: dict[str, bytes] = {}
    headers: list[tuple[str, dict[str, object]]] = []
    entities: list[tuple[str, str]] = []
    assets: list[str] = []
    partitions: dict[str, int] = {}
    names: list[str] = []
    for chart in charts:
        suffix = chart.suffix
        while suffix in seen or suffix == "vocals":
            suffix += "x"
        seen.add(suffix)
        asset = f"{key_lower}_{suffix}"
        name = arrangement_name(chart.xml)
        partitions[name] = partitions.get(name, 0) + 1
        label = f"{name} {partitions[name]}" if name != "Bass" else name
        names.append(label)
        model = xml_to_sng(chart.xml)
        tones = _tone_fields(chart.xml, name, gear, warnings, label)
        full, header = _manifest(chart.xml, model, song_key, asset, name, partitions[name],
                                 title, artist, album, year, tones)
        files[f"manifests/songs_dlc_{key_lower}/{asset}.json"] = json.dumps(
            full, indent=2).encode("utf-8")
        headers.append(header)
        files[f"songs/bin/generic/{asset}.sng"] = crypto.pack_sng(write_sng(model))
        # The xblock reads the manifest and the SNG by its entity's name in
        # lower case, so that name is the asset's ("…_Combo1" → "…_combo1").
        entity = f"{song_key}_{suffix.capitalize()}"
        entities.append((manifest.persistent_id(song_key, asset), entity))
        assets.append(asset)

    if vocals:
        files[f"songs/bin/generic/{key_lower}_vocals.sng"] = crypto.pack_sng(
            write_sng(vocals_to_sng(vocals)))
        pid = manifest.persistent_id(song_key, "Vocals")
        vocal_attrs: dict[str, object] = {
            "AlbumName": album, "ArrangementName": "Vocals", "ArrangementType": None,
            "ArtistName": artist, "BlockAsset": f"urn:emergent-world:{key_lower}",
            "DLC": True, "DLCKey": song_key, "LeaderboardChallengeRating": 0,
            "ManifestUrn": f"urn:database:json-db:{key_lower}_vocals",
            "MasterID_PS3": -1, "MasterID_XBox360": -1,
            "MasterID_RDV": manifest._master_id(pid), "PersistentID": pid,
            "PreviewBankPath": f"song_{key_lower}_preview.bnk", "SKU": "RS2",
            "Shipping": True, "ShowlightsXML": f"urn:application:xml:{key_lower}_showlights",
            "SongAsset": f"urn:application:musicgame-song:{key_lower}_vocals",
            "SongBank": f"song_{key_lower}.bnk", "SongEvent": f"Play_{song_key}",
            "SongKey": song_key, "SongLength": round(first.song_length / 1000.0, 3),
            "SongName": title, "SongYear": year,
        }
        files[f"manifests/songs_dlc_{key_lower}/{key_lower}_vocals.json"] = json.dumps(
            {"Entries": {pid: {"Attributes": vocal_attrs}}, "InsertRoot": manifest._ENTRIES_ROOT},
            indent=2).encode("utf-8")
        headers.append((pid, {"Attributes": {
            k: vocal_attrs[k] for k in (
                "AlbumName", "ArrangementName", "ArtistName", "DLC", "DLCKey",
                "LeaderboardChallengeRating", "ManifestUrn", "MasterID_RDV", "PersistentID",
                "Shipping", "SKU", "SongKey", "SongLength", "SongName", "SongYear")
        }}))
        entities.append((pid, f"{song_key}_Vocals"))

    files[f"manifests/songs_dlc_{key_lower}/songs_dlc_{key_lower}.hsan"] = json.dumps(
        manifest.build_hsan(headers), indent=2).encode("utf-8")
    files["toolkit.version"] = manifest.TOOLKIT_VERSION.encode("utf-8")
    if not manifest.valid_app_id(app_id):
        raise ValueError(f"not a Steam appid: {app_id!r}")
    files["appid.appid"] = app_id.encode("utf-8")

    files[f"gamexblocks/nsongs/{key_lower}.xblock"] = gamedata.build_xblock(
        song_key, entities, has_album_art=True).encode("utf-8")
    files.update(gamedata.load_flat_models())
    files[f"{key_lower}_aggregategraph.nt"] = gamedata.build_aggregategraph(
        song_key, assets, include_vocals=bool(vocals), has_album_art=True).encode("utf-8")
    files[f"songs/arr/{key_lower}_showlights.xml"] = (
        showlights if showlights else gamedata.build_showlights(None).encode("utf-8"))
    for res in (64, 128, 256):
        dds = (album_art or {}).get(res)
        files[f"gfxassets/album_art/album_{key_lower}_{res}.dds"] = (
            dds if dds else gamedata.album_art_dds(res, cover))

    bnk, file_id = soundbank.generate_soundbank(song_key, wem, volume=volume)
    files[f"audio/windows/song_{key_lower}.bnk"] = bnk
    files[f"audio/windows/{file_id}.wem"] = wem
    preview_bnk, preview_id = soundbank.generate_soundbank(
        f"{song_key}_preview", wem, volume=volume, preview=True)
    files[f"audio/windows/song_{key_lower}_preview.bnk"] = preview_bnk
    files[f"audio/windows/{preview_id}.wem"] = wem

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(container.pack_entries(files))
    return XmlPackage(path=out_path, song_key=song_key, charts=names, warnings=warnings)


def tones_from_game_manifests(entries: dict[str, bytes]) -> dict[str, dict[str, object]]:
    """Every tone (``ToneDto``) of the manifests among ``entries``, by key — the
    gear a game PSARC's own charts carry, handed over as it is."""
    found: dict[str, dict[str, object]] = {}
    for name, raw in entries.items():
        if not name.endswith(".json"):
            continue
        try:
            doc = json.loads(raw)
        except (ValueError, UnicodeDecodeError):
            continue
        for entry in (doc.get("Entries") or {}).values():
            attrs = entry.get("Attributes") if isinstance(entry, dict) else None
            for dto in (attrs or {}).get("Tones") or []:
                if isinstance(dto, dict) and isinstance(dto.get("Key"), str):
                    found.setdefault(dto["Key"], dto)
    return found

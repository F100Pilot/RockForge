"""A song's Rocksmith XMLs and audio, as a set of files to look at and pack.

The page "PSARC a partir de XML do Rocksmith" uploads a song's files at once —
the arrangement XMLs, a vocals XML, the showlights, the audio (a ``.wem`` or a
recording), the PSARC they came from (for its tones and cover) and maybe a
cover image — into one folder. :func:`inspect` says what each file is and
what the build would make of it; :func:`build` packs the ones chosen with
``xml_package``. Every file is read by its CONTENT, never trusted by its name.
"""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from rockforge import i18n
from rockforge.infrastructure.packaging.psarc import manifest
from rockforge.infrastructure.packaging.psarc.xml_package import (
    XmlChart,
    XmlPackage,
    arrangement_name,
    asset_suffix,
    build_xml_psarc,
    tones_from_game_manifests,
)
from rockforge.infrastructure.packaging.psarc.xml_to_sng import xml_to_sng
from rockforge.infrastructure.rsxml.song2014 import (
    MAX_XML_BYTES,
    InstrumentalXml,
    Song2014Error,
    read_instrumental,
    read_vocals,
)

MAX_FILES = 40
PSARC_MAGIC = b"PSAR"
AUDIO_SUFFIXES = (".ogg", ".wav", ".mp3", ".flac", ".m4a", ".opus", ".aac")
_SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]")


class XmlProjectError(ValueError):
    """What the user sent cannot be packed as asked; said in their language."""


def safe_name(name: str, taken: set[str]) -> str:
    """A file name to store an upload under: the base name, letters, digits and
    ``._-`` only, never one already used in the folder."""
    base = _SAFE_NAME.sub("_", Path(name or "file").name)[:120].strip("._") or "file"
    candidate, n = base, 1
    stem, dot, ext = base.rpartition(".")
    while candidate.lower() in taken:
        n += 1
        candidate = f"{stem}_{n}.{ext}" if dot else f"{base}_{n}"
    taken.add(candidate.lower())
    return candidate


def _head(path: Path, n: int = 64) -> bytes:
    with path.open("rb") as fh:
        return fh.read(n)


def _xml_root_tag(path: Path) -> str | None:
    if path.stat().st_size > MAX_XML_BYTES:
        return None
    try:
        for _event, el in ET.iterparse(path, events=("start",)):
            return str(el.tag)
    except ET.ParseError:
        return None
    return None


def classify(path: Path) -> str:
    """``instrumental``/``vocals``/``showlights``/``wem``/``audio``/``psarc``/
    ``image``/``other``, from the file's bytes."""
    head = _head(path)
    if head.startswith(PSARC_MAGIC):
        return "psarc"
    if head.startswith(b"RIFF") and head[8:12] == b"WAVE":
        fmt = head.find(b"fmt ")
        if fmt != -1 and head[fmt + 8:fmt + 10] == b"\xff\xff":
            return "wem"  # Wwise Vorbis: a RIFF WAVE whose format is 0xFFFF
        return "audio"
    if head.startswith((b"OggS", b"fLaC", b"ID3")) or head[4:8] == b"ftyp" or (
        len(head) > 1 and head[0] == 0xFF and head[1] & 0xE0 == 0xE0
    ):
        return "audio"
    if head.startswith(b"\x89PNG") or head.startswith(b"\xff\xd8\xff"):
        return "image"
    stripped = head.lstrip(b"\xef\xbb\xbf \t\r\n")
    if stripped.startswith(b"<"):
        tag = _xml_root_tag(path)
        if tag == "song":
            return "instrumental"
        if tag in ("vocals", "showlights"):
            return tag
    return "other"


def song_prefix(name: str) -> str:
    """The song's key a file is named after: "isthislove_combo1.xml" →
    "isthislove" (Rocksmith names every file of a song ``<key>_<part>``)."""
    stem = Path(name).stem.lower()
    return stem.rsplit("_", 1)[0] if "_" in stem else stem


def _art_name(chart: InstrumentalXml) -> str:
    urn = chart.album_art.strip()
    prefix = "urn:image:dds:"
    return urn[len(prefix):] if urn.startswith(prefix) else ""


@dataclass
class _Sources:
    """What the session's PSARCs and the player's tone collection give."""

    gear: dict[str, dict[str, Any]] = field(default_factory=dict)
    gear_from: dict[str, str] = field(default_factory=dict)
    art: dict[str, dict[int, bytes]] = field(default_factory=dict)
    psarcs: list[dict[str, Any]] = field(default_factory=list)


def _read_psarcs(paths: list[Path], art_names: set[str]) -> _Sources:
    from rockforge.infrastructure.packaging.psarc.container import read_entries

    out = _Sources()
    for path in paths:
        def wanted(name: str) -> bool:
            if name.startswith("manifests/") and name.endswith(".json"):
                return True
            return any(
                name == f"gfxassets/album_art/{art}_{res}.dds"
                for art in art_names for res in (64, 128, 256)
            )

        try:
            entries = read_entries(path, wanted)
        except ImportError as exc:
            raise XmlProjectError(i18n.tr(
                "ler um PSARC precisa do extra [psarc] ({error})",
                "reading a PSARC needs the [psarc] extra ({error})",
            ).format(error=exc)) from exc
        except Exception as exc:  # noqa: BLE001 — an unreadable archive is said, not fatal
            out.psarcs.append({"file": path.name, "error": f"{type(exc).__name__}: {exc}"})
            continue
        gear = tones_from_game_manifests(entries)
        for key, dto in gear.items():
            out.gear.setdefault(key, dto)
            out.gear_from.setdefault(key, "psarc")
        songs = set()
        for name, raw in entries.items():
            if name.endswith(".dds"):
                stem = name.rsplit("/", 1)[-1][:-4]
                art, _, res = stem.rpartition("_")
                if res.isdigit():
                    out.art.setdefault(art, {})[int(res)] = raw
            elif name.endswith(".json"):
                try:
                    doc = json.loads(raw)
                except (ValueError, UnicodeDecodeError):
                    continue
                for entry in (doc.get("Entries") or {}).values():
                    attrs = entry.get("Attributes") if isinstance(entry, dict) else None
                    if isinstance(attrs, dict) and attrs.get("SongKey"):
                        songs.add(str(attrs["SongKey"]))
        out.psarcs.append({"file": path.name, "tones": len(gear), "songs": len(songs)})
    return out


def _collection_gear(names: set[str], have: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Tones the XMLs name that no PSARC of the session carries, from the
    player's own tone collection (Definições scan of the dlc folder)."""
    from rockforge.infrastructure import tone_collection
    from rockforge.infrastructure.packaging.gear.gear_catalogue import tone_from_dict
    from rockforge.infrastructure.packaging.tone_dto import tone_dto

    folded_have = {k.casefold() for k in have}
    missing = {n.casefold() for n in names if n and n.casefold() not in folded_have}
    if not missing:
        return {}
    found: dict[str, dict[str, Any]] = {}
    for row in tone_collection.rows():
        raw = row.get("tone") or {}
        key = str(raw.get("key", ""))
        if key.casefold() not in missing or key in found:
            continue
        tone = tone_from_dict(raw)
        if tone is not None:
            found[key] = tone_dto(tone)
    return found


def _files(folder: Path) -> list[Path]:
    return sorted((p for p in folder.iterdir() if p.is_file()), key=lambda p: p.name.lower())


def inspect(folder: Path) -> dict[str, Any]:
    """What every file of ``folder`` is, and what the build would make of it."""
    files = _files(folder)
    kinds = {p.name: classify(p) for p in files}
    charts: list[dict[str, Any]] = []
    parsed: list[tuple[Path, InstrumentalXml]] = []
    warnings: list[str] = []
    for path in files:
        if kinds[path.name] != "instrumental":
            continue
        try:
            chart = read_instrumental(path)
            model = xml_to_sng(chart)
        except (Song2014Error, ValueError, IndexError, KeyError) as exc:
            charts.append({"file": path.name, "error": str(exc)})
            continue
        parsed.append((path, chart))
        stats = manifest.stats_from_model(model)
        charts.append({
            "file": path.name,
            "arrangement": arrangement_name(chart),
            "levels": len(chart.levels),
            "notes": int(stats["note_count"]),  # type: ignore[call-overload]
            "phrases": len(chart.phrases),
            "title": chart.title, "artist": chart.artist,
            "tones": [n for n in dict.fromkeys([chart.tone_base, *chart.tone_names]) if n],
            "prefix": song_prefix(path.name),
            "bass": chart.is_bass,
        })
    prefixes = Counter(c["prefix"] for c in charts if "prefix" in c)
    song = prefixes.most_common(1)[0][0] if prefixes else ""

    art_names = {_art_name(c) for _p, c in parsed} - {""}
    psarc_paths = [p for p in files if kinds[p.name] == "psarc"]
    sources = _read_psarcs(psarc_paths, art_names)
    tone_names = {t for c in charts for t in c.get("tones", [])}
    extra = _collection_gear(tone_names, sources.gear)
    folded = {k.casefold(): k for k in sources.gear}
    for chart_row in charts:
        statuses = []
        for name in chart_row.get("tones", []):
            key = folded.get(name.casefold())
            if key is not None:
                statuses.append({"name": name, "from": "psarc"})
            elif any(k.casefold() == name.casefold() for k in extra):
                statuses.append({"name": name, "from": "collection"})
            else:
                statuses.append({"name": name, "from": None})
        chart_row["tones"] = statuses

    vocals: list[dict[str, Any]] = []
    for path in files:
        if kinds[path.name] != "vocals":
            continue
        try:
            n = len(read_vocals(path))
        except Song2014Error as exc:
            vocals.append({"file": path.name, "error": str(exc)})
            continue
        same = not song or song_prefix(path.name) == song
        vocals.append({"file": path.name, "syllables": n, "same_song": same})
        if not same:
            warnings.append(i18n.tr(
                "{file} é de outra música ({prefix}, não {song})",
                "{file} belongs to another song ({prefix}, not {song})",
            ).format(file=path.name, prefix=song_prefix(path.name), song=song))
    showlights = [
        {"file": p.name, "same_song": not song or song_prefix(p.name) == song}
        for p in files if kinds[p.name] == "showlights"
    ]
    first = parsed[0][1] if parsed else None
    has_art = any(art in sources.art for art in art_names)
    return {
        "files": [{"name": p.name, "kind": kinds[p.name], "size": p.stat().st_size} for p in files],
        "charts": charts,
        "vocals": vocals,
        "showlights": showlights,
        "audio": [{"file": p.name, "kind": kinds[p.name]} for p in files
                  if kinds[p.name] in ("wem", "audio")],
        "images": [p.name for p in files if kinds[p.name] == "image"],
        "psarcs": sources.psarcs,
        "album_art_in_psarc": has_art,
        "song": {
            "prefix": song,
            "title": first.title if first else "",
            "artist": first.artist if first else "",
            "album": first.album if first else "",
            "year": first.year if first else 0,
        },
        "warnings": warnings,
    }


@dataclass
class BuildChoice:
    charts: list[str]
    audio: str
    vocals: str | None = None
    showlights: str | None = None
    cover: str | None = None
    title: str = ""
    artist: str = ""
    album: str = ""
    year: int = 0


def _member(folder: Path, name: str | None, kinds: dict[str, str], *want: str) -> Path | None:
    if not name:
        return None
    path = folder / name
    if path.name != name or not path.is_file() or kinds.get(name) not in want:
        raise XmlProjectError(i18n.tr(
            "{file} não é um ficheiro deste envio que sirva para isto",
            "{file} is not a file of this upload that can be used for this",
        ).format(file=name))
    return path


def _wem_from(audio: Path, kind: str, workdir: Path,
              wem_converter: Any) -> tuple[bytes, float]:
    """The ``.wem`` to pack and its bus volume. A ``.wem`` goes in as it is
    (measured on a recording beside it when there is one); a recording is
    gained like any RockForge build and converted with the local Wwise."""
    from rockforge.infrastructure.normalize.loudness import calculate_volume

    if kind == "wem":
        siblings = [p for p in audio.parent.iterdir()
                    if p.is_file() and p.suffix.lower() in AUDIO_SUFFIXES and p != audio]
        volume = calculate_volume(siblings[0]) if siblings else 0.0
        return audio.read_bytes(), volume
    if wem_converter is None or not wem_converter.available():
        raise XmlProjectError(i18n.tr(
            "para usar uma gravação em vez de um .wem é preciso o Wwise (Definições → "
            "Software); ou envia o .wem da música",
            "using a recording instead of a .wem needs Wwise (Settings → Software); or "
            "send the song's .wem",
        ))
    from rockforge.infrastructure.normalize.ffmpeg import FfmpegNormalizer

    workdir.mkdir(parents=True, exist_ok=True)
    wav = FfmpegNormalizer().normalize(audio, workdir)
    wem = wem_converter.convert(wav, workdir / "wwise")
    return Path(wem).read_bytes(), calculate_volume(wav)


def build(folder: Path, out_dir: Path, choice: BuildChoice, *,
          app_id: str = manifest.APP_ID, wem_converter: Any = None) -> XmlPackage:
    """Pack what ``choice`` picks out of ``folder`` into ``out_dir``."""
    files = _files(folder)
    kinds = {p.name: classify(p) for p in files}
    if not choice.charts:
        raise XmlProjectError(i18n.tr("escolhe pelo menos um arranjo",
                                      "pick at least one arrangement"))
    charts: list[XmlChart] = []
    for name in choice.charts:
        path = _member(folder, name, kinds, "instrumental")
        assert path is not None
        try:
            charts.append(XmlChart(asset_suffix(path.stem), read_instrumental(path)))
        except Song2014Error as exc:
            raise XmlProjectError(str(exc)) from exc
    audio = _member(folder, choice.audio, kinds, "wem", "audio")
    if audio is None:
        raise XmlProjectError(i18n.tr("escolhe o áudio da música", "pick the song's audio"))
    vocals_path = _member(folder, choice.vocals, kinds, "vocals")
    lights = _member(folder, choice.showlights, kinds, "showlights")
    cover = _member(folder, choice.cover, kinds, "image")

    art_names = {_art_name(c.xml) for c in charts} - {""}
    sources = _read_psarcs([p for p in files if kinds[p.name] == "psarc"], art_names)
    names = {n for c in charts for n in [c.xml.tone_base, *c.xml.tone_names] if n}
    gear = {**sources.gear, **_collection_gear(names, sources.gear)}
    album_art = None
    if cover is None:
        album_art = next((sources.art[a] for a in sorted(art_names) if a in sources.art), None)

    wem, volume = _wem_from(audio, kinds[audio.name], out_dir / "work", wem_converter)
    vocals = read_vocals(vocals_path) if vocals_path else None
    first = charts[0].xml
    key = manifest.song_key_from_title(choice.artist or first.artist, choice.title or first.title)
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.psarc"):
        old.unlink()
    try:
        return build_xml_psarc(
            charts, out_dir / f"{key}_p.psarc", wem=wem,
            title=choice.title, artist=choice.artist, album=choice.album, year=choice.year,
            vocals=vocals, tone_gear=gear,
            showlights=lights.read_bytes() if lights else None,
            album_art=album_art, cover=cover, volume=volume, app_id=app_id,
        )
    except Song2014Error as exc:
        raise XmlProjectError(str(exc)) from exc


SESSION_MAX_AGE_S = 24 * 3600


def sweep_sessions(root: Path, max_age_s: float = SESSION_MAX_AGE_S) -> int:
    """Delete upload sessions under ``root`` untouched for ``max_age_s``.
    Never raises: it runs at startup, where housekeeping must not block."""
    import shutil
    import time

    if not root.is_dir():
        return 0
    removed = 0
    cutoff = time.time() - max_age_s
    for session in root.iterdir():
        try:
            if session.is_dir() and session.stat().st_mtime < cutoff:
                shutil.rmtree(session, ignore_errors=True)
                removed += 1
        except OSError:
            continue
    return removed

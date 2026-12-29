"""The tones of every song in the player's Rocksmith ``dlc`` folder.

DLC Builder's tone collection lists the tones of the songs a player already
has, so a tone heard in game can be reused. Every song's per-arrangement
manifest (``manifests/<…>/<key>_<arr>.json`` inside its ``.psarc``) carries its
``Tones`` as ``ToneDto`` dicts — the same shape ``tone_dto.py`` writes — so
reading them back needs only the archive's TOC and those small manifests
(``container.read_entries``), never its audio. Official DLC, the on-disc
``songs.psarc`` and CDLC all use that one layout.

Each archive is read once: the result is cached in
``work_dir/tone_collection.json`` by path, size and modification time, so a
rescan only opens files that are new or changed. That file reaches tens of MB
for a few thousand songs, so it is parsed, sorted and written as seldom as it
can be: doing it on every poll and every 25 archives made a large library take
longer the more it had read, with the whole app waiting (BUG-0478). The archives
are only ever read. A scan runs on a background thread in the API process (it is plain file
I/O, minutes for a large library, no ML) and reports its progress through
:func:`status`.
"""

from __future__ import annotations

import hashlib
import json
import logging
import math
import os
import re
import sys
import threading
import time
import unicodedata
from collections.abc import Callable
from pathlib import Path
from typing import Any

from rockforge import config
from rockforge._atomic import write_text_atomic
from rockforge.infrastructure._drives import SCAN_BUDGET, SKIP_AT_ROOT, drives

logger = logging.getLogger(__name__)

_PEDAL_SLOTS = (("PrePedal", "pre"), ("PostPedal", "post"), ("Rack", "racks"))
# How often a scan stores what it has: at least this far apart, and never more
# than a twentieth of the time spent writing.
_SAVE_EVERY_S = 10.0
_SAVE_SHARE = 20
_SLOW_ARCHIVE_S = 5.0  # an archive this slow to read is named in the log

_lock = threading.Lock()
_status: dict[str, Any] = {
    "state": "idle", "done": 0, "total": 0, "current": "", "error": "", "saved": 0,
}
_thread: threading.Thread | None = None


def _file() -> Path:
    return config.settings.work_dir / "tone_collection.json"


ROCKSMITH_APP_ID = 221680  # Rocksmith 2014's Steam app id
GAME_EXE = "Rocksmith2014.exe"


def _registry_values(keys: list[tuple[str, str, str]]) -> list[Path]:
    """The folders the Windows registry names under ``keys`` (hive name,
    sub-key, value) — none off Windows or for a key that is not there."""
    if sys.platform != "win32":
        return []
    import winreg

    hives = {"HKCU": winreg.HKEY_CURRENT_USER, "HKLM": winreg.HKEY_LOCAL_MACHINE}
    found: list[Path] = []
    for hive, sub, name in keys:
        try:
            with winreg.OpenKey(hives[hive], sub) as key:
                value, _ = winreg.QueryValueEx(key, name)
        except OSError:
            continue
        if value:
            found.append(Path(os.path.expandvars(str(value))))
    return found


def _steam_roots() -> list[Path]:
    home = Path.home()
    roots = [
        Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Steam",
        Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Steam",
        home / "Library" / "Application Support" / "Steam",
        home / ".steam" / "steam",
        home / ".local" / "share" / "Steam",
    ]
    # Steam installed somewhere else (D:\Steam): the registry says where.
    for path in _registry_values([
        ("HKCU", r"Software\Valve\Steam", "SteamPath"),
        ("HKLM", r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
        ("HKLM", r"SOFTWARE\Valve\Steam", "InstallPath"),
    ]):
        if path not in roots:
            roots.append(path)
    return roots


def _steam_libraries(root: Path) -> list[Path]:
    """The Steam root and every extra library its ``libraryfolders.vdf`` lists
    (a game installed on another drive lives in one of those)."""
    libraries = [root]
    for vdf in (root / "steamapps" / "libraryfolders.vdf", root / "config" / "libraryfolders.vdf"):
        try:
            text = vdf.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for raw in re.findall(r'"path"\s+"([^"]+)"', text):
            path = Path(raw.replace("\\\\", "\\"))
            if path not in libraries:
                libraries.append(path)
    return libraries


def rocksmith_game_folders() -> list[Path]:
    """Every Rocksmith 2014 installation Steam knows about on this machine."""
    found: list[Path] = []
    for root in _steam_roots():
        for library in _steam_libraries(root):
            candidate = library / "steamapps" / "common" / "Rocksmith2014"
            if candidate.is_dir() and candidate not in found:
                found.append(candidate)
    # Steam writes where it installed the game in its uninstall entry.
    uninstall = rf"Microsoft\Windows\CurrentVersion\Uninstall\Steam App {ROCKSMITH_APP_ID}"
    for path in _registry_values([
        ("HKLM", "SOFTWARE\\WOW6432Node\\" + uninstall, "InstallLocation"),
        ("HKLM", "SOFTWARE\\" + uninstall, "InstallLocation"),
        ("HKCU", "Software\\" + uninstall, "InstallLocation"),
    ]):
        if path.is_dir() and path not in found:
            found.append(path)
    return found


def _is_game(folder: Path) -> bool:
    try:
        return (folder / GAME_EXE).is_file()
    except OSError:
        return False


def scan_for_game(roots: list[Path] | None = None, budget: int = SCAN_BUDGET) -> list[Path]:
    """Rocksmith 2014 copies under the drives' roots that Steam does not list
    (a library it forgot, a copy moved by hand): ``X:/Rocksmith2014``,
    ``X:/<folder>/Rocksmith2014`` and ``…/steamapps/common/Rocksmith2014`` one
    or two levels down — only folders holding ``Rocksmith2014.exe``."""
    found: list[Path] = []

    def take(folder: Path) -> None:
        if folder not in found and _is_game(folder):
            found.append(folder)

    for root in drives() if roots is None else roots:
        take(root / "Rocksmith2014")
        try:
            top = [c for c in root.iterdir() if c.is_dir()]
        except OSError:
            continue
        left = budget
        for child in top:
            name = child.name.lower()
            if name in SKIP_AT_ROOT or name.startswith(("$", ".")):
                continue
            if left <= 0:
                break
            left -= 1
            take(child / "Rocksmith2014")
            take(child / "steamapps" / "common" / "Rocksmith2014")
            try:
                grand = [g for g in child.iterdir() if g.is_dir()]
            except OSError:
                continue
            for g in grand[:left]:
                left -= 1
                take(g / "steamapps" / "common" / "Rocksmith2014")
                take(g / "Rocksmith2014")
    return found


def configured_game_folder() -> Path | None:
    """The Rocksmith 2014 folder the user set in Definições, if any."""
    from rockforge import runtime_settings

    return runtime_settings.rocksmith_dir()


def suggested_folder() -> Path | None:
    """Rocksmith 2014's ``dlc`` folder: in the game folder set in Definições,
    else in a Steam library on this machine."""
    configured = configured_game_folder()
    games = ([configured] if configured else []) + rocksmith_game_folders()
    for game in games:
        if (game / "dlc").is_dir():
            return game / "dlc"
    return None


def _gear(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    key = raw.get("Key") or raw.get("PedalKey")
    if not key:
        return None
    knobs = raw.get("KnobValues")
    if not isinstance(knobs, dict):
        knobs = {}
    # A knob with no readable, finite value is left at the catalogue default —
    # a null in one CDLC's manifest used to end the whole scan (BUG-0383).
    read: dict[str, float] = {}
    for k, v in knobs.items():
        try:
            value = float(v)
        except (TypeError, ValueError):
            continue
        if math.isfinite(value):
            read[str(k)] = value
    return {"key": str(key), "knobs": read}


def tone_from_dto(dto: Any) -> dict[str, Any] | None:
    """A Rocksmith ``ToneDto`` (as a manifest carries it) as the tone dict the
    tone editor and ``gear_catalogue.tone_from_dict`` use, or None when it has
    no amp/cabinet the catalogue knows. ``Volume`` is a string in manifests
    (``"-19.5"``) and a number in some older tools; both are read. Pedals stay in
    their slot (PrePedal2 is the second pre-pedal)."""
    from rockforge.infrastructure.packaging.gear.gear_catalogue import tone_from_dict

    if not isinstance(dto, dict) or not isinstance(dto.get("GearList"), dict):
        return None
    gear = dto["GearList"]
    key = str(dto.get("Key") or dto.get("Name") or "").strip()
    if not key:
        return None
    try:
        volume = float(dto.get("Volume"))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        volume = -18.0
    if not math.isfinite(volume):
        volume = -18.0
    descriptors = dto.get("ToneDescriptors")
    tone: dict[str, Any] = {
        "key": key,
        "name": str(dto.get("Name") or key),
        "volume": volume,
        "descriptors": [str(d) for d in descriptors] if isinstance(descriptors, list) else [],
        "amp": _gear(gear.get("Amp")),
        "cabinet": _gear(gear.get("Cabinet")),
    }
    for prefix, slot in _PEDAL_SLOTS:
        tone[slot] = [_gear(gear.get(f"{prefix}{i}")) for i in range(1, 5)]
    try:
        if tone_from_dict(tone) is None:
            return None
    except (KeyError, TypeError, ValueError):
        return None
    return tone


def read_psarc_tones(path: Path) -> dict[str, Any]:
    """``{"tones": [...], "skipped": n}`` for one archive — every distinct tone
    (by key) of its songs, with the song, artist, album and the arrangements
    that use it — or ``{"error": message}`` when it cannot be read."""
    from rockforge.infrastructure.packaging.psarc.container import read_entries

    try:
        entries_read = read_entries(
            path, lambda name: (name.startswith("manifests/") and name.endswith(".json"))
            or name in ("appid.appid", "toolkit.version"),
        )
    except ImportError:
        raise
    except Exception as exc:  # noqa: BLE001 — one bad archive must not stop the scan
        return {"error": f"{type(exc).__name__}: {exc}"}
    # The appid the archive carries, and whether a tool made it: every CDLC tool
    # (the toolkit, DLC Builder, RockForge) writes a toolkit.version, the game's
    # own DLC does not — so an archive without one is (very likely) a DLC the
    # player has, whose appid the game will accept (GitHub issue #20).
    appid = entries_read.get("appid.appid", b"").decode("utf-8", "replace").strip()
    song: dict[str, str] = {}
    manifests = {k: v for k, v in entries_read.items() if k.startswith("manifests/")}
    by_key: dict[str, dict[str, Any]] = {}
    skipped = 0
    for raw in manifests.values():
        try:
            doc = json.loads(raw.decode("utf-8-sig"))
        except (UnicodeDecodeError, ValueError):
            continue
        entries = doc.get("Entries") if isinstance(doc, dict) else None
        if not isinstance(entries, dict):
            continue
        for entry in entries.values():
            attrs = entry.get("Attributes") if isinstance(entry, dict) else None
            if not isinstance(attrs, dict):
                continue
            if not song and attrs.get("SongName"):
                song = {"song": str(attrs.get("SongName") or ""),
                        "artist": str(attrs.get("ArtistName") or "")}
            arrangement = str(attrs.get("ArrangementName") or "")
            tones = attrs.get("Tones")
            for dto in tones if isinstance(tones, list) else []:
                tone = tone_from_dto(dto)
                if tone is None:
                    skipped += 1
                    continue
                row = by_key.setdefault(tone["key"], {
                    "tone": tone,
                    "song": str(attrs.get("SongName") or ""),
                    "artist": str(attrs.get("ArtistName") or ""),
                    "album": str(attrs.get("AlbumName") or ""),
                    "arrangements": [],
                })
                if arrangement and arrangement not in row["arrangements"]:
                    row["arrangements"].append(arrangement)
    return {"tones": list(by_key.values()), "skipped": skipped,
            "appid": appid if appid.isdigit() else "",
            "official": "toolkit.version" not in entries_read, **song}


def _psarcs(
    folder: Path, blocked: list[str] | None = None,
    looking: Callable[[str], None] | None = None,
) -> list[Path]:
    """Every ``.psarc`` under ``folder``, minus a Mac copy (``_m``) of a song
    whose PC copy (``_p``) is beside it — the same song, the same tones.

    A folder that cannot be opened (Windows: "Access is denied") is skipped and
    named in ``blocked``: it used to stop the whole scan (GitHub issue #15), and
    since files are read in name order the collection then held only the
    artists before it. ``looking`` is told each folder as it is opened."""
    found: list[Path] = []

    def refused(exc: OSError) -> None:
        if blocked is not None:
            blocked.append(str(exc.filename or exc))

    seen: set[str] = set()
    for root, dirs, names in os.walk(folder, onerror=refused):
        # A Windows junction is followed like a folder: one that points at a
        # folder above it would be walked round and round.
        real = os.path.realpath(root)
        if real in seen:
            dirs.clear()
            continue
        seen.add(real)
        if looking:
            looking(root)
        dirs.sort()
        found.extend(Path(root) / n for n in names if n.lower().endswith(".psarc"))
    found.sort()
    psarc_names = {p.name.lower() for p in found}
    return [
        p for p in found
        if not (p.stem.lower().endswith("_m") and f"{p.stem[:-2]}_p.psarc".lower() in psarc_names)
    ]


# The stored collection as last read or written, and the lists made from it:
# parsed and sorted once per version of the file. Read-only for everyone.
_memo_lock = threading.RLock()
_memo: dict[str, Any] = {"stamp": None, "data": {}, "rows": None, "texts": None, "artists": None}


def _stamp() -> tuple[str, int, int, int] | None:
    path = _file()
    try:
        st = path.stat()
    except OSError:
        return None
    return str(path), st.st_mtime_ns, st.st_size, st.st_ino


def _remember(stamp: object, data: dict[str, Any]) -> None:
    _memo.update(stamp=stamp, data=data, rows=None, texts=None, artists=None)


def load() -> dict[str, Any]:
    """The stored collection (shared: never change what it returns)."""
    with _memo_lock:
        stamp = _stamp()
        if stamp is None:
            return {}
        if stamp != _memo["stamp"]:
            try:
                data = json.loads(_file().read_text(encoding="utf-8"))
            except (ValueError, OSError):
                return {}
            _remember(stamp, data if isinstance(data, dict) else {})
        kept: dict[str, Any] = _memo["data"]
        return kept


def _write(data: dict[str, Any]) -> None:
    # One record at a time: a single json.dumps of the whole collection keeps
    # every other thread of the app waiting until it is done.
    def text(value: object) -> str:
        return json.dumps(value, ensure_ascii=False)

    head = [f"{text(k)}: {text(v)}" for k, v in data.items() if k != "files"]
    files = [f"{text(k)}: {text(v)}" for k, v in data["files"].items()]
    write_text_atomic(
        _file(), "{" + ", ".join([*head, '"files": {' + ", ".join(files) + "}"]) + "}",
    )
    with _memo_lock:
        _remember(_stamp(), data)


def scan(
    folder: Path, progress: Callable[[int, int, str], None] | None = None,
    saved: Callable[[int], None] | None = None,
) -> dict[str, Any]:
    """Read every archive under ``folder`` not already cached with the same size
    and modification time, drop the ones that are gone, and store the result.
    A scan of a different folder starts from nothing. ``saved`` is told how many
    archives are in the stored collection each time it is written."""
    started = time.monotonic()
    cache = load()
    previous = cache.get("files") if cache.get("folder") == str(folder) else None
    previous = previous if isinstance(previous, dict) else {}
    blocked: list[str] = []
    paths = _psarcs(folder, blocked, (lambda at: progress(0, 0, at)) if progress else None)
    logger.info("tone collection: %d archives found in %.1f s, %d folders refused",
                len(paths), time.monotonic() - started, len(blocked))
    opened = 0
    save_at = time.monotonic() + _SAVE_EVERY_S
    files: dict[str, Any] = {}
    for i, path in enumerate(paths, start=1):
        rel = path.relative_to(folder).as_posix()
        if progress:
            progress(i - 1, len(paths), rel)
        try:
            st = path.stat()
        except OSError as exc:  # no permission, or gone: count it, read the rest
            files[rel] = {"error": f"{type(exc).__name__}: {exc}"}
            continue
        old = previous.get(rel)
        # A record from before the appid was read is read again, once.
        if isinstance(old, dict) and old.get("size") == st.st_size \
                and old.get("mtime") == st.st_mtime and ("appid" in old or "error" in old):
            files[rel] = old
        else:
            opened += 1
            t0 = time.monotonic()
            try:
                read = read_psarc_tones(path)
            except ImportError:
                raise
            except Exception as exc:  # noqa: BLE001 — one odd archive must not end the scan
                read = {"error": f"{type(exc).__name__}: {exc}"}
            files[rel] = {"size": st.st_size, "mtime": st.st_mtime, **read}
            took = time.monotonic() - t0
            if took > _SLOW_ARCHIVE_S:
                logger.warning("tone collection: %s took %.1f s to read", rel, took)
        t0 = time.monotonic()
        if t0 >= save_at:  # a scan cut short keeps what it read
            try:
                _write({"folder": str(folder), "files": {**previous, **files}})
            except OSError:  # the next one, or the last, will do
                logger.warning("tone collection: could not store the scan so far", exc_info=True)
            else:
                if saved:
                    saved(i)
            now = time.monotonic()
            save_at = now + max(_SAVE_EVERY_S, _SAVE_SHARE * (now - t0))
    data = {"folder": str(folder), "scanned_at": time.time(), "files": files,
            "blocked_folders": blocked}
    _write(data)
    logger.info("tone collection: scan done in %.1f s, %d archives, %d opened, %d unreadable",
                time.monotonic() - started, len(files), opened,
                sum(1 for f in files.values() if f.get("error")))
    if saved:
        saved(len(paths))
    if progress:
        progress(len(paths), len(paths), "")
    return data


def status() -> dict[str, Any]:
    with _lock:
        return dict(_status)


def _set(**values: Any) -> None:
    with _lock:
        _status.update(values)


def start_scan(folder: Path) -> bool:
    """Scan ``folder`` on a background thread; False when one is already running."""
    global _thread
    with _lock:
        if _thread is not None and _thread.is_alive():
            return False
        _status.update(state="scanning", done=0, total=0, current="", error="", saved=0)

        def run() -> None:
            try:
                scan(folder, lambda done, total, current: _set(
                    done=done, total=total, current=current), lambda n: _set(saved=n))
                _set(state="done", current="")
            except ImportError:
                _set(state="error", error="psarc")
            except Exception as exc:  # noqa: BLE001 — reported to the UI, not raised
                logger.warning("tone collection scan failed", exc_info=True)
                _set(state="error", error=f"{type(exc).__name__}: {exc}")

        _thread = threading.Thread(target=run, name="tone-collection-scan", daemon=True)
        _thread.start()
    return True


def _fold(text: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFKD", text.casefold()) if not unicodedata.combining(c)
    )


def tone_id(rel: str, key: str) -> str:
    return hashlib.sha1(f"{rel}\n{key}".encode()).hexdigest()[:16]


def rows(data: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Every cached tone as one row (with its archive and a stable id), sorted
    by artist, song and tone name."""
    data = load() if data is None else data
    with _memo_lock:
        if data is _memo["data"]:
            if _memo["rows"] is None:
                _memo["rows"] = _rows(data)
            kept: list[dict[str, Any]] = _memo["rows"]
            return kept
    return _rows(data)


def _rows(data: dict[str, Any]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for rel, info in (data.get("files") or {}).items():
        for row in (info or {}).get("tones") or []:
            tone = row.get("tone") or {}
            out.append({**row, "file": rel, "id": tone_id(rel, str(tone.get("key", "")))})
    out.sort(key=lambda r: (
        _fold(r.get("artist", "")), _fold(r.get("song", "")),
        _fold(str((r.get("tone") or {}).get("name", ""))),
    ))
    return out


def artists(data: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Every artist in the collection with how many songs and tones it has,
    sorted by name. Spellings that differ only in case or accents ("Motörhead",
    "MOTORHEAD") are one artist, shown as its most common spelling."""
    data = load() if data is None else data
    with _memo_lock:
        if data is _memo["data"]:
            if _memo["artists"] is None:
                _memo["artists"] = _artists(data)
            kept: list[dict[str, Any]] = _memo["artists"]
            return kept
    return _artists(data)


def _artists(data: dict[str, Any]) -> list[dict[str, Any]]:
    groups: dict[str, dict[str, Any]] = {}
    for row in rows(data):
        name = str(row.get("artist", "")).strip()
        if not name:
            continue
        group = groups.setdefault(_fold(name), {"spellings": {}, "songs": set(), "tones": 0})
        group["spellings"][name] = group["spellings"].get(name, 0) + 1
        group["songs"].add(_fold(str(row.get("song", ""))))
        group["tones"] += 1
    return [
        {"name": max(g["spellings"], key=g["spellings"].get), "songs": len(g["songs"]),
         "tones": g["tones"]}
        for _, g in sorted(groups.items())
    ]


def search(
    query: str, data: dict[str, Any] | None = None, artist: str = "",
) -> list[dict[str, Any]]:
    """The rows whose song, artist, album, tone name or gear contain every word
    of ``query`` (case and accents ignored), and — when ``artist`` is given —
    that are that artist's (the whole name, case and accents ignored)."""
    words = _fold(query).split()
    wanted = _fold(artist.strip())
    data = load() if data is None else data
    found = rows(data)
    if words:
        with _memo_lock:
            texts = _memo["texts"] if data is _memo["data"] else None
            if texts is None:
                texts = [_haystack(r) for r in found]
                if data is _memo["data"]:
                    _memo["texts"] = texts
        found = [r for r, text in zip(found, texts, strict=True) if all(w in text for w in words)]
    if wanted:
        found = [r for r in found if _fold(str(r.get("artist", "")).strip()) == wanted]
    return found


def _haystack(row: dict[str, Any]) -> str:
    tone = row.get("tone") or {}
    gear = [tone.get("amp"), tone.get("cabinet"),
            *(tone.get("pre") or []), *(tone.get("post") or []), *(tone.get("racks") or [])]
    parts = [row.get("song", ""), row.get("artist", ""), row.get("album", ""),
             str(tone.get("name", "")), str(tone.get("key", "")),
             *(str(g.get("key", "")) for g in gear if isinstance(g, dict))]
    return _fold(" ".join(parts))


# Names for the appids everybody talks about, for when no DLC of the player's
# names them (a CDLC carries its own song's name, not the DLC's).
KNOWN_APP_IDS = {
    "248750": ("Cherub Rock", "Smashing Pumpkins"),
    "492989": ("Drops of Jupiter (Tell Me)", "Train"),
}


def app_ids(data: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Every appid the archives of the last scan carry, once each (GitHub issue
    #20): the song that names it — a DLC of the player's when one has it, else a
    well-known one, else a CDLC that uses it — whether a DLC of the player's
    carries it (``official``: the game will accept it), and how many CDLC use
    it. The player's own DLC first, by artist and song; then the rest, the most
    used first."""
    data = load() if data is None else data
    found: dict[str, dict[str, Any]] = {}
    for rec in (data.get("files") or {}).values():
        if not isinstance(rec, dict) or not str(rec.get("appid") or "").isdigit():
            continue
        appid = str(rec["appid"])
        item = found.setdefault(appid, {
            "app_id": appid, "song": "", "artist": "", "official": False, "cdlc": 0,
            "example": "",
        })
        if rec.get("official"):
            if not item["official"]:
                item.update(song=str(rec.get("song") or ""), artist=str(rec.get("artist") or ""))
            item["official"] = True
        else:
            item["cdlc"] += 1
            if not item["example"] and rec.get("song"):
                item["example"] = f"{rec['song']} — {rec.get('artist') or ''}".rstrip(" —")
    for item in found.values():
        if not item["official"]:
            known = KNOWN_APP_IDS.get(item["app_id"])
            item["song"], item["artist"] = known if known else ("", "")
    return sorted(found.values(), key=lambda i: (
        not i["official"], -i["cdlc"] if not i["official"] else 0,
        _fold(i["artist"]), _fold(i["song"]), i["app_id"],
    ))


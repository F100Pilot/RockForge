"""The tones of the songs in a Rocksmith dlc folder (``tone_collection``)."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from rockforge.infrastructure import tone_collection as tc
from rockforge.infrastructure.packaging.psarc.container import pack_entries, read_entries, unpack


def _tone(key: str, name: str, amp: str = "Amp_MarshallPlexi", **extra: object) -> dict:
    gear: dict = {
        "Amp": {"Type": "Amps", "KnobValues": {"Amp_MarshallPlexi_Bass": 70}, "Key": amp},
        "Cabinet": {"Type": "Cabinets", "KnobValues": {}, "Key": "Cab_Marshall1960a_57_Cone"},
    }
    gear.update(extra)
    return {"GearList": gear, "ToneDescriptors": ["$[35716]CRUNCH"], "NameSeparator": " - ",
            "Volume": "-19.5", "Key": key, "Name": name}


def _manifest(
    arrangement: str, tones: list | None, song: str = "Highway to Hell", artist: str = "AC/DC",
) -> bytes:
    attrs: dict = {"SongName": song, "ArtistName": artist, "AlbumName": "Highway",
                   "ArrangementName": arrangement}
    if tones is not None:
        attrs["Tones"] = tones
    return json.dumps({"Entries": {"ABC": {"Attributes": attrs}},
                       "InsertRoot": "Static.Songs.Entries"}).encode()


def _song_psarc(
    path: Path, song: str = "Highway to Hell", encrypt: bool = False, artist: str = "AC/DC",
) -> Path:
    drive = {"Type": "Pedals", "KnobValues": {"Pedal_SuperDrive_Gain": 61},
             "PedalKey": "Pedal_SuperDrive"}  # older tools wrote PedalKey
    lead = [
        _tone("HTH_Lead", "Lead", PrePedal2=drive),
        _tone("HTH_Clean", "Clean"),
        _tone("HTH_Odd", "Odd", amp="Amp_NotInTheGame"),  # unknown gear: skipped
    ]
    files = {
        "audio/windows/123.wem": os.urandom(200_000),  # several blocks to skip over
        "manifests/songs_dlc_hth/hth_lead.json": _manifest("Lead", lead, song, artist),
        "manifests/songs_dlc_hth/hth_rhythm.json": _manifest(
            "Rhythm", [_tone("HTH_Lead", "Lead")], song, artist,
        ),
        "manifests/songs_dlc_hth/hth_vocals.json": _manifest("Vocals", None, song, artist),
        "manifests/songs_dlc_hth/songs_dlc_hth.hsan": b"{}",
    }
    path.write_bytes(pack_entries(files, encrypt=encrypt))
    return path


def test_only_the_wanted_entries_are_read_and_they_match_a_full_unpack(tmp_path: Path) -> None:
    big = os.urandom(150_000) + b"x" * 70_000  # incompressible blocks then compressible ones
    files = {"a/big.bin": big, "manifests/x.json": b'{"k": 1}', "z.txt": b"z"}
    path = tmp_path / "s.psarc"
    path.write_bytes(pack_entries(files))
    wanted = read_entries(path, lambda n: n.startswith("manifests/"))
    assert wanted == {"manifests/x.json": b'{"k": 1}'}
    assert read_entries(path, lambda n: True) == unpack(path.read_bytes()) == files
    (tmp_path / "no.psarc").write_bytes(b"not an archive at all, really")
    with pytest.raises(ValueError):
        read_entries(tmp_path / "no.psarc", lambda n: True)


def test_the_tones_of_a_song_come_out_of_its_manifests(tmp_path: Path) -> None:
    pytest.importorskip("cryptography")
    result = tc.read_psarc_tones(_song_psarc(tmp_path / "hth_p.psarc", encrypt=True))
    assert result["skipped"] == 1
    by_key = {r["tone"]["key"]: r for r in result["tones"]}
    assert set(by_key) == {"HTH_Lead", "HTH_Clean"}
    lead = by_key["HTH_Lead"]
    assert (lead["song"], lead["artist"], lead["album"]) == ("Highway to Hell", "AC/DC", "Highway")
    assert lead["arrangements"] == ["Lead", "Rhythm"]  # one tone, two charts
    tone = lead["tone"]
    assert tone["volume"] == -19.5 and tone["descriptors"] == ["$[35716]CRUNCH"]
    assert tone["amp"] == {"key": "Amp_MarshallPlexi", "knobs": {"Amp_MarshallPlexi_Bass": 70.0}}
    # the pedal keeps its slot, whichever name the key was written under
    assert tone["pre"][0] is None
    assert tone["pre"][1] == {"key": "Pedal_SuperDrive", "knobs": {"Pedal_SuperDrive_Gain": 61.0}}
    from rockforge.infrastructure.packaging.gear.gear_catalogue import tone_from_dict

    built = tone_from_dict(tone)
    assert built is not None and built.gear.pre_pedals[1].key == "Pedal_SuperDrive"
    assert built.gear.amp.knob_values["Amp_MarshallPlexi_Bass"] == 70.0


def test_an_unreadable_archive_is_noted_not_fatal(tmp_path: Path) -> None:
    (tmp_path / "broken.psarc").write_bytes(b"PSAR" + b"\0" * 10)
    assert "error" in tc.read_psarc_tones(tmp_path / "broken.psarc")


def test_a_rescan_only_reads_what_changed(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(tc.config.settings, "work_dir", tmp_path / "work")
    dlc = tmp_path / "dlc"
    (dlc / "sub").mkdir(parents=True)
    _song_psarc(dlc / "a_p.psarc", "Alpha")
    _song_psarc(dlc / "sub" / "b_p.psarc", "Beta")
    _song_psarc(dlc / "b_m.psarc", "Beta")  # a Mac copy of a song whose PC copy is here
    (dlc / "notes.txt").write_text("x")
    read: list[str] = []
    real = tc.read_psarc_tones
    monkeypatch.setattr(tc, "read_psarc_tones", lambda p: read.append(p.name) or real(p))

    data = tc.scan(dlc)
    assert sorted(read) == ["a_p.psarc", "b_p.psarc"]
    assert sorted(data["files"]) == ["a_p.psarc", "sub/b_p.psarc"]
    assert len(tc.rows()) == 4

    read.clear()
    tc.scan(dlc)
    assert read == []  # nothing changed, nothing opened
    os.utime(dlc / "a_p.psarc", (2, 2))  # same size, saved again
    tc.scan(dlc)
    assert read == ["a_p.psarc"]
    read.clear()
    _song_psarc(dlc / "a_p.psarc", "Alpha 2")
    os.utime(dlc / "a_p.psarc", (1, 1))
    (dlc / "sub" / "b_p.psarc").unlink()
    data = tc.scan(dlc)
    # the changed file is read again, and the Mac copy stands in for the PC
    # copy that is gone; the unchanged-and-gone one is dropped
    assert read == ["a_p.psarc", "b_m.psarc"]
    assert sorted(data["files"]) == ["a_p.psarc", "b_m.psarc"]
    assert {r["song"] for r in tc.rows()} == {"Alpha 2", "Beta"}
    # another folder starts from nothing
    other = tmp_path / "other"
    other.mkdir()
    assert tc.scan(other)["files"] == {}


def test_the_collection_is_searched_by_song_artist_tone_and_gear(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.setattr(tc.config.settings, "work_dir", tmp_path / "work")
    dlc = tmp_path / "dlc"
    dlc.mkdir()
    _song_psarc(dlc / "a_p.psarc", "Canção Açucarada")
    tc.scan(dlc)
    assert {r["tone"]["key"] for r in tc.search("cancao acucarada")} == {"HTH_Lead", "HTH_Clean"}
    assert [r["tone"]["key"] for r in tc.search("superdrive")] == ["HTH_Lead"]
    assert [r["tone"]["key"] for r in tc.search("ac/dc clean")] == ["HTH_Clean"]
    assert tc.search("nothing like it") == []
    ids = {r["id"] for r in tc.rows()}
    assert len(ids) == 2 and all(len(i) == 16 for i in ids)


def test_the_collection_can_be_narrowed_to_one_artist(tmp_path: Path, monkeypatch) -> None:
    """A picker of every artist (songs and tones counted), and a filter on the
    whole name — "AC" must not bring in AC/DC, and spelling variants of one
    artist are one."""
    monkeypatch.setattr(tc.config.settings, "work_dir", tmp_path / "work")
    dlc = tmp_path / "dlc"
    dlc.mkdir()
    _song_psarc(dlc / "a_p.psarc", "Highway to Hell")
    _song_psarc(dlc / "b_p.psarc", "Thunderstruck")
    _song_psarc(dlc / "c_p.psarc", "Ace of Spades", artist="Motörhead")
    _song_psarc(dlc / "d_p.psarc", "Overkill", artist="MOTORHEAD ")
    _song_psarc(dlc / "e_p.psarc", "Something", artist="AC")
    tc.scan(dlc)
    assert tc.artists() == [
        {"name": "AC", "songs": 1, "tones": 2},
        {"name": "AC/DC", "songs": 2, "tones": 4},
        {"name": "Motörhead", "songs": 2, "tones": 4},  # one artist, two spellings
    ]
    acdc = {r["song"] for r in tc.search("", artist="ac/dc")}
    assert acdc == {"Highway to Hell", "Thunderstruck"}
    assert {r["song"] for r in tc.search("", artist="motorhead")} == {"Ace of Spades", "Overkill"}
    assert {r["song"] for r in tc.search("", artist="AC")} == {"Something"}
    # the words still apply inside the artist
    assert [r["song"] for r in tc.search("thunder clean", artist="AC/DC")] == ["Thunderstruck"]
    assert tc.search("", artist="Nobody") == []


def test_steams_default_dlc_folder_is_suggested_when_it_exists(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(tc.Path, "home", lambda: tmp_path)
    monkeypatch.setenv("PROGRAMFILES(X86)", str(tmp_path / "nope"))
    monkeypatch.setenv("PROGRAMFILES", str(tmp_path / "nope"))
    assert tc.suggested_folder() is None
    dlc = tmp_path / ".steam" / "steam" / "steamapps" / "common" / "Rocksmith2014" / "dlc"
    dlc.mkdir(parents=True)
    assert tc.suggested_folder() == dlc


def test_a_folder_or_file_without_permission_is_skipped_not_fatal(
    tmp_path: Path, monkeypatch
) -> None:
    """GitHub issue #15: "The scan failed: PermissionError: [WinError 5] Access is
    denied", and the artists stopped at T — files are read in name order, and one
    that could not be opened ended the scan there. Now it is counted and the scan
    reads on."""
    monkeypatch.setattr(tc.config.settings, "work_dir", tmp_path / "work")
    dlc = tmp_path / "dlc"
    (dlc / "locked").mkdir(parents=True)
    _song_psarc(dlc / "a_p.psarc", "Alpha", artist="ABBA")
    _song_psarc(dlc / "t_p.psarc", "Tango", artist="Toto")
    _song_psarc(dlc / "z_p.psarc", "Zulu", artist="ZZ Top")
    real_walk, real_stat = os.walk, Path.stat

    def walk(top, onerror=None, **kw):  # the "locked" folder refuses to be listed
        for root, dirs, files in real_walk(top, onerror=onerror, **kw):
            if "locked" in dirs:
                dirs.remove("locked")
                onerror(PermissionError(13, "Access is denied", str(Path(root) / "locked")))
            yield root, dirs, files

    def stat(self, *a, **kw):  # and t_p.psarc cannot be opened
        if self.name == "t_p.psarc":
            raise PermissionError(13, "Access is denied", str(self))
        return real_stat(self, *a, **kw)

    monkeypatch.setattr(tc.os, "walk", walk)
    monkeypatch.setattr(Path, "stat", stat)
    data = tc.scan(dlc)
    assert data["blocked_folders"] == [str(dlc / "locked")]
    assert "error" in data["files"]["t_p.psarc"]
    assert [a["name"] for a in tc.artists()] == ["ABBA", "ZZ Top"]  # Z after the refusal


def _appid_psarc(path: Path, song: str, artist: str, appid: str | None, cdlc: bool) -> Path:
    files = {"manifests/songs_dlc_x/x_lead.json": _manifest("Lead", [], song, artist)}
    if appid is not None:
        files["appid.appid"] = appid.encode()
    if cdlc:  # every CDLC tool writes one; the game's own DLC does not
        files["toolkit.version"] = b"Toolkit version: 2.9.2.1-5df928a5"
    path.write_bytes(pack_entries(files))
    return path


def test_the_appids_of_the_dlc_folder_are_listed_the_players_own_dlc_first(
    tmp_path: Path, monkeypatch,
) -> None:
    """GitHub issue #20: every .psarc carries the appid of the DLC the game
    checks ownership of. An archive no CDLC tool made is a DLC of the player's,
    named by its own song; CDLC are grouped by the appid they reuse."""
    monkeypatch.setattr(tc.config.settings, "work_dir", tmp_path / "work")
    dlc = tmp_path / "dlc"
    dlc.mkdir()
    _appid_psarc(dlc / "zep_p.psarc", "Kashmir", "Led Zeppelin", "222140", cdlc=False)
    _appid_psarc(dlc / "a_p.psarc", "Song A", "Band A", "248750", cdlc=True)
    _appid_psarc(dlc / "b_p.psarc", "Song B", "Band B", "248750", cdlc=True)
    _appid_psarc(dlc / "c_p.psarc", "Song C", "Band C", "555555", cdlc=True)
    _appid_psarc(dlc / "d_p.psarc", "Song D", "Band D", None, cdlc=True)  # carries none

    record = tc.read_psarc_tones(dlc / "zep_p.psarc")
    assert (record["appid"], record["official"], record["song"]) == ("222140", True, "Kashmir")
    tc.scan(dlc)
    assert tc.app_ids() == [
        {"app_id": "222140", "song": "Kashmir", "artist": "Led Zeppelin", "official": True,
         "cdlc": 0, "example": ""},
        # a well-known appid is named for its DLC, not for a CDLC that reuses it
        {"app_id": "248750", "song": "Cherub Rock", "artist": "Smashing Pumpkins",
         "official": False, "cdlc": 2, "example": "Song A — Band A"},
        {"app_id": "555555", "song": "", "artist": "", "official": False, "cdlc": 1,
         "example": "Song C — Band C"},
    ]


def test_a_scan_from_before_the_appid_was_read_reads_each_file_again_once(
    tmp_path: Path, monkeypatch,
) -> None:
    monkeypatch.setattr(tc.config.settings, "work_dir", tmp_path / "work")
    dlc = tmp_path / "dlc"
    dlc.mkdir()
    path = _appid_psarc(dlc / "a_p.psarc", "Song A", "Band A", "248750", cdlc=True)
    st = path.stat()
    old = {"size": st.st_size, "mtime": st.st_mtime, "tones": [], "skipped": 0}
    tc._write({"folder": str(dlc), "files": {"a_p.psarc": old}})
    read: list[str] = []
    real = tc.read_psarc_tones
    monkeypatch.setattr(tc, "read_psarc_tones", lambda p: read.append(p.name) or real(p))
    tc.scan(dlc)
    assert read == ["a_p.psarc"]
    assert [i["app_id"] for i in tc.app_ids()] == ["248750"]
    tc.scan(dlc)
    assert read == ["a_p.psarc"]  # now cached with its appid


def test_an_odd_manifest_skips_its_tone_never_the_scan(tmp_path: Path, monkeypatch) -> None:
    """A null knob, a number where the descriptors go or Entries as a list — one
    such CDLC ended the whole scan, the same failure as GitHub issue #15 for a
    folder it could not open (BUG-0383). The odd tone is skipped or read without
    the odd field; every other song is still listed."""
    monkeypatch.setattr(tc.config.settings, "work_dir", tmp_path / "work")
    dlc = tmp_path / "dlc"
    dlc.mkdir()
    null_knob = _tone("Odd_Null", "Null")
    null_knob["GearList"]["Amp"]["KnobValues"] = {"Amp_MarshallPlexi_Bass": None}
    odd = {
        "manifests/a/a_lead.json": _manifest("Lead", [null_knob], "Odd One", "Odd Band"),
        "manifests/a/a_bass.json": json.dumps(
            {"Entries": [{"Attributes": {"Tones": [1]}}]}).encode(),
        "manifests/a/a_rhythm.json": _manifest(
            "Rhythm", [{**_tone("Odd_Desc", "Desc"), "ToneDescriptors": 7}, "x", None],
            "Odd One", "Odd Band"),
    }
    (dlc / "a_p.psarc").write_bytes(pack_entries(odd))
    _song_psarc(dlc / "b_p.psarc", "Beta", artist="Bravo")

    data = tc.scan(dlc)
    keys = {t["tone"]["key"] for t in data["files"]["a_p.psarc"]["tones"]}
    assert keys == {"Odd_Null", "Odd_Desc"}
    assert "error" not in data["files"]["b_p.psarc"]
    assert {a["name"] for a in tc.artists()} == {"Odd Band", "Bravo"}


def _crafted_psarc(name: bytes, block: bytes, length: int, toc_length: int | None = None) -> bytes:
    """A two-entry PSARC written by hand: the name block, then one entry of
    ``length`` bytes stored as the single ``block`` (zlib or raw)."""
    import struct

    from rockforge.infrastructure.packaging.psarc import container as c

    toc = c.HEADER_SIZE + 2 * c.TOC_ENTRY_SIZE + 2 * 2
    rows = b""
    offset = toc
    for zindex, size, data in ((0, len(name), name), (1, length, block)):
        rows += b"\0" * 16 + struct.pack(">I", zindex) + c._uint40(size) + c._uint40(offset)
        offset += len(data)
    header = c.MAGIC + struct.pack(">HH", 1, 4) + c.COMPRESSION + struct.pack(
        ">IIIII", toc if toc_length is None else toc_length, c.TOC_ENTRY_SIZE, 2, c.BLOCK_SIZE, 0
    )
    return header + rows + struct.pack(">HH", len(name), len(block)) + name + block


def test_an_archive_from_the_dlc_folder_cannot_make_us_inflate_or_read_past_it(
    tmp_path: Path,
) -> None:
    import tracemalloc
    import zlib

    # One block of zlib (58 KB) that inflates to 60 MB.
    bomb = zlib.compress(b"\0" * 60_000_000, 9)
    path = tmp_path / "bomb.psarc"
    path.write_bytes(_crafted_psarc(b"manifests/x.json", bomb, 65_536))
    tracemalloc.start()
    entries = read_entries(path, lambda n: True)
    peak = tracemalloc.get_traced_memory()[1]
    tracemalloc.stop()
    assert len(entries["manifests/x.json"]) == 65_536
    assert peak < 8_000_000

    # An entry that declares more than the file holds, or a TOC shorter than its
    # own header: refused as an unreadable archive, never another error.
    path.write_bytes(_crafted_psarc(b"manifests/x.json", b"{}", 10_000_000))
    with pytest.raises(ValueError):
        read_entries(path, lambda n: True)
    path.write_bytes(_crafted_psarc(b"manifests/x.json", b"{}", 2, toc_length=8))
    with pytest.raises(ValueError):
        read_entries(path, lambda n: True)


def _many(folder: Path, count: int) -> Path:
    for i in range(count):
        sub = folder / f"Artist {i % 7}"
        sub.mkdir(parents=True, exist_ok=True)
        (sub / f"s{i}_p.psarc").write_bytes(b"x")
    return folder


def _fake_read(path: Path) -> dict:
    tone = {"key": path.stem, "name": path.stem, "amp": {"key": "Amp_MarshallPlexi", "knobs": {}}}
    return {"tones": [{"tone": tone, "song": path.stem, "artist": path.parent.name,
                       "album": "", "arrangements": ["Lead"]}], "skipped": 0, "appid": ""}


def test_a_large_library_is_not_stored_and_listed_again_and_again(
    tmp_path: Path, monkeypatch
) -> None:
    """The whole collection used to be written every 25 archives and parsed and
    sorted on every poll, so a library of thousands never seemed to end."""
    monkeypatch.setattr(tc.config.settings, "work_dir", tmp_path / "work")
    monkeypatch.setattr(tc, "read_psarc_tones", _fake_read)
    writes: list[int] = []
    write = tc._write
    monkeypatch.setattr(tc, "_write", lambda d: writes.append(len(d["files"])) or write(d))
    built: list[int] = []
    rows = tc._rows
    monkeypatch.setattr(tc, "_rows", lambda d: built.append(1) or rows(d))

    tc.scan(_many(tmp_path / "dlc", 120))
    assert writes == [120]
    for _ in range(5):  # what the page asks for, over and over
        assert len(tc.search("", tc.load())) == 120 and len(tc.artists(tc.load())) == 7
    assert len(tc.search("s11", tc.load())) == 11  # s11, s110…s119
    assert len(tc.search("s11", tc.load(), "artist 4")) == 2  # s11 and s116
    assert built == [1]
    # the stored file is still the whole collection, and a newer one is read again
    stored = json.loads(tc._file().read_text(encoding="utf-8"))
    assert len(stored["files"]) == 120 and stored["folder"] == str(tmp_path / "dlc")
    tc._file().write_text('{"files": {}}', encoding="utf-8")
    assert tc.rows() == []


def test_a_long_scan_stores_what_it_has_and_a_failed_store_does_not_end_it(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.setattr(tc.config.settings, "work_dir", tmp_path / "work")
    monkeypatch.setattr(tc, "read_psarc_tones", _fake_read)
    monkeypatch.setattr(tc, "_SAVE_EVERY_S", 0.0)
    monkeypatch.setattr(tc, "_SAVE_SHARE", 0)
    write = tc._write
    tried: list[int] = []

    def held_once(data: dict) -> None:
        tried.append(len(data["files"]))
        if len(tried) == 1:
            raise PermissionError("[WinError 5] Access is denied")
        write(data)

    monkeypatch.setattr(tc, "_write", held_once)
    saved: list[int] = []
    data = tc.scan(_many(tmp_path / "dlc", 4), saved=saved.append)
    assert tried == [1, 2, 3, 4, 4] and saved == [2, 3, 4, 4]
    assert len(data["files"]) == 4


def test_a_folder_that_leads_back_to_itself_is_walked_once(tmp_path: Path, monkeypatch) -> None:
    """A Windows junction to a folder above it: Python 3.11 walks into it. A
    symbolic link os.walk does not recognise as one stands in for it here."""
    dlc = _many(tmp_path / "dlc", 3)
    (dlc / "Artist 0" / "all").symlink_to(dlc, target_is_directory=True)
    monkeypatch.setattr(os.path, "islink", lambda p: False)
    looked: list[str] = []
    assert len(tc._psarcs(dlc, looking=looked.append)) == 3
    assert len(looked) == 4  # dlc and its three folders


def test_a_store_held_open_for_a_moment_is_waited_for(tmp_path: Path, monkeypatch) -> None:
    from rockforge import _atomic

    monkeypatch.setattr(_atomic, "_REPLACE_WAIT_S", 0)
    replace, tries = os.replace, []

    def busy(src: object, dst: object) -> None:
        tries.append(1)
        if len(tries) < 4:
            raise PermissionError("[WinError 5] Access is denied")
        replace(src, dst)  # type: ignore[arg-type]

    monkeypatch.setattr(_atomic.os, "replace", busy)
    _atomic.write_text_atomic(tmp_path / "a.json", "{}")
    assert (tmp_path / "a.json").read_text() == "{}" and len(tries) == 4
    monkeypatch.setattr(_atomic.os, "replace", lambda *a: (_ for _ in ()).throw(PermissionError()))
    with pytest.raises(PermissionError):
        _atomic.write_text_atomic(tmp_path / "b.json", "{}")
    assert [p.name for p in tmp_path.iterdir()] == ["a.json"]  # no temporary file left

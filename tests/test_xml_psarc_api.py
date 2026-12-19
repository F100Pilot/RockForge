"""The page "PSARC a partir de XML": upload a song's Rocksmith files, see what
each is, build the PSARC, download it, put it in the game. All invented."""

from __future__ import annotations

import importlib
import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from tests.test_xml_import import SONG, VOCALS

from rockforge.infrastructure.packaging.psarc import container, xml_project

pytest.importorskip("cryptography")

# A Wwise Vorbis header: a RIFF WAVE whose format tag is 0xFFFF.
WEM = b"RIFF" + (100).to_bytes(4, "little") + b"WAVEfmt " + (16).to_bytes(4, "little") \
    + b"\xff\xff" + bytes(80)


@pytest.fixture()
def client(tmp_path, monkeypatch) -> Iterator[TestClient]:
    monkeypatch.setenv("ROCKFORGE_DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("ROCKFORGE_WORK_DIR", str(tmp_path / "work"))
    import rockforge.config as config
    importlib.reload(config)
    import rockforge.interfaces.api.app as app_module
    importlib.reload(app_module)
    with TestClient(app_module.app) as c:
        yield c


def _xml(arr: str, lead: int = 1, bass: int = 0, route: int = 1) -> bytes:
    return SONG.format(arr=arr, lead=lead, bass=bass, route=route).encode()


def _files() -> list[tuple[str, tuple[str, bytes]]]:
    return [
        ("files", ("invented_combo1.xml", _xml("Combo"))),
        ("files", ("invented_bass.xml", _xml("Bass", lead=0, bass=1, route=4))),
        ("files", ("invented_vocals.xml", VOCALS.encode())),
        ("files", ("other_vocals.xml", VOCALS.encode())),
        ("files", ("123.wem", WEM)),
        ("files", ("notes.txt", b"hello")),
    ]


def test_each_file_is_known_by_its_bytes(tmp_path: Path) -> None:
    named = {
        "a.xml": _xml("Lead"), "b.xml": VOCALS.encode(),
        "c.xml": b'<?xml version="1.0"?><showlights count="0"></showlights>',
        "d.wem": WEM, "e.ogg": b"OggS" + bytes(60), "f.psarc": b"PSAR" + bytes(60),
        "g.png": b"\x89PNG" + bytes(60), "h.wem": b"not audio at all",
        # A name says nothing: a PNG called .xml is an image.
        "i.xml": b"\x89PNG" + bytes(60),
    }
    for name, data in named.items():
        (tmp_path / name).write_bytes(data)
    kinds = {n: xml_project.classify(tmp_path / n) for n in named}
    assert kinds == {
        "a.xml": "instrumental", "b.xml": "vocals", "c.xml": "showlights", "d.wem": "wem",
        "e.ogg": "audio", "f.psarc": "psarc", "g.png": "image", "h.wem": "other",
        "i.xml": "image",
    }


def test_a_songs_xmls_are_uploaded_inspected_and_built_into_a_psarc(client: TestClient) -> None:
    r = client.post("/xml-psarc/inspect", files=_files())
    assert r.status_code == 200, r.text
    d = r.json()
    assert [(c["file"], c["arrangement"], c["notes"]) for c in d["charts"]] == [
        ("invented_bass.xml", "Bass", 4), ("invented_combo1.xml", "Combo", 4)]
    assert [(v["file"], v["same_song"]) for v in d["vocals"]] == [
        ("invented_vocals.xml", True), ("other_vocals.xml", False)]
    assert d["warnings"] and "other_vocals.xml" in d["warnings"][0]
    assert d["audio"] == [{"file": "123.wem", "kind": "wem"}]
    assert d["song"]["title"] == "Invented Song"
    token = d["token"]
    assert client.get(f"/xml-psarc/{token}").json()["charts"] == d["charts"]

    # Nothing built yet.
    assert client.get(f"/xml-psarc/{token}/psarc").status_code == 409
    body = {"charts": ["invented_combo1.xml", "invented_bass.xml"], "audio": "123.wem",
            "vocals": "invented_vocals.xml", "title": "My Title", "artist": "Me"}
    r = client.post(f"/xml-psarc/{token}/build", json=body)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["name"] == "MeMyTitle_p.psarc" and out["charts"] == ["Combo 1", "Bass"]
    data = client.get(out["download"])
    assert data.status_code == 200 and data.content[:4] == b"PSAR"
    entries = container.unpack(data.content)
    assert "songs/bin/generic/memytitle_vocals.sng" in entries
    assert WEM in entries.values()
    manifest = json.loads(entries["manifests/songs_dlc_memytitle/memytitle_combo1.json"])
    attrs = next(iter(manifest["Entries"].values()))["Attributes"]
    assert attrs["SongName"] == "My Title" and attrs["ArtistName"] == "Me"


def test_only_this_uploads_files_can_be_chosen(client: TestClient) -> None:
    token = client.post("/xml-psarc/inspect", files=_files()).json()["token"]
    for body in (
        {"charts": ["../../test.db"], "audio": "123.wem"},
        {"charts": ["invented_combo1.xml"], "audio": "notes.txt"},
        {"charts": ["invented_combo1.xml"], "audio": "invented_bass.xml"},
        {"charts": ["123.wem"], "audio": "123.wem"},
    ):
        r = client.post(f"/xml-psarc/{token}/build", json=body)
        assert r.status_code == 422, body
    empty = {"charts": [], "audio": "x"}
    assert client.post(f"/xml-psarc/{token}/build", json=empty).status_code == 422
    # A token that is not one is never a path.
    assert client.get("/xml-psarc/..%2F..%2Fwork/psarc").status_code == 404
    assert client.get("/xml-psarc/" + "0" * 32).status_code == 404


def test_too_many_files_are_refused(client: TestClient, monkeypatch) -> None:
    monkeypatch.setattr(xml_project, "MAX_FILES", 2)
    assert client.post("/xml-psarc/inspect", files=_files()).status_code == 422


def test_the_built_psarc_goes_into_the_game(
    client: TestClient, tmp_path: Path, monkeypatch
) -> None:
    from rockforge.infrastructure import game_install

    token = client.post("/xml-psarc/inspect", files=_files()).json()["token"]
    client.post(f"/xml-psarc/{token}/build",
                json={"charts": ["invented_combo1.xml"], "audio": "123.wem"})
    monkeypatch.setattr(game_install, "dlc_folder", lambda: None)
    assert client.post(f"/xml-psarc/{token}/install").status_code == 404
    dlc = tmp_path / "dlc"
    dlc.mkdir()
    monkeypatch.setattr(game_install, "dlc_folder", lambda: dlc)
    r = client.post(f"/xml-psarc/{token}/install")
    assert r.status_code == 200, r.text
    assert Path(r.json()["path"]).parent == dlc / game_install.SUBFOLDER
    assert Path(r.json()["path"]).is_file()


def test_upload_sessions_left_for_a_day_are_swept(tmp_path: Path) -> None:
    import os
    import time

    old, new = tmp_path / ("a" * 32), tmp_path / ("b" * 32)
    for d in (old, new):
        (d / "files").mkdir(parents=True)
    past = time.time() - xml_project.SESSION_MAX_AGE_S - 60
    os.utime(old, (past, past))
    assert xml_project.sweep_sessions(tmp_path) == 1
    assert not old.exists() and new.exists()
    assert xml_project.sweep_sessions(tmp_path / "missing") == 0

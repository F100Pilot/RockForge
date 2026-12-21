"""Text Rocksmith's font can draw (domain.game_text)."""

from __future__ import annotations

import json
import struct
from pathlib import Path

from rockforge.domain.arrangement import ArrangementKind
from rockforge.domain.game_text import GAME_CHARS, game_text, missing_chars

BIN = (Path(__file__).resolve().parents[1] / "src" / "rockforge" / "infrastructure"
       / "packaging" / "psarc" / "vocals_symbols.bin")


def test_the_characters_are_the_games_own_lyric_font_table() -> None:
    data = BIN.read_bytes()
    off = 4 + struct.unpack_from("<i", data, 0)[0] * 32
    off += 4 + struct.unpack_from("<i", data, off)[0] * 144
    count = struct.unpack_from("<i", data, off)[0]
    off += 4
    table = set()
    for _ in range(count):
        table.add(data[off:off + 12].split(b"\0")[0].decode())
        off += 44
    table.discard("\uffff")  # the table's placeholder entry
    assert set(GAME_CHARS) == table


def test_a_letter_the_font_lacks_loses_only_its_mark() -> None:
    """The user's song showed «Que N▯o Aprendeu a Morrer» in the game."""
    assert game_text("Que Não Aprendeu a Morrer") == "Que Nao Aprendeu a Morrer"
    assert game_text("Leões, CORAÇÃO, Ímpeto") == "Leoes, CORAÇAO, Impeto"
    assert game_text("“Olá” – dá") == '"Olá" - dá'
    assert game_text("áâàçéêóôúñ Ü") == "áâàçéêóôúñ Ü"
    assert game_text("東京") == "??"
    assert missing_chars("Não são") == [("ã", "a")]


def test_the_psarc_shows_the_game_what_its_font_can_draw(tmp_path: Path) -> None:
    from rockforge.application.ports import VocalEvent
    from rockforge.domain.arrangement import Arrangement, SongMetadata
    from rockforge.domain.music import Beat, TabNote, TempoMap, Tuning
    from rockforge.infrastructure.packaging.psarc import container, sng
    from rockforge.infrastructure.packaging.psarc.crypto import unpack_sng
    from rockforge.infrastructure.packaging.psarc.packer import NativePsarcPacker

    arr = Arrangement(
        kind=ArrangementKind.COMBINED,
        metadata=SongMetadata(title="Que Não Aprendeu", artist="Fração", album="Lições",
                              song_length=10.0),
        tuning=Tuning(),
        tempo_map=TempoMap(beats=(Beat(time=0.0, measure=1), Beat(time=0.5, measure=-1)),
                           average_bpm=120.0),
        notes=[TabNote(string=0, fret=2, time=0.0, sustain=0.5)],
    )
    audio = tmp_path / "audio.wav"
    audio.write_bytes(b"RIFF....WAVEfmt ")
    result = NativePsarcPacker(wem_converter=None).package(
        [arr], audio, tmp_path / "bundle",
        vocals=[VocalEvent(time=1.0, length=0.5, lyric="não+")])
    entries = container.unpack(result.psarc_path.read_bytes())
    manifest_name = next(k for k in entries if k.endswith(".json") and "vocals" not in k)
    attrs = next(iter(json.loads(entries[manifest_name])["Entries"].values()))["Attributes"]
    assert (attrs["SongName"], attrs["ArtistName"], attrs["AlbumName"]) == (
        "Que Nao Aprendeu", "Fraçao", "Liçoes")
    vocals_sng = next(k for k in entries if k.endswith("_vocals.sng"))
    assert sng.read_sng(unpack_sng(entries[vocals_sng])).vocals[0].lyric == "nao+"
    # DLC Builder's files keep the original text.
    bundle = tmp_path / "bundle"
    assert "Que Não Aprendeu" in next(bundle.glob("arrangement_combined.xml")).read_text("utf-8")
    assert "não+" in (bundle / "arrangement_vocals.xml").read_text("utf-8")

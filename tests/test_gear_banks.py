"""The gear chains read from the player's own game (gear_banks): Wwise banks built
here byte by byte in the layout the game's version-91 banks use — no game file
is in the repository."""

from __future__ import annotations

import json
import struct
from pathlib import Path

import pytest

from rockforge.infrastructure.packaging.gear import gear_banks as gb


def _band(kind: int, gain: float, freq: float, q: float, on: bool) -> bytes:
    return struct.pack("<IfffB", kind, gain, freq, q, int(on))


def _gd_blob(drive: float = 50.0, distortion: int = 1) -> bytes:
    bands = b"".join(
        [
            _band(1, 3.0, 400.0, 0.8, True),
            _band(0, 0, 1000, 1, False),
            _band(0, 0, 1000, 1, False),
            _band(2, -2.0, 5000.0, 0.7, True),
            _band(0, 0, 1000, 1, False),
            _band(0, 0, 1000, 1, False),
        ]
    )
    return bands + struct.pack("<Ifffff", distortion, drive, 60.0, 0.0, -3.0, 100.0)


def _fx(
    oid: int,
    plugin: int,
    blob: bytes,
    rtpcs: list[tuple[int, int, int, list[tuple[float, float, int]]]],
) -> bytes:
    body = struct.pack("<III", oid, plugin, len(blob)) + blob + b"\x00"
    body += struct.pack("<H", len(rtpcs))
    for rid, param, scaling, pts in rtpcs:
        body += struct.pack("<IBBIBH", rid, 0, param, 0x1234, scaling, len(pts))
        body += b"".join(struct.pack("<ffI", *p) for p in pts)
    return bytes([18]) + struct.pack("<I", len(body)) + body


def _bank(objects: list[bytes], version: int = 91) -> bytes:
    bkhd = struct.pack("<II", version, 0x1234) + b"\x00" * 16
    hirc = struct.pack("<I", len(objects)) + b"".join(objects)
    return (
        b"BKHD"
        + struct.pack("<I", len(bkhd))
        + bkhd
        + b"HIRC"
        + struct.pack("<I", len(hirc))
        + hirc
    )


MANIFEST = {
    "Key": "Amp_Test",
    "SoundBank": "amp_test.bnk",
    "Effects": [
        {"Name": "Amp_Test_0"},
        {"Name": "Amp_Test_1", "Name_MacOS": "MacOS_Amp_Test_1"},
        {"Name": "Amp_Test_2"},
    ],
    "Knobs": [
        {"RTPC": "Amp_Test_Gain", "Name": "Gain"},
        {"RTPC": "Amp_Test_Bass", "Name": "Bass"},
        {"RTPC": "0", "Index": 3},
    ],
}


def _amp_bank() -> bytes:
    gain, bass = gb.fnv1("Amp_Test_Gain"), gb.fnv1("Amp_Test_Bass")
    return _bank(
        [
            _fx(
                gb.fnv1("Amp_Test_0"),
                gb.GUITAR_DISTORTION,
                _gd_blob(distortion=0),
                [(bass, 1, 2, [(0.0, -0.75, 4), (100.0, 0.0, 4)])],
            ),
            _fx(
                gb.fnv1("Amp_Test_1"),
                0x00091033,
                b"\x00" * 152,
                [(gain, 12, 0, [(0.0, 0.0, 4), (100.0, 1.0, 4)])],
            ),
            _fx(
                gb.fnv1("MacOS_Amp_Test_1"),
                gb.GUITAR_DISTORTION,
                _gd_blob(distortion=4),
                [
                    (gain, 61, 0, [(0.0, 0.0, 8), (100.0, 70.0, 4)]),
                    (0xDEADBEEF, 64, 2, [(0.0, 0.0, 4)]),
                ],
            ),
            _fx(gb.fnv1("Amp_Test_2"), 0x006E1003, b"\x00" * 139, []),
        ]
    )


def test_a_gear_chain_is_its_effects_in_order_with_their_values_and_knob_curves() -> None:
    model = gb.gear_model(MANIFEST, _amp_bank())
    kinds = [(e["kind"], e.get("via")) for e in model["effects"]]
    # the undecodable iZotope stage is read from the game's own macOS equivalent
    assert kinds == [
        ("guitar_distortion", None),
        ("guitar_distortion", "macos"),
        ("mcdsp_futzbox", None),
    ]
    first, second, _ = model["effects"]
    assert first["params"]["bands"][0] == {
        "type": 1,
        "gain": 3.0,
        "freq": 400.0,
        "q": pytest.approx(0.8),
        "on": True,
    }
    assert second["params"]["distortion"] == 4 and second["params"]["output"] == -3.0
    # curves keyed by the knob's RTPC name (the catalogue's knob key); an RTPC
    # that is not one of the gear's knobs is left out
    assert [(c["knob"], c["param"], c["scaling"]) for c in second["curves"]] == [
        ("Amp_Test_Gain", 61, 0)
    ]
    assert first["curves"][0]["points"] == [[0.0, -0.75, 4], [100.0, 0.0, 4]]


def test_a_bank_of_another_version_or_a_bad_manifest_is_skipped_not_fatal() -> None:
    with pytest.raises(gb.BankError):
        list(gb.fx_objects(_bank([], version=88)))
    files = {
        "manifests/gears/gear_amp_test.json": json.dumps(
            {"Entries": {"x": {"Attributes": MANIFEST}}}
        ).encode(),
        "manifests/gears/gear_broken.json": b'{"Entries": ,}',
        "audio/windows/amp_test.bnk": _amp_bank(),
    }
    gears = gb.read_gear_models(lambda wanted: {n: b for n, b in files.items() if wanted(n)})
    assert list(gears) == ["Amp_Test"]


def test_the_chains_are_kept_in_the_work_folder_until_the_game_changes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    game = tmp_path / "game"
    game.mkdir()
    (game / "gears.psarc").write_bytes(b"x" * 10)
    calls = []

    def fake_read(path: Path, wanted):  # noqa: ANN001
        calls.append(path)
        return {}

    import rockforge.infrastructure.packaging.psarc.container as container

    monkeypatch.setattr(container, "read_entries", fake_read)
    cache = tmp_path / "work" / "gear_model.json"
    assert gb.gear_models_for(game, cache) == {}
    assert gb.gear_models_for(game, cache) == {}
    assert len(calls) == 2  # manifests + banks, read once
    (game / "gears.psarc").write_bytes(b"y" * 11)  # the game changed
    gb.gear_models_for(game, cache)
    assert len(calls) == 4


def test_the_time_and_level_effects_read_their_values_in_their_units() -> None:
    # A chorus (Wwise Flanger): 13 ms delay, mixed 40 %, LFO triangle at 1.5 Hz.
    flanger = struct.pack(
        "<ffffffIffIffffBBB",
        13.0,
        0.0,
        -1.0,
        0.0,
        4.5,
        1.5,
        1,
        0.0,
        50.0,
        0,
        0.0,
        90.0,
        -2.0,
        40.0,
        1,
        0,
        0,
    )
    assert gb.decode_params(gb.FLANGER, flanger) == {
        "delay": 13.0,
        "dry": 0.0,
        "ffwd": -1.0,
        "fback": 0.0,
        "depth": 4.5,
        "freq": 1.5,
        "waveform": 1,
        "smooth": 0.0,
        "pwm": 50.0,
        "phase_spread": 90.0,
        "output": -2.0,
        "mix": 40.0,
    }
    tremolo = struct.pack("<ffIffffff", 80.0, 6.0, 2, 0.0, 50.0, 0, 0, 0, -4.0) + b"\x00\x00"
    assert gb.decode_params(gb.TREMOLO, tremolo) == {
        "depth": 80.0,
        "freq": 6.0,
        "waveform": 2,
        "smooth": 0.0,
        "pwm": 50.0,
        "output": -4.0,
    }
    comp = struct.pack("<fffff", -35.0, 16.5, 0.075, 0.3, 6.0) + b"\x00\x00"
    for plugin in (gb.COMPRESSOR, gb.PEAK_LIMITER):
        assert gb.decode_params(plugin, comp) == {
            "threshold": -35.0,
            "ratio": 16.5,
            "attack": pytest.approx(0.075),
            "release": pytest.approx(0.3),
            "output": 6.0,
        }
    stereo = (
        struct.pack(
            "<IfffIfffIffffff",
            0,
            0.25,
            -12.0,
            -18.0,
            0,
            0.375,
            -10.0,
            -20.0,
            2,
            -15.0,
            300.0,
            0.4,
            0.0,
            -6.0,
            -100.0,
        )
        + b"\x01\x01"
    )
    sd = gb.decode_params(gb.STEREO_DELAY, stereo)
    assert sd is not None
    assert (sd["left_time"], sd["right_time"], sd["right_crossfeed"]) == (0.25, 0.375, -20.0)
    assert (sd["filter_type"], sd["filter_freq"], sd["dry"], sd["wet"]) == (2, 300.0, 0.0, -6.0)
    tape = struct.pack("<fffffffffI", 100.0, 60.0, 120.0, 0.2, 9000.0, 0.2, 350.0, 45.0, 0.65, 1)
    assert gb.decode_params(gb.TRASH_DELAY, tape) == {
        "dry": 100.0,
        "wet": 60.0,
        "low_cut": 120.0,
        "low_q": pytest.approx(0.2),
        "high_cut": 9000.0,
        "high_q": pytest.approx(0.2),
        "time": 350.0,
        "feedback": 45.0,
    }
    assert gb.decode_params(gb.MATRIX_REVERB, struct.pack("<ff", 5.0, 3.0) + b"\x00" * 178) == {
        "decay": 5.0,
        "hf_ratio": 3.0,
    }
    room = struct.pack("<ffIIf", 2.5, 3.5, 8, 0, -17.0) + b"\x00" * 41
    assert gb.decode_params(gb.ROOMVERB, room) == {
        "decay": 2.5,
        "hf_damping": 3.5,
        "level": -17.0,
    }
    # a block of another size is not guessed at
    assert gb.decode_params(gb.FLANGER, flanger[:-1]) is None
    assert gb.decode_params(gb.TREMOLO, tremolo + b"\x00") is None


def test_a_decoded_windows_effect_is_used_rather_than_its_macos_twin() -> None:
    manifest = {
        "Key": "Pedal_Echo",
        "SoundBank": "pedal_echo.bnk",
        "Effects": [{"Name": "Pedal_Echo_0", "Name_MacOS": "MacOS_Pedal_Echo_0"}],
        "Knobs": [{"RTPC": "Pedal_Echo_Time", "Name": "Time"}],
    }
    tape = struct.pack("<fffffffffI", 100.0, 60.0, 120.0, 0.2, 9000.0, 0.2, 350.0, 45.0, 0.65, 1)
    twin = struct.pack("<IfffIfffIffffff", *([0, 0.3, -12.0, -12.0] * 2), 0, 0, 1000.0, 1, 0, 0, 0)
    bank = _bank(
        [
            _fx(
                gb.fnv1("Pedal_Echo_0"),
                gb.TRASH_DELAY,
                tape,
                [(gb.fnv1("Pedal_Echo_Time"), 6, 0, [(10.0, 10.0, 4), (1000.0, 1000.0, 4)])],
            ),
            _fx(gb.fnv1("MacOS_Pedal_Echo_0"), gb.STEREO_DELAY, twin + b"\x00\x00", []),
        ]
    )
    (effect,) = gb.gear_model(manifest, bank)["effects"]
    assert (effect["kind"], effect["via"]) == ("izotope_trash_delay", None)
    assert effect["params"]["time"] == 350.0
    assert effect["curves"][0]["param"] == 6


def test_an_undecoded_phaser_is_read_from_its_macos_flanger() -> None:
    manifest = {
        "Key": "Pedal_Phase",
        "SoundBank": "pedal_phase.bnk",
        "Effects": [{"Name": "Pedal_Phase_0", "Name_MacOS": "MacOS_Pedal_Phase_0"}],
        "Knobs": [],
    }
    flanger = struct.pack(
        "<ffffffIffIffffBBB", 5, 0, 1, 0, 50, 1, 0, 0, 50, 0, 0, 0, 0, 100, 1, 0, 0
    )
    bank = _bank(
        [
            _fx(gb.fnv1("Pedal_Phase_0"), 0x00061033, b"\x00" * 144, []),
            _fx(gb.fnv1("MacOS_Pedal_Phase_0"), gb.FLANGER, flanger, []),
        ]
    )
    (effect,) = gb.gear_model(manifest, bank)["effects"]
    assert (effect["kind"], effect["via"]) == ("flanger", "macos")
    assert effect["params"]["delay"] == 5.0

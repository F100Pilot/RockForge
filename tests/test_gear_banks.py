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


def _dft(x: list[float]) -> list[complex]:
    import cmath

    n = len(x)
    return [
        sum(v * cmath.exp(-2j * cmath.pi * k * t / n) for t, v in enumerate(x))
        for k in range(n // 2 + 1)
    ]


def _ir_media(ir: list[float], keep: list[int] | None = None) -> bytes:
    """An impulse response in the layout the game's cabinets use: blocks of the
    spectrum of 256 samples, each starting 128 samples after the last."""
    count = -(-len(ir) // 128)
    padded = [0.0] * 128 + ir + [0.0] * (count * 128 - len(ir))
    keep = keep or [128] * count
    head = struct.pack("<IIIIIff", 128, 256, 48000, 1, count, 0.1, -14.0)
    head += struct.pack("<IIIII", count, count * 128, 128, 0, 0)
    head += struct.pack(f"<{count}H", *keep)
    head += b"\x00" * (-len(head) % 16)
    body = b""
    for k in range(count):
        spec = _dft(padded[k * 128 : k * 128 + 256])
        vals = [spec[0].real, spec[128].real if keep[k] == 128 else 0.0]
        for b in range(1, keep[k]):
            vals += [spec[b].real, spec[b].imag]
        body += struct.pack(f"<{2 * keep[k]}f", *vals[: 2 * keep[k]])
    return head + body


IR = [0.0] * 20 + [0.9, -0.5, 0.3] + [0.2 * (-0.97) ** i * (1 - i / 300) for i in range(277)]


def test_a_cabinets_impulse_response_is_rebuilt_from_its_blocks() -> None:
    got = gb.cabinet_ir(_ir_media(IR))
    assert got["sample_rate"] == 48000 and got["gain_db"] == -14.0
    assert len(got["samples"]) == 384  # three blocks of 128
    assert max(abs(a - b) for a, b in zip(got["samples"], IR + [0.0] * 84, strict=True)) < 1e-5
    # a late block keeping only its low bins still reads (the highs are dropped)
    short = gb.cabinet_ir(_ir_media(IR, keep=[128, 128, 16]))
    assert len(short["samples"]) == 384
    assert max(abs(a - b) for a, b in zip(short["samples"][:256], IR[:256], strict=True)) < 1e-5
    # another layout or a size that does not add up is refused, not guessed at
    other = bytearray(_ir_media(IR))
    struct.pack_into("<I", other, 4, 512)
    with pytest.raises(gb.BankError):
        gb.cabinet_ir(bytes(other))
    with pytest.raises(gb.BankError):
        gb.cabinet_ir(_ir_media(IR)[:-4])
    with pytest.raises(gb.BankError):
        gb.cabinet_ir(_ir_media(IR) + b"\x00" * 8)


def _cab_bank(media: bytes) -> bytes:
    conv = struct.pack("<III", gb.fnv1("Cab_Test_57_Cone"), gb.CONVOLUTION, 48) + b"\x00" * 40
    conv += struct.pack("<fI", -3.5, 1)  # the convolution's level, dB
    conv += bytes([1, 0]) + struct.pack("<I", 0x12345777)  # media: u8 count, u8 index + u32 id
    conv += struct.pack("<H", 1) + struct.pack("<IBBIBH", gb.fnv1("Cab_Test_Level"), 0, 3, 7, 2, 1)
    conv += struct.pack("<ffI", 0.0, -0.5, 4) + b"\x00"
    obj = bytes([18]) + struct.pack("<I", len(conv)) + conv
    bkhd = struct.pack("<II", 91, 0x1234) + b"\x00" * 16
    hirc = struct.pack("<I", 1) + obj
    didx = struct.pack("<III", 555, 0, 4) + struct.pack("<III", 0x12345777, 16, len(media))
    data = b"\x01\x02\x03\x04" + b"\x00" * 12 + media
    return b"".join(
        tag + struct.pack("<I", len(body)) + body
        for tag, body in ((b"BKHD", bkhd), (b"DIDX", didx), (b"DATA", data), (b"HIRC", hirc))
    )


def test_a_cabinet_is_found_by_its_key_and_its_impulse_response_comes_out_as_a_wav() -> None:
    import io
    import wave

    bank = _cab_bank(_ir_media(IR))
    (obj,) = gb.fx_objects(bank)  # the media list: u8 count, then u8 index + u32 id each
    assert (obj["plugin"], obj["media"]) == (gb.CONVOLUTION, [0x12345777])
    assert [(r["param"], r["points"]) for r in obj["rtpcs"]] == [(3, [[0.0, -0.5, 4]])]
    assert set(gb.bank_media(bank)) == {555, 0x12345777}
    manifest = {
        "Entries": {
            "x": {
                "Attributes": {
                    "Key": "Cab_Test_57_Cone",
                    "Type": "Cabinets",
                    "SoundBank": "cab_test.bnk",
                    "Effects": [{"Name": "Cab_Test_57_Cone"}],
                }
            }
        }
    }
    amp = json.loads(json.dumps(manifest))
    amp["Entries"]["x"]["Attributes"].update({"Key": "Amp_Test", "Type": "Amps"})
    files = {
        "manifests/gears/gear_amp_test.json": json.dumps(amp).encode(),
        "manifests/gears/gear_cab_test_5c.json": json.dumps(manifest).encode(),
        "audio/windows/cab_test.bnk": bank,
    }

    def read(wanted):  # noqa: ANN001, ANN202
        return {n: b for n, b in files.items() if wanted(n)}

    found = gb.cabinet_ir_wav(read, "Cab_Test_57_Cone")
    assert found is not None
    wav, level = found
    # how much louder than the game's median cabinet: IR energy + its level − the reference
    import math

    energy = 10 * math.log10(sum(v * v for v in IR))
    assert level == pytest.approx(energy - 3.5 - gb.CABINET_LEVEL_REF_DB, abs=0.02)
    with wave.open(io.BytesIO(wav)) as w:
        assert (w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()) == (
            48000,
            1,
            2,
            384,
        )
        pcm = struct.unpack("<384h", w.readframes(384))
    assert pcm.index(max(pcm, key=abs)) == 20  # the IR's peak, where it was
    assert abs(max(pcm, key=abs)) == round(0.9 * 32767)
    assert gb.cabinet_ir_wav(read, "Cab_Other") is None
    assert gb.cabinet_ir_wav(read, "Amp_Test") is None  # only a cabinet's IR


def test_the_impulse_responses_are_kept_per_copy_of_the_game(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    game = tmp_path / "game"
    game.mkdir()
    (game / "gears.psarc").write_bytes(b"x" * 10)
    calls: list[str] = []

    def fake_wav(read, key):  # noqa: ANN001, ANN202
        calls.append(key)
        return b"RIFF" + key.encode(), 1.5

    monkeypatch.setattr(gb, "cabinet_ir_wav", fake_wav)
    cache = tmp_path / "work" / "gear_ir"
    assert gb.cabinet_ir_for(game, "Cab_A", cache) == (b"RIFFCab_A", 1.5)
    assert gb.cabinet_ir_for(game, "Cab_A", cache) == (b"RIFFCab_A", 1.5)
    assert calls == ["Cab_A"]  # the second came from the work folder
    (game / "gears.psarc").write_bytes(b"y" * 11)  # the game changed
    gb.cabinet_ir_for(game, "Cab_A", cache)
    assert calls == ["Cab_A", "Cab_A"]


def test_a_wah_s_envelope_drives_its_filter_and_the_octave_pedals_read_their_voices() -> None:
    env_out = 0x648C01B0
    envelope = struct.pack("<fffffBI", 0.0, 0.1, -36.0, -12.0, 0.0, 1, env_out)
    sens, auto = gb.fnv1("Pedal_Wah_Sens"), gb.fnv1("Pedal_Wah_Auto")
    voice = struct.pack("<BffIfff", 1, -1200.0, 0.0, 4, 0.0, 1000.0, 1.0)
    off = struct.pack("<BffIfff", 0, 0.0, 0.0, 0, 0.0, 1000.0, 1.0)
    harmonizer = voice + off + struct.pack("<IffIBB", 0, -96.0, 0.0, 2560, 0, 0)
    bank = _bank(
        [
            _fx(
                gb.fnv1("Pedal_Wah_0"),
                gb.ENVELOPE,
                envelope,
                [(sens, 0, 0, [(0.0, 0.5, 4), (100.0, 0.01, 4)])],
            ),
            _fx(
                gb.fnv1("Pedal_Wah_1"),
                gb.GUITAR_DISTORTION,
                _gd_blob(distortion=0),
                [
                    (env_out, 2, 3, [(-36.0, 2.63, 1), (-12.0, 3.35, 4)]),
                    (auto, 4, 0, [(0.0, 0.0, 9), (1.0, 1.0, 9)]),
                    (0x0BADBEEF, 3, 0, [(0.0, 1.0, 4)]),
                ],
            ),
            _fx(gb.fnv1("Pedal_Wah_2"), gb.HARMONIZER, harmonizer, []),
        ]
    )
    manifest = {
        "Effects": [{"Name": "Pedal_Wah_0"}, {"Name": "Pedal_Wah_1"}, {"Name": "Pedal_Wah_2"}],
        "Knobs": [
            {"RTPC": "Pedal_Wah_Sens", "Name": "Sens"},
            {"RTPC": "Pedal_Wah_Auto", "Name": "Auto"},
        ],
    }
    env, gd, harm = gb.gear_model(manifest, bank)["effects"]
    assert env["kind"] == "envelope"
    assert env["params"] == {
        "attack": 0.0,
        "release": pytest.approx(0.1),
        "min_db": -36.0,
        "max_db": -12.0,
        "hold": 0.0,
        "output_rtpc": env_out,
    }
    # the curve on the envelope's game parameter is kept, pointing at the envelope;
    # one on a parameter nothing of this gear writes is not
    assert [(c.get("knob"), c.get("follow"), c["param"]) for c in gd["curves"]] == [
        (None, 0, 2),
        ("Pedal_Wah_Auto", None, 4),
    ]
    assert harm["params"]["voices"][0] == {
        "on": True,
        "pitch": -1200.0,
        "gain": 0.0,
        "filter_type": 4,
        "filter_gain": 0.0,
        "filter_freq": 1000.0,
        "filter_q": 1.0,
    }
    assert harm["params"]["voices"][1]["on"] is False
    assert (harm["params"]["dry"], harm["params"]["wet"], harm["params"]["window"]) == (
        -96.0,
        0.0,
        2560,
    )
    shifter = struct.pack("<IffffBBIfff", 0, -96.0, 0.0, 50.0, 700.0, 0, 0, 2, 3.0, 18000.0, 0.2)
    assert gb.decode_params(gb.PITCH_SHIFTER, shifter) == {
        "dry": -96.0,
        "wet": 0.0,
        "delay": 50.0,
        "pitch": 700.0,
        "filter_type": 2,
        "filter_gain": 3.0,
        "filter_freq": 18000.0,
        "filter_q": pytest.approx(0.2),
    }
    gate = struct.pack("<fffff", -40.0, 9.0, 0.001, 0.25, 0.0) + b"\x00\x00"
    assert gb.decode_params(gb.EXPANDER, gate)["threshold"] == -40.0


def test_a_manifest_with_a_comma_before_a_bracket_is_still_read() -> None:
    raw = (
        b'{"Entries": {"x": {"Attributes":'
        b' {"Key": "Pedal_OctaveUp", "Effects": [{"Name": "a"},],}}}}'
    )
    assert gb._attributes(raw)["Key"] == "Pedal_OctaveUp"

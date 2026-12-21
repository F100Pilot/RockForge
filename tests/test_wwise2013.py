"""Rendering through the player's own Wwise 2013 (wwise2013, tone_render): every
rule here is checked without Wwise — plug-in descriptions and banks are built in
the test, and a fake WwiseCLI behaves like the real one (16-bit output, the
project's own Gain stages)."""

from __future__ import annotations

import array
import math
import re
import struct
import sys
import time
import wave
import xml.etree.ElementTree as ET
from collections.abc import Callable
from functools import partial
from pathlib import Path
from typing import Any

import pytest

from rockforge.infrastructure.packaging.gear import gear_banks as gb
from rockforge.infrastructure.packaging.gear import tone_render as tr
from rockforge.infrastructure.packaging.gear import wwise2013 as w

XML = """<?xml version="1.0" encoding="UTF-8"?>
<PluginModule>
  <EffectPlugin Name="Test Flanger" CompanyID="0" PluginID="125">
    <Properties>
      <Property Name="DelayTime" Type="Real32"><DefaultValue>5</DefaultValue>
        <AudioEnginePropertyID>0</AudioEnginePropertyID>
        <Restrictions><ValueRestriction><Range Type="Real32"><Min>0.1</Min><Max>100</Max></Range>
        </ValueRestriction></Restrictions></Property>
      <Property Name="EnableLFO" Type="bool"><DefaultValue>true</DefaultValue>
        <AudioEnginePropertyID>14</AudioEnginePropertyID></Property>
      <Property Name="ModWaveform" Type="int32"><DefaultValue>0</DefaultValue>
        <AudioEnginePropertyID>8</AudioEnginePropertyID>
        <Restrictions><ValueRestriction><Enumeration Type="int32">
        <Value DisplayName="Sine">0</Value>
        <Value DisplayName="Triangle">1</Value><Value DisplayName="Square">2</Value></Enumeration>
        </ValueRestriction></Restrictions></Property>
      <Property Name="OutputLevel" Type="Real32"><DefaultValue>0</DefaultValue>
        <AudioEnginePropertyID>16</AudioEnginePropertyID>
        <Restrictions><ValueRestriction><Range Type="Real32"><Min>-96</Min><Max>24</Max></Range>
        </ValueRestriction></Restrictions></Property>
      <Property Name="WetDryMix" Type="Real32"><DefaultValue>100</DefaultValue>
        <AudioEnginePropertyID>1</AudioEnginePropertyID>
        <Restrictions><ValueRestriction><Range Type="Real32"><Min>0</Min><Max>100</Max></Range>
        </ValueRestriction></Restrictions></Property>
    </Properties>
  </EffectPlugin>
</PluginModule>
"""


def _plugin() -> w.Plugin:
    (p,) = w.parse_plugin_xml(XML)
    return p


def test_a_plugin_description_gives_each_property_its_type_engine_id_and_range() -> None:
    p = _plugin()
    assert (p.name, p.company, p.plugin_id, p.game_id) == ("Test Flanger", 0, 125, 0x007D0003)
    assert [(q.name, q.type, q.engine_id) for q in p.props] == [
        ("DelayTime", "Real32", 0),
        ("EnableLFO", "bool", 14),
        ("ModWaveform", "int32", 8),
        ("OutputLevel", "Real32", 16),
        ("WetDryMix", "Real32", 1),
    ]
    assert (p.props[0].low, p.props[0].high) == (0.1, 100.0)
    assert p.props[2].enum == (0, 1, 2)
    assert p.by_engine_id()[16].name == "OutputLevel"
    assert w.blob_size(p) == 4 + 1 + 4 + 4 + 4
    # a third-party plug-in's block is the description's order
    blob = struct.pack("<fBiff", 12.0, 1, 2, -3.0, 50.0)
    assert w.decode(p, blob, w.xml_order_layout(p)) == {
        "DelayTime": 12.0,
        "EnableLFO": True,
        "ModWaveform": 2,
        "OutputLevel": -3.0,
        "WetDryMix": 50.0,
    }


def _written_by_wwise(p: w.Plugin, values: list) -> bytes:
    """How the fake Wwise writes this plug-in: the floats in another order than
    the description's, the number then the flag at the end."""
    by = {q.name: v for q, v in zip(p.props, values, strict=True)}
    return struct.pack(
        "<fffiB",
        by["WetDryMix"],
        by["DelayTime"],
        by["OutputLevel"],
        by["ModWaveform"],
        int(by["EnableLFO"]),
    )


def test_a_layout_is_learned_from_banks_written_with_known_values() -> None:
    p = _plugin()
    probes = []
    for salt in (0, 3):
        values = [w.sentinel(q, i, len(p.props), salt) for i, q in enumerate(p.props)]
        probes.append((values, _written_by_wwise(p, values)))
    layout = w.solve_layout(p, probes)
    assert dict(layout) == {
        "WetDryMix": 0,
        "DelayTime": 4,
        "OutputLevel": 8,
        "ModWaveform": 12,
        "EnableLFO": 16,
    }
    # a game block read with it
    game = struct.pack("<fffiB", 58.0, 0.8, 2.0, 1, 1)
    assert w.decode(p, game, layout) == {
        "DelayTime": pytest.approx(0.8),
        "EnableLFO": True,
        "ModWaveform": 1,
        "OutputLevel": 2.0,
        "WetDryMix": 58.0,
    }
    # a value that is not where any reading puts it: no layout rather than a wrong one
    values, blob = probes[0]
    broken = bytearray(blob)
    struct.pack_into("<i", broken, 12, 7)
    assert w.solve_layout(p, [(values, bytes(broken)), probes[1]]) is None


def test_every_probe_value_is_distinct_even_for_properties_with_the_same_range() -> None:
    props = tuple(w.Prop(f"Level{i}", "Real32", i, -96.0, 24.0) for i in range(24))
    for salt in (0, 3):
        values = [w.sentinel(q, i, len(props), salt) for i, q in enumerate(props)]
        assert len(set(values)) == len(values)
        assert all(-96.0 <= v <= 24.0 for v in values)


def test_the_matrix_reverbs_block_carries_only_its_delays() -> None:
    props = [
        w.Prop("ReverbTime", "Real32", 0),
        w.Prop("NumberOfDelays", "int32", 2),
        w.Prop("ProcessLFE", "bool", 6),
    ] + [w.Prop(f"DelayTime{k}", "Real32", 7 + k) for k in range(1, 17)]
    mr = w.Plugin("Wwise Matrix Reverb", 0, 115, tuple(props))
    four = struct.pack("<fiB4f", 2.8, 4, 0, 32.0, 15.0, 12.0, 16.0)
    layout = w.counted_layout(mr, four)
    assert w.decode(mr, four, layout) == {
        "ReverbTime": pytest.approx(2.8),
        "NumberOfDelays": 4,
        "ProcessLFE": False,
        "DelayTime1": 32.0,
        "DelayTime2": 15.0,
        "DelayTime3": 12.0,
        "DelayTime4": 16.0,
    }
    assert w.counted_layout(mr, four + b"\x00") is None
    assert w.counted_layout(_plugin(), four) is None


def test_the_project_holds_one_sound_with_its_effects_rendered_and_clamped(tmp_path: Path) -> None:
    p = _plugin()
    wproj = w.write_project(
        tmp_path / "proj",
        [w.Effect(p, {"DelayTime": 500, "ModWaveform": 1, "EnableLFO": False, "Unknown": 3})],
    )
    doc = ET.parse(wproj).getroot()
    info = doc.find("ProjectInfo/Project")
    assert len(info.findall("EnvironmentalSettings/ObsOccCurves/ObsOccCurve")) == 4
    assert info.find("MotionDeviceList") is not None
    folders = [f.get("Path") for f in info.findall("PhysicalFolderList/PhysicalFolder")]
    assert set(folders) == set(w.FOLDERS)
    amh = ET.parse(tmp_path / "proj" / "Actor-Mixer Hierarchy" / "Default Work Unit.wwu").getroot()
    sound = amh.find(".//Sound")
    assert sound.find("PropertyList/Property[@Name='RenderEffect0']/ValueList/Value").text == "True"
    effect = sound.find("EffectInfo/CustomEffect/Effect")
    assert (effect.get("PluginName"), effect.get("CompanyID"), effect.get("PluginID")) == (
        "Test Flanger",
        "0",
        "125",
    )
    values = {q.get("Name"): q.get("Value") for q in effect.findall("PropertyList/Property")}
    assert values == {
        "DelayTime": "100.0",
        "ModWaveform": "1",
        "EnableLFO": "False",
    }  # clamped, unknown dropped
    for folder in w.FOLDERS:  # every work unit parses
        ET.parse(tmp_path / "proj" / folder / "Default Work Unit.wwu")
    assert w.write_project(tmp_path / "bank", [w.Effect(p)], render=False).is_file()
    assert (
        ET.parse(tmp_path / "bank" / "Actor-Mixer Hierarchy" / "Default Work Unit.wwu")
        .getroot()
        .find(".//Property[@Name='RenderEffect0']")
        is None
    )
    with pytest.raises(ValueError):
        w.write_project(tmp_path / "five", [w.Effect(p)] * 5)


def _pcm_wem(samples: list[float]) -> bytes:
    """A PCM .wem as Wwise 2013 writes one: WAVE_FORMAT_EXTENSIBLE, a JUNK chunk."""
    data = struct.pack(
        f"<{len(samples)}h", *(max(-32768, min(32767, round(v * 32768))) for v in samples)
    )
    fmt = struct.pack("<HHIIHH", 0xFFFE, 1, 48000, 96000, 2, 16) + b"\x00" * 8
    body = (
        b"WAVE"
        + b"fmt "
        + struct.pack("<I", len(fmt))
        + fmt
        + b"JUNK"
        + struct.pack("<I", 4)
        + b"\x00" * 4
    )
    body += b"data" + struct.pack("<I", len(data)) + data
    return b"RIFF" + struct.pack("<I", len(body)) + body


def test_samples_stay_32_bit_arrays_so_a_whole_song_fits_in_memory(tmp_path: Path) -> None:
    """A 3½-minute song is 10 million samples: as Python floats (one argument
    each to struct.pack) it ran a PC out of memory (MemoryError in write_wav16)."""
    import array

    got = w.read_pcm_wem(_pcm_wem([0.25] * 1000))
    assert isinstance(got, array.array) and got.typecode == "f"
    assert isinstance(tr.read_wav16(_wav16_bytes([0.5, -0.5])), array.array)
    w.write_wav16(tmp_path / "x.wav", array.array("f", [0.5] * 100_000), 0.5)
    with wave.open(str(tmp_path / "x.wav")) as f:
        assert f.getnframes() == 100_000
        assert struct.unpack("<h", f.readframes(1))[0] == round(0.25 * 32767)


def _wav16_bytes(samples: list[float]) -> bytes:
    import io

    buf = io.BytesIO()
    with wave.open(buf, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(48000)
        f.writeframes(struct.pack(f"<{len(samples)}h", *(round(v * 32767) for v in samples)))
    return buf.getvalue()


def test_a_pcm_wem_reads_back_as_its_samples() -> None:
    got = list(w.read_pcm_wem(_pcm_wem([0.0, 0.5, -0.25])))
    assert got == [0.0, 0.5, -0.25]
    with pytest.raises(w.WwiseRenderError):
        w.read_pcm_wem(b"OggS" + b"\x00" * 40)


GAIN_XML = """<PluginModule>
<EffectPlugin Name="Wwise Gain" CompanyID="0" PluginID="139"><Properties>
<Property Name="FullBandGain" Type="Real32"><AudioEnginePropertyID>0</AudioEnginePropertyID>
<Restrictions><ValueRestriction><Range Type="Real32"><Min>-96</Min><Max>24</Max></Range>
</ValueRestriction></Restrictions></Property></Properties></EffectPlugin></PluginModule>"""


@pytest.fixture()
def fake_wwise(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """A Wwise root whose CLI applies the project's Gains and a ×4 "effect", at
    16 bits like the real one; records each pass's gains."""
    root = tmp_path / "wwise"
    (root / w.PLUGINS_RELATIVE).mkdir(parents=True)
    (root / w.PLUGINS_RELATIVE / "AkGain.xml").write_text(GAIN_XML, encoding="utf-8")
    (root / w.PLUGINS_RELATIVE / "Test.xml").write_text(XML, encoding="utf-8")
    w.load_plugins.cache_clear()
    seen: list[list[float]] = []

    def run(_root: Path, wproj: Path, audio_s=0.0) -> str:
        amh = (wproj.parent / "Actor-Mixer Hierarchy" / "Default Work Unit.wwu").read_text(
            encoding="utf-8"
        )
        gains = [
            float(g) for g in re.findall(r'Name="FullBandGain" Type="Real32" Value="([^"]+)"', amh)
        ]
        seen.append(gains)
        with wave.open(str(wproj.parent / "Originals" / "SFX" / "Input.wav")) as f:
            x = [
                v / 32767
                for v in struct.unpack(f"<{f.getnframes()}h", f.readframes(f.getnframes()))
            ]
        back, down = 10 ** (gains[0] / 20), 10 ** (gains[1] / 20)
        y = [max(-1.0, min(32767 / 32768, v * back * 4 * down)) for v in x]
        out = wproj.parent / ".cache" / "Windows" / "SFX"
        out.mkdir(parents=True)
        (out / "Input_1234.wem").write_bytes(_pcm_wem(y))
        return "ok"

    monkeypatch.setattr(w, "_run_cli", run)
    yield root, seen
    w.load_plugins.cache_clear()


def test_a_pass_keeps_values_past_full_scale_through_its_gain_stages(
    fake_wwise, tmp_path: Path
) -> None:
    root, seen = fake_wwise
    p = w.load_plugins(root)[0x007D0003]
    samples = [0.0, 1.5, -0.75, 0.3]  # past full scale going in, ×4 coming out
    got = w.render_pass(root, tmp_path / "work", [w.Effect(p)], samples)
    assert got == pytest.approx([v * 4 for v in samples], abs=1e-3)
    # in under full scale with the level given back inside, then taken down further
    # each time the output still clipped
    assert seen[0][0] == pytest.approx(-20 * __import__("math").log10(0.89 / 1.5), abs=1e-3)
    assert [g[1] for g in seen] == [0.0, -18.0]
    assert w.render_chain(root, tmp_path / "chain", [w.Effect(p)] * 3, [0.01]) == pytest.approx(
        [0.16], abs=1e-3
    )  # 2 passes


def test_a_curve_is_read_as_the_preview_reads_it() -> None:
    assert tr.eval_curve([[0, 0, 9], [1, 1, 9]], 1) == 1  # a switch ON its point
    assert tr.eval_curve([[0, 1, 9], [0.5, 0, 9], [2, 0, 9]], 0.3) == 1
    assert tr.eval_curve([[0, 0, 4], [10, 5, 4]], 4) == 2
    assert tr.eval_curve([[0, 0, 4], [10, 5, 4]], 20) == 5
    assert tr.curve_value(2, -0.75) == -15 and tr.curve_value(3, 3) == pytest.approx(1000)


def _bank(objects: list[bytes]) -> bytes:
    bkhd = struct.pack("<II", 91, 0x1234) + b"\x00" * 16
    hirc = struct.pack("<I", len(objects)) + b"".join(objects)
    return (
        b"BKHD"
        + struct.pack("<I", len(bkhd))
        + bkhd
        + b"HIRC"
        + struct.pack("<I", len(hirc))
        + hirc
    )


def _fx(oid: int, plugin: int, blob: bytes, rtpcs: list) -> bytes:
    body = (
        struct.pack("<III", oid, plugin, len(blob)) + blob + b"\x00" + struct.pack("<H", len(rtpcs))
    )
    for rid, param, scaling, pts in rtpcs:
        body += struct.pack("<IBBIBH", rid, 0, param, 0, scaling, len(pts))
        body += b"".join(struct.pack("<ffI", *pt) for pt in pts)
    return bytes([18]) + struct.pack("<I", len(body)) + body


class _XmlOrder:
    def get(self, plugin: w.Plugin):
        return w.xml_order_layout(plugin)


def test_a_gears_effects_are_its_banks_values_with_the_tones_knobs_along_the_games_curves() -> None:
    p = _plugin()
    blob = struct.pack("<fBiff", 3.0, 1, 0, 0.0, 58.0)
    rate, mix = gb.fnv1("Pedal_X_Rate"), gb.fnv1("Pedal_X_Mix")
    bank = _bank(
        [
            _fx(
                gb.fnv1("Pedal_X_0"),
                p.game_id,
                blob,
                [
                    (
                        rate,
                        16,
                        2,
                        [(0.0, -0.5, 4), (100.0, 0.0, 4)],
                    ),  # a knob → the output, in bels
                    (mix, 1, 0, [(0.0, 0.0, 4), (100.0, 100.0, 4)]),
                    (0xDEAD, 8, 0, [(0.0, 2.0, 9)]),  # not a knob of the gear: left alone
                ],
            ),
            _fx(gb.fnv1("Pedal_X_1"), tr.METER, b"\x00" * 25, []),
            _fx(gb.fnv1("Pedal_X_2"), 0x00990003, b"\x00" * 8, []),
        ]
    )
    manifest = {
        "Key": "Pedal_X",
        "Effects": [{"Name": f"Pedal_X_{i}"} for i in range(3)],
        "Knobs": [
            {"RTPC": "Pedal_X_Rate", "Name": "Rate", "DefaultValue": 50},
            {"RTPC": "Pedal_X_Mix", "Name": "Mix", "DefaultValue": 20},
        ],
    }
    plugins = {p.game_id: p}
    effects, skipped = tr.gear_effects(manifest, bank, {"Pedal_X_Mix": 75}, plugins, _XmlOrder())
    (e,) = effects
    assert e.values["OutputLevel"] == pytest.approx(-5.0)  # the knob's default, 50 → −0.25 bels
    assert e.values["WetDryMix"] == pytest.approx(75.0)  # the tone's own value
    assert e.values["ModWaveform"] == 0 and e.values["DelayTime"] == 3.0
    assert any("Meter" in s for s in skipped) and any("cannot be read" in s for s in skipped)


def test_a_render_is_kept_by_tone_and_phrase_not_by_the_notes_noise() -> None:
    tone = {"amp": {"key": "Amp_A", "knobs": {"Amp_A_Gain": 10}}, "cabinet": {"key": "Cab_A"}}
    same = tr.tone_key(tone, "guitar")
    assert tr.tone_key(dict(tone, volume=-10), "guitar") == same  # the volume is the preview's
    assert (
        tr.tone_key(dict(tone, amp={"key": "Amp_A", "knobs": {"Amp_A_Gain": 11}}), "guitar") != same
    )
    assert tr.tone_key(tone, "bass") != same


def test_float_and_16_bit_wavs_read_back() -> None:
    import io

    path_bytes = io.BytesIO()
    with wave.open(path_bytes, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(48000)
        f.writeframes(struct.pack("<3h", 0, 16384, -32768))
    assert list(tr.read_wav16(path_bytes.getvalue())) == [0.0, 0.5, -1.0]


def test_float_wav_round_trip(tmp_path: Path) -> None:
    tr.write_f32(tmp_path / "x.wav", [0.0, 1.5, -2.25])
    assert list(tr.read_f32((tmp_path / "x.wav").read_bytes())) == [0.0, 1.5, -2.25]


def test_a_render_reports_each_of_its_steps(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Two effects per Wwise run, the cabinet one more step: what the page's
    progress bar counts."""
    p = _plugin()
    chain = tr.Chain(before=[w.Effect(p)] * 3, cabinet="Cab_A", after=[w.Effect(p)])
    monkeypatch.setattr(tr, "tone_chain", lambda *a: chain)
    monkeypatch.setattr(w, "render_pass", lambda root, work, effects, samples: samples)
    monkeypatch.setattr(tr, "convolve_cabinet", lambda samples, ir, level, work: samples)
    seen: list[tuple[int, int]] = []
    out, _ = tr.render_tone(
        {}, [0.1, 0.2], tmp_path, tmp_path, tmp_path,
        lambda key: ([1.0], 0.0), lambda done, total: seen.append((done, total)),
    )
    assert seen == [(0, 4), (1, 4), (2, 4), (3, 4), (4, 4)]
    assert len(out) == 2


# ── an effect a Wwise Meter moves (an auto wah) ─────────────────────────────────
def _tone(seconds: float, amp: float, hz: float = 2000.0) -> list[float]:
    n = round(seconds * w.SAMPLE_RATE)
    return [amp * math.sin(2 * math.pi * hz * i / w.SAMPLE_RATE) for i in range(n)]


def _meter(**kw) -> w.Meter:
    base = {"attack_s": 0.0, "release_s": 0.0, "min_db": -60.0, "max_db": 0.0}
    return w.Meter(**{**base, **kw})


def _db_at(env: list[float], seconds: float) -> float:
    return env[round(seconds * 1000)]


def test_the_meters_level_rises_with_its_attack_and_falls_with_its_release() -> None:
    burst = _tone(0.2, 0.5) + [0.0] * 24000  # 0.2 s of a note, then 0.5 s of nothing
    quick = w.meter_envelope(burst, _meter())
    slow_up = w.meter_envelope(burst, _meter(attack_s=0.05))
    assert _db_at(quick, 0.1) == pytest.approx(-6.0, abs=0.2)  # the peak, 0.5
    assert _db_at(slow_up, 0.01) < _db_at(quick, 0.01) - 6  # still on its way up
    assert _db_at(slow_up, 0.19) > _db_at(slow_up, 0.01)  # and it gets there
    assert _db_at(slow_up, 0.19) == pytest.approx(_db_at(quick, 0.19), abs=1.0)
    long_down = w.meter_envelope(burst, _meter(release_s=0.2))
    assert _db_at(quick, 0.25) < -50  # no release: gone with the note
    assert _db_at(long_down, 0.25) > -20  # held up, then falling
    assert _db_at(long_down, 0.6) < _db_at(long_down, 0.25)
    # hold keeps the peak that long before the release starts
    held = w.meter_envelope(burst, _meter(release_s=0.05, hold_s=0.1))
    unheld = w.meter_envelope(burst, _meter(release_s=0.05))
    assert _db_at(held, 0.28) == pytest.approx(_db_at(held, 0.2), abs=0.5)
    assert _db_at(unheld, 0.28) < _db_at(held, 0.28) - 6


def test_the_meters_level_stays_between_its_min_and_max_and_follows_the_mode() -> None:
    tone = _tone(0.3, 0.5)
    env = w.meter_envelope(tone, _meter(min_db=-36.0, max_db=-12.0))
    assert min(env) >= -36.0 and max(env) == -12.0  # -6 dB clamped to -12
    peak = w.meter_envelope(tone, _meter())[200]
    rms = w.meter_envelope(tone, _meter(rms=True))[200]
    assert peak - rms == pytest.approx(3.0, abs=0.3)  # a sine's RMS is 3 dB under its peak
    # what sits between the Meter and the effect (a wah's boost and its undoing)
    shifted = w.meter_envelope(tone, _meter(offset_db=-10.0))[200]
    assert shifted == pytest.approx(peak - 10, abs=0.01)


def test_each_millisecond_is_shared_by_the_two_levels_either_side_of_it() -> None:
    levels = [-36.0 + 4.8 * k for k in range(6)]
    env = [-36.0, -30.0, -24.0, -12.0, -40.0, 10.0]
    weights = w.level_weights(env, levels)
    for b in range(len(env)):
        assert sum(wt[b] for wt in weights) == pytest.approx(1.0, abs=1e-6)
        assert sum(1 for wt in weights if wt[b] > 0) <= 2
    assert [round(wt[0], 3) for wt in weights] == [1, 0, 0, 0, 0, 0]
    assert weights[5][3] == pytest.approx(1.0)  # -12 is the last level
    assert weights[1][1] == pytest.approx(0.75, abs=1e-6)  # -30 is 5/4.8 of the way
    assert weights[1][1] + weights[2][1] == pytest.approx(1.0, abs=1e-6)
    assert [wt[0] for wt in w.level_weights([1.0, 2.0], [1.5])] == [1.0]


def test_a_level_that_does_not_move_or_moves_nothing_is_one_value() -> None:
    drive = w.MeterDrive("OutputLevel", 0, ((-36.0, 0.0, 4), (-12.0, -20.0, 4)))
    flat = w.MeterDrive("OutputLevel", 0, ((-36.0, 3.0, 4), (-12.0, 3.0, 4)))
    still = w.meter_levels([-20.0] * 50, _meter(drives=(drive,)))
    assert still == [-20.0]
    assert w.meter_levels([-20.2, -20.0], _meter(drives=(drive,))) == [pytest.approx(-20.1)]
    wide = w.meter_levels([-30.0, -12.0], _meter(drives=(drive,)))
    assert len(wide) == w.METER_LEVELS == 6
    assert wide[0] == -30.0 and wide[-1] == -12.0
    assert wide[1] - wide[0] == pytest.approx(wide[2] - wide[1])
    assert w.meter_levels([-30.0, -12.0], _meter(drives=(flat,))) == [-21.0]


def _level_wwise(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """A fake Wwise whose effect is the plug-in's OutputLevel, in dB (and the
    project's Gain stages): records the OutputLevel of each run."""
    root = tmp_path / "wwise"
    (root / w.PLUGINS_RELATIVE).mkdir(parents=True)
    (root / w.PLUGINS_RELATIVE / "AkGain.xml").write_text(GAIN_XML, encoding="utf-8")
    (root / w.PLUGINS_RELATIVE / "Test.xml").write_text(XML, encoding="utf-8")
    w.load_plugins.cache_clear()
    seen: list[float] = []

    def run(_root: Path, wproj: Path, audio_s=0.0) -> str:
        amh = (wproj.parent / "Actor-Mixer Hierarchy" / "Default Work Unit.wwu").read_text(
            encoding="utf-8"
        )
        gains = [
            float(g) for g in re.findall(r'Name="FullBandGain" Type="Real32" Value="([^"]+)"', amh)
        ]
        levels = [
            float(g) for g in re.findall(r'Name="OutputLevel" Type="Real32" Value="([^"]+)"', amh)
        ]
        level = sum(levels)
        seen.append(level)
        with wave.open(str(wproj.parent / "Originals" / "SFX" / "Input.wav")) as f:
            x = [
                v / 32767
                for v in struct.unpack(f"<{f.getnframes()}h", f.readframes(f.getnframes()))
            ]
        total = 10 ** ((gains[0] + level + gains[1]) / 20)
        out = wproj.parent / ".cache" / "Windows" / "SFX"
        out.mkdir(parents=True)
        (out / "Input_1234.wem").write_bytes(_pcm_wem([v * total for v in x]))
        return "ok"

    monkeypatch.setattr(w, "_run_cli", run)
    return root, seen


def _wah(plugin: w.Plugin, **kw) -> w.Effect:
    drive = w.MeterDrive("OutputLevel", 0, ((-36.0, 0.0, 4), (-12.0, -20.0, 4)))
    meter = _meter(min_db=-36.0, max_db=-12.0, drives=(drive,), **kw)
    return w.Effect(plugin, {"WetDryMix": 100.0}, meter)


def _soft_then_loud() -> list[float]:
    # 0.01 (-40 dB, under the Meter's min) for 0.1 s, then 0.2 (-14 dB), then a gap
    return _tone(0.1, 0.01) + _tone(0.1, 0.2) + [0.0] * 4800


def test_an_effect_a_meter_moves_is_played_at_six_levels_and_mixed_by_the_notes_strength(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root, seen = _level_wwise(tmp_path, monkeypatch)
    p = w.load_plugins(root)[0x007D0003]
    dry = _soft_then_loud()
    calls: list[int] = []
    got = w.render_chain(
        root, tmp_path / "chain", [_wah(p, release_s=0.02)], dry, lambda: calls.append(1)
    )
    assert len(calls) == w.METER_LEVELS == 6 == w.passes_for([_wah(p)])
    assert len(seen) == 6  # six renders, each at its own value of the property
    assert seen == sorted(seen, reverse=True) and len(set(seen)) == 6
    assert seen[0] == pytest.approx(0.0) and seen[-1] == pytest.approx(-18.33, abs=0.1)
    assert len(got) == len(dry)
    # the soft notes play at the value of the Meter's minimum, the loud ones at the top
    soft = [g / d for g, d in zip(got[2000:3000], dry[2000:3000], strict=True) if abs(d) > 0.005]
    loud = [g / d for g, d in zip(got[7000:8000], dry[7000:8000], strict=True) if abs(d) > 0.1]
    assert sum(soft) / len(soft) == pytest.approx(1.0, abs=0.02)
    assert sum(loud) / len(loud) == pytest.approx(10 ** (seen[-1] / 20), abs=0.01)
    # in between (the release): never outside what the two ends played at
    for g, d in zip(got[9600:14000], dry[9600:14000], strict=True):
        if abs(d) > 0.05:
            assert 10 ** (seen[-1] / 20) - 0.01 <= g / d <= 1.01


def test_a_fading_note_plays_the_mix_of_the_two_levels_its_strength_lies_between(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root, seen = _level_wwise(tmp_path, monkeypatch)
    p = w.load_plugins(root)[0x007D0003]
    n = 24000
    dry = [  # a note fading from -14 dB to -40 dB over half a second
        10 ** ((-14 - 26 * i / n) / 20) * math.sin(2 * math.pi * 2000 * i / w.SAMPLE_RATE)
        for i in range(n)
    ]
    wah = _wah(p)
    got = w.render_chain(root, tmp_path / "chain", [wah], dry)
    assert wah.meter is not None
    env = w.meter_envelope(dry, wah.meter)
    levels = w.meter_levels(env, wah.meter)
    weights = w.level_weights(env, levels)
    gains = [10 ** (wah.meter.drives[0].value(x) / 20) for x in levels]
    checked = 0
    for i in range(0, n, 97):
        if abs(dry[i]) < 0.05:
            continue
        b = i // 48
        want = sum(wt[b] * g for wt, g in zip(weights, gains, strict=True))
        assert got[i] / dry[i] == pytest.approx(want, abs=0.01)
        checked += 1
    assert checked > 20
    assert len(seen) == 6  # the fade passes by every level


def test_the_chain_counts_a_metered_effect_as_six_passes_and_the_others_by_twos(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root, seen = _level_wwise(tmp_path, monkeypatch)
    p = w.load_plugins(root)[0x007D0003]
    plain = w.Effect(p, {"OutputLevel": -3.0})
    chain = [plain, plain, plain, _wah(p), plain, plain]
    assert w.passes_for(chain) == 2 + 6 + 1
    assert w.passes_for([plain] * 3) == 2 and w.passes_for([_wah(p)] * 2) == 12
    calls: list[int] = []
    w.render_chain(root, tmp_path / "c", chain, _soft_then_loud(), lambda: calls.append(1))
    assert len(calls) == w.passes_for(chain) == 9
    # a level the notes never came near is not rendered: the wah plays at the two the
    # notes reached (soft and loud), the plain effects in their three runs
    assert len(seen) == 3 + 2


def test_a_metered_effect_whose_level_never_moves_is_rendered_once(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root, seen = _level_wwise(tmp_path, monkeypatch)
    p = w.load_plugins(root)[0x007D0003]
    calls: list[int] = []
    got = w.render_chain(root, tmp_path / "c", [_wah(p)], _tone(0.2, 0.1), lambda: calls.append(1))
    assert len(seen) == 1 and len(calls) == w.METER_LEVELS  # the count the page expects
    assert len(got) == 9600


def _meter_bank(speed_rtpc: int, target_rtpc: int) -> bytes:
    p = _plugin()
    meter_blob = struct.pack("<fffffBI", 0.03, 0.1, -36.0, -12.0, 0.0, 1, target_rtpc)
    return _bank(
        [
            _fx(
                gb.fnv1("Wah_0"),
                tr.METER,
                meter_blob,
                [(speed_rtpc, 1, 0, [(0.0, 1.0, 4), (100.0, 0.1, 4)])],
            ),
            _fx(
                gb.fnv1("Wah_1"),
                p.game_id,
                struct.pack("<fBiff", 3.0, 1, 0, 0.0, 58.0),
                [
                    (target_rtpc, 0, 0, [(-36.0, 1.0, 4), (-12.0, 51.0, 4)]),
                    (target_rtpc, 16, 0, [(-36.0, 0.0, 4), (-12.0, -12.0, 4)]),
                ],
            ),
        ]
    )


def test_a_wah_follows_the_meter_the_game_wires_to_it() -> None:
    p = _plugin()
    manifest = {
        "Key": "Wah",
        "Effects": [{"Name": "Wah_0"}, {"Name": "Wah_1"}],
        "Knobs": [{"RTPC": "Wah_Speed", "Name": "Speed", "DefaultValue": 50}],
    }
    bank = _meter_bank(gb.fnv1("Wah_Speed"), 0xABCD)
    effects, skipped = tr.gear_effects(manifest, bank, {}, {p.game_id: p}, _XmlOrder())
    (e,) = effects
    assert not any("Meter" in s for s in skipped)  # the Meter is no longer left out
    m = e.meter
    assert m is not None
    assert (m.min_db, m.max_db, m.hold_s, m.rms) == (-36.0, -12.0, 0.0, True)
    assert m.attack_s == pytest.approx(0.03)
    assert m.release_s == pytest.approx(0.55)  # its own Speed knob, at 50: 1.0 → 0.1
    assert [(d.prop, d.value(-24.0)) for d in m.drives] == [
        ("DelayTime", pytest.approx(26.0)),
        ("OutputLevel", pytest.approx(-6.0)),
    ]
    assert e.values["DelayTime"] == pytest.approx(26.0)  # until it is played level by level
    # the knob of another position, and the gear's other effects' gain around the Meter
    lively, _ = tr.gear_effects(
        manifest, bank, {"Wah_Speed": 100}, {p.game_id: p}, _XmlOrder()
    )
    assert lively[0].meter is not None and lively[0].meter.release_s == pytest.approx(0.1)


def test_a_meter_that_writes_no_parameter_any_effect_reads_stays_in_skipped() -> None:
    p = _plugin()
    manifest = {"Key": "Wah", "Effects": [{"Name": "Wah_0"}, {"Name": "Wah_1"}], "Knobs": []}
    bank = _meter_bank(1, 0xABCD)
    # the effect's RTPCs read another parameter than the one the Meter writes
    meter_blob = struct.pack("<fffffBI", 0.0, 0.1, -36.0, -12.0, 0.0, 1, 0x1234)
    other = _bank(
        [
            _fx(gb.fnv1("Wah_0"), tr.METER, meter_blob, []),
            _fx(gb.fnv1("Wah_1"), p.game_id, struct.pack("<fBiff", 3.0, 1, 0, 0.0, 58.0),
                [(0xABCD, 0, 0, [(-36.0, 1.0, 4), (-12.0, 51.0, 4)])]),
        ]
    )
    for b in (other, bank):
        effects, skipped = tr.gear_effects(manifest, b, {}, {p.game_id: p}, _XmlOrder())
        assert len(effects) == 1
    effects, skipped = tr.gear_effects(manifest, other, {}, {p.game_id: p}, _XmlOrder())
    assert effects[0].meter is None
    assert skipped == ["Wah: Wwise Meter (moves a wah while the game runs)"]


def test_the_gain_between_the_meter_and_the_effect_changes_what_the_meter_hears() -> None:
    """A wah's Sens knob: an EQ boosts the signal for the Meter and a second one
    right after it takes the boost back."""
    eq = w.Plugin("Wwise Parametric EQ", 0, 31, (w.Prop("OutputLevel", "Real32", 15, -96.0, 24.0),))
    flanger = _plugin()
    bank = _bank(
        [
            _fx(gb.fnv1("W_0"), eq.game_id, struct.pack("<f", 6.0), []),
            _fx(gb.fnv1("W_1"), tr.METER, struct.pack("<fffffBI", 0, 0.1, -36, -12, 0, 1, 77), []),
            _fx(gb.fnv1("W_2"), eq.game_id, struct.pack("<f", -6.0), []),
            _fx(gb.fnv1("W_3"), flanger.game_id, struct.pack("<fBiff", 3.0, 1, 0, 0.0, 58.0),
                [(77, 0, 0, [(-36.0, 1.0, 4), (-12.0, 51.0, 4)])]),
        ]
    )
    manifest = {"Key": "W", "Effects": [{"Name": f"W_{i}"} for i in range(4)], "Knobs": []}
    plugins = {eq.game_id: eq, flanger.game_id: flanger}
    effects, _ = tr.gear_effects(manifest, bank, {}, plugins, _XmlOrder())
    assert len(effects) == 3
    meter = effects[2].meter
    assert meter is not None and meter.offset_db == pytest.approx(6.0)  # +6 dB at the Meter


def test_what_the_gear_switched_off_or_barely_moves_is_not_played_level_by_level() -> None:
    """A wah's Auto knob turns its auto EQ band off: its frequency, Q and the
    like are not heard; an output level that moves under 3 dB is not worth six
    renders."""

    def drive(name: str, low: float, high: float) -> w.MeterDrive:
        return w.MeterDrive(name, 0, ((-36.0, low, 4), (-12.0, high, 4)))

    drives = [
        drive("PreEQBand1Frequency", 300, 3000),  # band 1 is off
        drive("PreEQBand2Frequency", 300, 3000),
        drive("OutputLevel", 14.6, 16.9),  # 2.3 dB
    ]
    values = {"PreEQBand1Enable": False, "PreEQBand2Enable": True}
    kept = tr._moving_drives(drives, values, _meter(min_db=-36.0, max_db=-12.0))
    assert [d.prop for d in kept] == ["PreEQBand2Frequency"]
    loud = [*drives[:1], drive("OutputLevel", 14.6, 24.9)]
    kept = tr._moving_drives(loud, {"PreEQBand1Enable": True}, _meter(min_db=-36, max_db=-12))
    assert [d.prop for d in kept] == ["PreEQBand1Frequency", "OutputLevel"]


def test_a_render_made_before_the_meter_was_played_is_made_again() -> None:
    import hashlib
    import json

    tone = {"amp": {"key": "Amp_A", "knobs": {}}, "cabinet": {"key": "Cab_A"}}
    gear = {k: tone.get(k) for k in ("amp", "cabinet", "pre", "post", "racks")}
    old = hashlib.sha1(json.dumps(gear, sort_keys=True).encode())
    old.update(b"guitar")
    old.update(b"v1")
    assert tr.tone_key(tone, "guitar") != old.hexdigest()


# ── the numpy and the plain-Python sample loops agree ───────────────────────────
def _both(fn: Callable[[], Any]) -> tuple[Any, Any]:
    """``fn`` with numpy and without it: (numpy result, plain result)."""
    pytest.importorskip("numpy")
    fast = fn()
    real = w._numpy
    w._numpy = lambda: None
    try:
        slow = fn()
    finally:
        w._numpy = real
    return fast, slow


def _noise(n: int, amp: float = 1.0) -> list[float]:
    import random

    rng = random.Random(7)
    return [amp * (rng.random() * 2 - 1) for _ in range(n)]


def test_peak_agrees_with_and_without_numpy() -> None:
    a = array.array("f", _noise(5000, 1.7))
    fast, slow = _both(lambda: w.peak(a))
    assert fast == slow == max(abs(v) for v in a)
    assert _both(lambda: w.peak(array.array("f")))[0] == 0.0
    assert _both(lambda: w.peak([0.25, -0.75]))[0] == 0.75


def test_pcm16_rounds_halves_to_even_and_holds_within_full_scale() -> None:
    k = 1 / 32767
    vals = [0.0, 0.5 * k, 1.5 * k, 2.5 * k, -0.5 * k, -1.5 * k, 1.0, -1.0, 3.0, -3.0, 0.3, -0.7]
    fast, slow = _both(lambda: w.to_pcm16_bytes(vals))
    assert fast == slow
    got = struct.unpack(f"<{len(vals)}h", fast)
    assert got[:6] == (0, 0, 2, 2, 0, -2)
    assert got[6:10] == (32767, -32767, 32767, -32767)
    big = _noise(200_000, 1.4)
    fast, slow = _both(lambda: w.to_pcm16_bytes(big, 0.5))
    assert fast == slow


def test_pcm16_round_trips_to_floats_with_and_without_numpy() -> None:
    ints = array.array("h", [0, 1, -1, 32767, -32768, 12345, -5000, 7])
    body = ints.tobytes()
    fast, slow = _both(lambda: w.pcm16_to_float(body))
    assert list(fast) == list(slow) == [v / 32768 for v in ints]
    stereo = _both(lambda: w.pcm16_to_float(body, 2))
    assert list(stereo[0]) == list(stereo[1]) == [v / 32768 for v in ints[::2]]
    assert list(w.pcm16_to_float(body + b"\x01")) == [v / 32768 for v in ints]  # a stray byte


def test_scaling_agrees_with_and_without_numpy() -> None:
    a = array.array("f", _noise(3000))
    fast, slow = _both(lambda: w.scale(a, 0.2512))
    assert fast == slow == array.array("f", (v * 0.2512 for v in a))
    assert _both(lambda: w.scale([0.1, -0.3], 0.5))[0] == array.array("f", [0.05, -0.15])


def test_meter_envelope_weights_and_mix_agree_with_and_without_numpy() -> None:
    sig = array.array("f", _noise(24000 + 17, 0.4))  # a last block shorter than the rest
    for kw in ({}, {"rms": True}, {"attack_s": 0.01, "release_s": 0.05, "hold_s": 0.02}):
        fast, slow = _both(partial(w.meter_envelope, sig, _meter(**kw)))
        assert len(fast) == len(slow) == 501
        assert fast == pytest.approx(slow, abs=1e-9)
    env = w.meter_envelope(sig, _meter())
    for levels in ([-20.0], [-30.0, -25.0, -20.0, -15.0, -10.0, -5.0]):
        fast, slow = _both(partial(w.level_weights, env, levels))
        assert [list(x) for x in fast] == [list(x) for x in slow]
        for i in range(len(env)):
            assert sum(x[i] for x in fast) == pytest.approx(1.0, abs=1e-6)
    weights = w.level_weights(env, [-30.0, -20.0, -10.0])
    got = array.array("f", _noise(len(sig) + 300))  # the render runs on past the envelope
    start = array.array("f", _noise(len(sig) + 100))
    for first in (None, start):
        fast, slow = _both(
            lambda f=first: w._mix(  # type: ignore[misc]
                None if f is None else array.array("f", f), got, weights[1], 48
            )
        )
        assert fast == slow
        assert len(fast) == len(got)


# ── stereo: the effects after the cabinet make the width ────────────────────────
def _pcm_wem_channels(chans: list[list[float]]) -> bytes:
    """A PCM .wem of several channels, interleaved (as Wwise 2013 writes one)."""
    n = len(chans)
    frames = [
        max(-32768, min(32767, round(v * 32768))) for fr in zip(*chans, strict=True) for v in fr
    ]
    data = struct.pack(f"<{len(frames)}h", *frames)
    fmt = struct.pack("<HHIIHH", 0xFFFE, n, 48000, 96000 * n, 2 * n, 16) + b"\x00" * 8
    body = b"WAVEfmt " + struct.pack("<I", len(fmt)) + fmt
    body += b"data" + struct.pack("<I", len(data)) + data
    return b"RIFF" + struct.pack("<I", len(body)) + body


def test_a_two_channel_wav_holds_left_and_right_as_written(tmp_path: Path) -> None:
    left = array.array("f", [0.5, -0.25, 1.5, 0.0])
    right = array.array("f", [0.1, 0.2, -0.3, -2.0])
    pairs = []
    for k in ("same", "different"):
        path = tmp_path / f"{k}.wav"
        if k == "same":
            w.write_wav16(path, left, 0.5, channels=2)
        else:
            w.write_wav16(path, left, 0.5, right=right)
        with wave.open(str(path)) as f:
            assert f.getnchannels() == 2 and f.getframerate() == w.SAMPLE_RATE
            raw = f.readframes(f.getnframes())
        pairs.append(struct.unpack("<8h", raw))
    first = struct.unpack("<4h", w.to_pcm16_bytes(left, 0.5))
    assert pairs[0][0::2] == pairs[0][1::2] == first  # two identical channels
    ints = pairs[1]
    assert ints[0::2] == first
    assert ints[1::2] == struct.unpack("<4h", w.to_pcm16_bytes(right, 0.5))
    assert ints[7] == -round(1.0 * 32767)  # past full scale is held, not wrapped
    mono = tmp_path / "m.wav"
    w.write_wav16(mono, left, 0.5)  # the one-channel file is what it was
    with wave.open(str(mono)) as f:
        assert f.getnchannels() == 1
    with pytest.raises(ValueError):
        w.write_wav16(tmp_path / "x.wav", left, channels=3)
    with pytest.raises(ValueError):
        w.write_wav16(tmp_path / "x.wav", left, right=right[:3])


def test_stereo_pcm_interleaves_the_same_with_and_without_numpy() -> None:
    a = array.array("f", _noise(1001, 1.3))
    b = array.array("f", _noise(1001, 0.4))
    fast, slow = _both(lambda: w.interleave_pcm16(w.to_pcm16_bytes(a), w.to_pcm16_bytes(b)))
    assert fast == slow and len(fast) == 4 * 1001
    both = array.array("h")
    both.frombytes(fast)
    assert both[0::2].tobytes() == w.to_pcm16_bytes(a)
    assert both[1::2].tobytes() == w.to_pcm16_bytes(b)
    f1, s1 = _both(lambda: w.mono_sum(a, b))
    assert f1 == s1 and f1[3] == pytest.approx((a[3] + b[3]) / 2, abs=1e-7)


def test_every_channel_of_a_pcm_wem_reads_back_and_the_first_is_still_the_mono_read() -> None:
    wem = _pcm_wem_channels([[0.0, 0.5, -0.25], [0.25, -0.5, 0.125]])
    left, right = w.read_pcm_wem_channels(wem)
    assert list(left) == [0.0, 0.5, -0.25] and list(right) == [0.25, -0.5, 0.125]
    assert isinstance(left, array.array) and isinstance(right, array.array)
    assert list(w.read_pcm_wem(wem)) == [0.0, 0.5, -0.25]  # channel 1, as before
    assert [list(c) for c in w.read_pcm_wem_channels(_pcm_wem([0.5, 0.25]))] == [[0.5, 0.25]]
    fast, slow = _both(lambda: [list(c) for c in w.read_pcm_wem_channels(wem)])
    assert fast == slow
    with pytest.raises(w.WwiseRenderError):
        w.read_pcm_wem_channels(b"OggS" + b"\x00" * 40)


def test_a_stereo_float_wav_says_its_channels_and_reads_each_back(tmp_path: Path) -> None:
    path = tmp_path / "s.wav"
    tr.write_f32(path, [0.0, 1.5, -2.25], right=[0.5, -1.0, 8.0])
    data = path.read_bytes()
    assert struct.unpack_from("<H", data, 22)[0] == 2  # the header's channel count
    assert struct.unpack_from("<I", data, 28)[0] == 48000 * 8 and len(data) == 44 + 24
    assert list(tr.read_f32(data)) == [0.0, 1.5, -2.25]
    assert list(tr.read_f32(data, 1)) == [0.5, -1.0, 8.0]
    tr.write_f32(path, [0.0, 1.5])
    assert struct.unpack_from("<H", path.read_bytes(), 22)[0] == 1
    fast, slow = _both(lambda: tr._interleave_f32(array.array("f", [1, 2]), [3.0, 4.0]))
    assert fast == slow == struct.pack("<4f", 1, 3, 2, 4)
    with pytest.raises(ValueError):
        tr.write_f32(path, [0.0, 1.0], right=[0.0])


def test_a_stereo_render_is_kept_under_its_own_key_and_the_mono_key_is_as_it_was() -> None:
    import hashlib
    import json

    tone = {"amp": {"key": "Amp_A", "knobs": {"Amp_A_Gain": 10}}, "cabinet": {"key": "Cab_A"}}
    gear = {k: tone.get(k) for k in ("amp", "cabinet", "pre", "post", "racks")}
    old = hashlib.sha1(json.dumps(gear, sort_keys=True).encode())
    old.update(b"guitar")
    old.update(b"v2")
    assert tr.tone_key(tone, "guitar") == tr.tone_key(tone, "guitar", False) == old.hexdigest()
    assert tr.tone_key(tone, "guitar", True) != old.hexdigest()
    assert tr.tone_key(tone, "guitar", True) == tr.tone_key(tone, "guitar", stereo=True)
    assert tr.tone_key(tone, "bass", True) != tr.tone_key(tone, "guitar", True)


@pytest.fixture()
def stereo_wwise(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """A fake Wwise whose effect is x4 (and the plug-in's OutputLevel, in dB) on
    every channel of the input, at 16 bits like the real one; records each pass's
    channels, gains and OutputLevel."""
    root = tmp_path / "wwise"
    (root / w.PLUGINS_RELATIVE).mkdir(parents=True)
    (root / w.PLUGINS_RELATIVE / "AkGain.xml").write_text(GAIN_XML, encoding="utf-8")
    (root / w.PLUGINS_RELATIVE / "Test.xml").write_text(XML, encoding="utf-8")
    w.load_plugins.cache_clear()
    seen: list[dict[str, Any]] = []

    def run(_root: Path, wproj: Path, audio_s=0.0) -> str:
        amh = (wproj.parent / "Actor-Mixer Hierarchy" / "Default Work Unit.wwu").read_text(
            encoding="utf-8"
        )
        gains = [
            float(g) for g in re.findall(r'Name="FullBandGain" Type="Real32" Value="([^"]+)"', amh)
        ]
        level = sum(
            float(g) for g in re.findall(r'Name="OutputLevel" Type="Real32" Value="([^"]+)"', amh)
        )
        with wave.open(str(wproj.parent / "Originals" / "SFX" / "Input.wav")) as f:
            n, frames = f.getnchannels(), f.getnframes()
            ints = struct.unpack(f"<{n * frames}h", f.readframes(frames))
        seen.append({"channels": n, "gains": gains, "level": level})
        k = 10 ** ((gains[0] + level + gains[1]) / 20) * 4
        chans = [
            [max(-1.0, min(32767 / 32768, v / 32767 * k)) for v in ints[c::n]] for c in range(n)
        ]
        out = wproj.parent / ".cache" / "Windows" / "SFX"
        out.mkdir(parents=True)
        (out / "Input_1234.wem").write_bytes(_pcm_wem_channels(chans))
        return "ok"

    monkeypatch.setattr(w, "_run_cli", run)
    yield root, seen
    w.load_plugins.cache_clear()


def test_a_stereo_pass_takes_one_channel_as_both_and_gives_a_pair(
    stereo_wwise, tmp_path: Path
) -> None:
    root, seen = stereo_wwise
    p = w.load_plugins(root)[0x007D0003]
    samples = [0.0, 0.1, -0.2, 0.05]
    left, right = w.render_pass(root, tmp_path / "w", [w.Effect(p)], samples, stereo=True)
    assert seen[0]["channels"] == 2
    assert list(left) == pytest.approx([v * 4 for v in samples], abs=1e-3) == list(right)
    # the mono pass is the mono pass: one channel in, one channel out
    one = w.render_pass(root, tmp_path / "m", [w.Effect(p)], samples)
    assert seen[1]["channels"] == 1 and list(one) == pytest.approx(list(left), abs=1e-6)


def test_both_channels_of_a_stereo_pass_share_one_input_scale_and_one_output_gain(
    stereo_wwise, tmp_path: Path
) -> None:
    """The right channel is the one past full scale (going in, and again coming
    out at x4): the left must be given the very gain the right needs, or the two
    sides would differ in level."""
    root, seen = stereo_wwise
    p = w.load_plugins(root)[0x007D0003]
    left_in, right_in = [0.0, 0.1, -0.2, 0.05], [0.0, 1.5, -0.75, 0.3]
    left, right = w.render_pass(
        root, tmp_path / "w", [w.Effect(p)], (left_in, right_in), stereo=True
    )
    assert [s["channels"] for s in seen] == [2, 2]
    assert seen[0]["gains"][0] == pytest.approx(-20 * math.log10(0.89 / 1.5), abs=1e-3)
    assert [s["gains"][1] for s in seen] == [0.0, -18.0]  # retried because R clipped
    assert list(left) == pytest.approx([v * 4 for v in left_in], abs=1e-3)
    assert list(right) == pytest.approx([v * 4 for v in right_in], abs=1e-3)
    assert w.as_pair(left_in) == (left_in, left_in)
    assert w.as_pair((left_in, right_in)) == (left_in, right_in)


def test_a_stereo_chain_takes_the_first_pass_mono_and_passes_pairs_after(
    stereo_wwise, tmp_path: Path
) -> None:
    root, seen = stereo_wwise
    p = w.load_plugins(root)[0x007D0003]
    left, right = w.render_chain(root, tmp_path / "c", [w.Effect(p)] * 3, [0.01], stereo=True)
    assert [s["channels"] for s in seen] == [2, 2]  # 2 passes, both in stereo
    assert list(left) == pytest.approx([0.16], abs=1e-3) == list(right)
    assert w.render_chain(root, tmp_path / "e", [], [0.5], stereo=True) == ([0.5], [0.5])
    assert w.render_chain(root, tmp_path / "m", [w.Effect(p)] * 3, [0.01]) == pytest.approx(
        [0.16], abs=1e-3
    )
    assert [s["channels"] for s in seen[2:]] == [1, 1]  # not asked: as before


def test_a_metered_effect_in_stereo_hears_the_sum_and_mixes_both_channels_alike(
    stereo_wwise, tmp_path: Path
) -> None:
    root, seen = stereo_wwise
    p = w.load_plugins(root)[0x007D0003]
    wah = _wah(p)
    dry = _soft_then_loud()
    quiet = [0.0] * len(dry)
    # the right channel is silent: the Meter hears half of the left's level
    left, right = w.render_chain(root, tmp_path / "s", [wah], (dry, quiet), stereo=True)
    assert len(left) == len(right) == len(dry) and not any(right)
    assert {s["channels"] for s in seen} == {2}
    assert wah.meter is not None
    heard = w.meter_envelope([v / 2 for v in dry], wah.meter)
    assert w.meter_envelope(w.mono_sum(dry, quiet), wah.meter) == pytest.approx(heard, abs=1e-6)
    # the same input on both sides: each side is the mono render, bit for bit
    seen.clear()
    both = w.render_chain(root, tmp_path / "b", [wah], dry, stereo=True)
    one = w.render_chain(root, tmp_path / "o", [wah], dry)
    assert list(both[0]) == list(both[1]) == list(one)
    assert [s["channels"] for s in seen] == [2, 2, 1, 1]  # the two levels the notes reach
    assert w.render_chain(root, tmp_path / "x", [wah], [0.0] * 4800, stereo=True)[0] is not None


def test_a_render_in_stereo_runs_only_what_follows_the_cabinet_in_stereo(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    p = _plugin()
    before, after = [w.Effect(p)], [w.Effect(p, {"id": 1})]
    chain = tr.Chain(before=before, cabinet="Cab_A", after=after)
    monkeypatch.setattr(tr, "tone_chain", lambda *a: chain)
    calls: list[tuple[str, Any, bool]] = []

    def fake_chain(root, work, effects, samples, on_pass=None, stereo=False):
        calls.append((work.name, effects, stereo))
        if on_pass:
            on_pass()
        return ([0.5], [0.25]) if stereo else [0.125]

    monkeypatch.setattr(w, "render_chain", fake_chain)
    monkeypatch.setattr(tr, "convolve_cabinet", lambda samples, ir, level, work: samples)

    def render(**kw):
        return tr.render_tone_channels(
            {}, [0.1], tmp_path, tmp_path, tmp_path, lambda key: ([1.0], 0.0), **kw
        )

    chans, _ = render(stereo=True)
    assert calls == [("before", before, False), ("after", after, True)]
    assert [list(c) for c in chans] == [[0.5], [0.25]]
    calls.clear()
    chans, _ = render()
    assert calls == [("before", before, False), ("after", after, False)]
    assert [list(c) for c in chans] == [[0.125]]
    mono, _ = tr.render_tone({}, [0.1], tmp_path, tmp_path, tmp_path, lambda key: ([1.0], 0.0))
    assert list(mono) == [0.125]
    # nothing after the cabinet: one channel even when asked for two
    chain.after = []
    calls.clear()
    chans, _ = render(stereo=True)
    assert [list(c) for c in chans] == [[0.125]] and [c[2] for c in calls] == [False]


# ── a WwiseCLI that gets stuck ─────────────────────────────────────────────────
def _fake_cli(tmp_path: Path, script: str) -> Path:
    cli = tmp_path / w.CLI_RELATIVE
    cli.parent.mkdir(parents=True)
    cli.write_text(f"#!/bin/sh\ncd {tmp_path}\n{script}\n")
    cli.chmod(0o755)
    return tmp_path


@pytest.mark.skipif(sys.platform == "win32", reason="the fake CLI is a shell script")
def test_a_stuck_wwise_is_stopped_with_its_children_and_tried_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The first run leaves a child holding its output and never ends; the second works."""
    monkeypatch.setattr(w, "CLI_TIMEOUT_S", 0.5)
    root = _fake_cli(
        tmp_path,
        "echo x >> runs\n"
        "if [ $(wc -l < runs) = 1 ]; then sleep 30 & echo $! > child; wait; fi\necho done",
    )
    started = time.monotonic()
    assert w._run_cli(root, tmp_path / "p.wproj").strip() == "done"
    assert time.monotonic() - started < 5
    assert (tmp_path / "runs").read_text().count("x") == 2
    child = int((tmp_path / "child").read_text())
    stat = Path(f"/proc/{child}/stat")
    time.sleep(0.2)
    assert not stat.exists() or stat.read_text().split(") ")[1][0] == "Z"  # not running


@pytest.mark.skipif(sys.platform == "win32", reason="the fake CLI is a shell script")
def test_a_wwise_stuck_twice_is_an_error_with_what_it_said(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(w, "CLI_TIMEOUT_S", 0.3)
    root = _fake_cli(tmp_path, "echo x >> runs\necho Loading project\nsleep 30")
    with pytest.raises(w.WwiseRenderError, match="did not finish.*Loading project"):
        w._run_cli(root, tmp_path / "p.wproj")
    assert (tmp_path / "runs").read_text().count("x") == 2


@pytest.mark.skipif(sys.platform == "win32", reason="the fake CLI is a shell script")
def test_a_longer_song_gives_wwise_longer(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(w, "CLI_TIMEOUT_S", 0.2)
    root = _fake_cli(tmp_path, "sleep 0.7\necho done")
    assert w._run_cli(root, tmp_path / "p.wproj", audio_s=20).strip() == "done"

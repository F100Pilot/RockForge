"""Rendering through the player's own Wwise 2013 (wwise2013, tone_render): every
rule here is checked without Wwise — plug-in descriptions and banks are built in
the test, and a fake WwiseCLI behaves like the real one (16-bit output, the
project's own Gain stages)."""

from __future__ import annotations

import re
import struct
import wave
import xml.etree.ElementTree as ET
from pathlib import Path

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

    def run(_root: Path, wproj: Path) -> str:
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

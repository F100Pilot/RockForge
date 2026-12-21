"""Render audio through the player's own Wwise 2013 — the engine family Rocksmith
2014 was built with — and its own effect plug-ins.

The game's gear is Wwise effects (Guitar Distortion, Parametric EQ, Flanger, …,
and the third-party iZotope Trash and McDSP FutzBox that the PC version uses).
Wwise 2013.2 ships every one of them, and its command line can apply an effect
to a sound while converting it ("Render" on the effect slot, ``RenderEffectN``).
RockForge writes a small project of its own (schema 62) holding one sound with
the effects and their values, runs ``WwiseCLI -GenerateSoundBanks``, and reads the
converted PCM ``.wem`` back — the effects' sound is Wwise's, not an imitation.
Nothing of Wwise is copied: the plug-in descriptions (``plugins/*.xml``) are read
from the player's installation at run time, like the game's own files.

What a plug-in's values are, from a game's FX object: the description lists
every property with its type and its engine id (``AudioEnginePropertyID`` — the
number the game's knob curves name). The bytes are the properties in the
description's order for the third-party plug-ins (checked on every one the game
uses: 104 Trash Multiband Distortion, 172 FutzBox, 18 Trash Delay, 12 Trash
Filters blocks, no value out of its range); Audiokinetic's own write some in
another order (the Flanger), so their layout is LEARNED from Wwise itself
(``learn_layout``): a bank generated with every property at a distinct value
shows where each one lands. Wwise refuses to put an unlicensed third-party
plug-in in a bank, but renders it ("No license for 'McDSP FutzBox'" only on a
bank), so those two routes are exactly the ones that work.

Levels: Wwise writes 16-bit PCM, so a value past full scale would clip. Each pass
holds at most ``EFFECTS_PER_PASS`` effects between two Wwise Gain stages — the
level the previous pass took down given back first, then taken down again so
the output peaks under full scale — and the next pass starts from there.

A wah that moves with picking strength (the auto wahs: US Wah, UK Wah with Auto
on, the auto filters). In the game's gear banks a Wwise Meter (plug-in 0x00810003,
object type 18 like any effect) does not change the sound: it measures the level
of what reaches it and writes it, in dB, to a game parameter. Its 25-byte block
is attack s, release s, min dB, max dB, hold s (five float32), a mode byte (the
description's ``MeterMode``: 0 peak, 1 RMS) and the parameter's id (uint32) — the
same id an RTPC of the effect that follows it (a Parametric EQ, a Guitar
Distortion, a Flanger, a Tremolo) names as its source. Such an RTPC's curve takes
that level in dB on its x axis (the points sit on the meter's min and max, usually
-36 and -12 dB, a few on 0..-36), unlike a knob's, whose x is 0-100 (or the
knob's own range): the game reads the curve at the measured level, writes the
property it names (``param`` is the property's engine id) and the effect plays
with it. Only the gears whose manifest lists a Meter have one (Bass_Pedal_*
AutoFilter/BassWah/MBComp, Pedal_AutoFilter/AutoVibe/BobFilter/ModernWah/RingMod/
TremOle/UKWah/USWah, Rack_StudioWahFilter/SynthFilter); Bass_Pedal_MBComp has two
meters with one effect between them. A render has no game running, so
``render_chain`` measures the level itself (``meter_envelope``) and plays the
effect at ``METER_LEVELS`` values, mixing them by how near the level is to each
(``level_weights``). Assumptions, not read from Wwise: attack and release are time
constants of a one-pole follower (0 = at once) on the peak or the RMS level, hold
keeps a peak that long before the release starts, the level is measured at the
input of the effect itself (the Meter's own place in the chain is not kept), the
curves' non-constant segments are read as lines (all of the game's curves are
read that way, here and in the preview).
"""

from __future__ import annotations

import array
import contextlib
import functools
import hashlib
import json
import logging
import math
import os
import re
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import time
import uuid
import wave
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, cast

log = logging.getLogger(__name__)

CLI_RELATIVE = Path("Authoring") / "Win32" / "Release" / "bin" / "WwiseCLI.exe"
PLUGINS_RELATIVE = Path("Authoring") / "Win32" / "Release" / "bin" / "plugins"
SCHEMA = 62
SAMPLE_RATE = 48000
EFFECTS_PER_PASS = 2  # + a Gain in front and one behind: the four slots of a sound
GAIN_PLUGIN = (0, 139)  # Wwise Gain
CLI_TIMEOUT_S = 45.0
TYPE_FORMAT = {"int32": "i", "Uint32": "I", "Real32": "f", "bool": "B"}


class WwiseRenderError(RuntimeError):
    """The render could not be made (the message says why)."""


# ── finding Wwise 2013 ──────────────────────────────────────────────────────────
def find_wwise2013(bases: list[Path] | None = None) -> Path | None:
    """The root of an installed Wwise 2013 (the folder holding ``Authoring``), or
    None: ``ROCKFORGE_WWISE2013_ROOT``, else ``Audiokinetic/Wwise*2013*`` under the
    Program Files folders."""
    named = os.environ.get("ROCKFORGE_WWISE2013_ROOT", "").strip()
    if named and (Path(named) / CLI_RELATIVE).is_file():
        return Path(named)
    if bases is None:
        bases = [
            Path(p)
            for p in (
                os.environ.get("PROGRAMFILES(X86)"),
                os.environ.get("PROGRAMFILES"),
                r"C:\Program Files (x86)",
                r"C:\Program Files",
            )
            if p
        ]
    for base in bases:
        ak = base / "Audiokinetic"
        if not ak.is_dir():
            continue
        for folder in sorted(ak.iterdir(), reverse=True):
            if "2013" in folder.name and (folder / CLI_RELATIVE).is_file():
                return folder
    return None


# ── the plug-ins' own descriptions ──────────────────────────────────────────────
@dataclass(frozen=True)
class Prop:
    name: str
    type: str
    engine_id: int | None
    low: float | None = None
    high: float | None = None
    enum: tuple[int, ...] = ()
    default: str | None = None


@dataclass(frozen=True)
class Plugin:
    name: str
    company: int
    plugin_id: int
    props: tuple[Prop, ...]

    @property
    def game_id(self) -> int:
        """The id a game's bank gives this effect: (plugin << 16) | (company << 4) | 3."""
        return (self.plugin_id << 16) | (self.company << 4) | 3

    def by_engine_id(self) -> dict[int, Prop]:
        return {p.engine_id: p for p in self.props if p.engine_id is not None}


_PROP = re.compile(r'<Property Name="([^"]+)" Type="([^"]+)"[^>]*>(.*?)</Property>', re.S)


def parse_plugin_xml(text: str) -> list[Plugin]:
    """Every effect plug-in a Wwise plug-in description declares."""
    out = []
    for m in re.finditer(
        r'<EffectPlugin\s+Name="([^"]+)"\s+CompanyID="(\d+)"\s+PluginID="(\d+)"', text
    ):
        end = text.find("</EffectPlugin>", m.end())
        body = text[m.end() : end if end >= 0 else len(text)]
        props = []
        for name, typ, inner in _PROP.findall(body):
            eid = re.search(r"<AudioEnginePropertyID>(\d+)<", inner)
            low = re.search(r"<Min>([^<]+)</Min>", inner)
            high = re.search(r"<Max>([^<]+)</Max>", inner)
            enum = (
                tuple(int(v) for v in re.findall(r"<Value[^>]*>(-?\d+)</Value>", inner))
                if "<Enumeration" in inner
                else ()
            )
            dv = re.search(r"<DefaultValue>([^<]*)<", inner)
            props.append(
                Prop(
                    name,
                    typ,
                    int(eid.group(1)) if eid else None,
                    float(low.group(1)) if low else None,
                    float(high.group(1)) if high else None,
                    enum,
                    dv.group(1) if dv else None,
                )
            )
        out.append(Plugin(m.group(1), int(m.group(2)), int(m.group(3)), tuple(props)))
    return out


@functools.lru_cache(maxsize=4)
def load_plugins(root: Path) -> dict[int, Plugin]:
    """The installation's effect plug-ins, by the id a game's bank names them with."""
    plugins: dict[int, Plugin] = {}
    for xml in sorted((root / PLUGINS_RELATIVE).glob("*.xml")):
        try:
            for p in parse_plugin_xml(xml.read_text(encoding="utf-8", errors="replace")):
                if all(pr.type in TYPE_FORMAT for pr in p.props):
                    plugins[p.game_id] = p
        except OSError:
            continue
    return plugins


# ── where each property sits in a game's bytes ──────────────────────────────────
def xml_order_layout(plugin: Plugin) -> list[tuple[str, int]]:
    """(property, offset) in the description's order."""
    out, offset = [], 0
    for p in plugin.props:
        out.append((p.name, offset))
        offset += struct.calcsize("<" + TYPE_FORMAT[p.type])
    return out


def blob_size(plugin: Plugin) -> int:
    return sum(struct.calcsize("<" + TYPE_FORMAT[p.type]) for p in plugin.props)


def sentinel(prop: Prop, i: int, n: int, salt: int) -> Any:
    """A value for property i of n that no other property of that probe shares."""
    if prop.type == "Real32":
        low, high = (
            (prop.low, prop.high)
            if prop.low is not None and prop.high is not None
            else (0.0, 1000.0)
        )
        # a step distinct for every i: 5 and a prime above n share no factor
        prime = next(q for q in range(n + 2, 4 * n + 8) if all(q % d for d in range(2, q)))
        step = (i * 5 + salt) % prime + 1
        return round(low + (high - low) * (0.03 + 0.94 * step / (prime + 1)), 3)
    if prop.type == "bool":
        return bool((i + salt) % 2)
    if prop.enum:
        return prop.enum[(i + salt) % len(prop.enum)]
    low = int(prop.low) if prop.low is not None else 0
    high = int(prop.high) if prop.high is not None else 10
    return low + (i + salt) % max(1, high - low + 1)


def solve_layout(
    plugin: Plugin, probes: list[tuple[list[Any], bytes]]
) -> list[tuple[str, int]] | None:
    """Where each property sits, from banks Wwise wrote with known values: every
    float found at one offset (the same in every probe), the other properties in
    the gaps left in the description's order; every value then checked in every
    probe. None when the bytes do not tell."""
    size = blob_size(plugin)
    if not probes or any(len(blob) != size for _, blob in probes):
        return None
    placed: dict[str, int] = {}
    for idx, prop in enumerate(plugin.props):
        if prop.type != "Real32":
            continue
        common: set[int] | None = None
        for values, blob in probes:
            hits = {
                o
                for o in range(0, size - 3)
                if abs(struct.unpack_from("<f", blob, o)[0] - float(values[idx])) < 1e-3
            }
            common = hits if common is None else common & hits
        if not common or len(common) != 1:
            return None
        placed[prop.name] = next(iter(common))
    taken: set[int] = set()
    for off in placed.values():
        taken.update(range(off, off + 4))
    free = [o for o in range(size) if o not in taken]
    # the others where their known value is, in every probe: the wider first, so a
    # flag is never taken for the first byte of a number
    rest = [(i, p) for i, p in enumerate(plugin.props) if p.name not in placed]
    rest.sort(key=lambda ip: -struct.calcsize("<" + TYPE_FORMAT[ip[1].type]))
    for idx, prop in rest:
        fmt = "<" + TYPE_FORMAT[prop.type]
        width = struct.calcsize(fmt)
        start = next(
            (
                o
                for o in free
                if all(o + k in free for k in range(width))
                and all(
                    int(struct.unpack_from(fmt, blob, o)[0]) == int(values[idx])
                    for values, blob in probes
                )
            ),
            None,
        )
        if start is None:
            return None
        placed[prop.name] = start
        for k in range(width):
            free.remove(start + k)
    layout = [(p.name, placed[p.name]) for p in plugin.props]
    for values, blob in probes:  # every value where the layout says
        got = decode(plugin, blob, layout)
        for prop, want in zip(plugin.props, values, strict=True):
            have = got[prop.name]
            if prop.type == "Real32":
                if abs(have - float(want)) > 1e-3:
                    return None
            elif int(have) != int(want):
                return None
    return layout


def counted_layout(plugin: Plugin, blob: bytes) -> list[tuple[str, int]] | None:
    """The Matrix Reverb's block: the description's order, but only as many
    ``DelayTimeN`` as its ``NumberOfDelays`` (the game's 45- and 61-byte blocks are
    4 and 8 delays). None for any other plug-in, or when the sizes disagree."""
    if plugin.name != "Wwise Matrix Reverb":
        return None
    out, offset, count = [], 0, None
    for p in plugin.props:
        m = re.fullmatch(r"DelayTime(\d+)", p.name)
        if m and (count is None or int(m.group(1)) > count):
            continue
        if offset + struct.calcsize("<" + TYPE_FORMAT[p.type]) > len(blob):
            return None
        out.append((p.name, offset))
        if p.name == "NumberOfDelays":
            (count,) = struct.unpack_from("<i", blob, offset)
        offset += struct.calcsize("<" + TYPE_FORMAT[p.type])
    return out if offset == len(blob) else None


def decode(plugin: Plugin, blob: bytes, layout: list[tuple[str, int]]) -> dict[str, Any]:
    types = {p.name: p.type for p in plugin.props}
    out: dict[str, Any] = {}
    for name, off in layout:
        (v,) = struct.unpack_from("<" + TYPE_FORMAT[types[name]], blob, off)
        out[name] = bool(v) if types[name] == "bool" else v
    return out


# ── a project of RockForge's own ────────────────────────────────────────────────
FOLDERS = {
    "Actor-Mixer Hierarchy": "AudioObjects",
    "Master-Mixer Hierarchy": "Busses",
    "SoundBanks": "SoundBanks",
    "Conversion Settings": "Conversions",
    "Effects": "Effects",
    "Events": "Events",
    "Attenuations": "Attenuations",
    "Game Parameters": "GameParameters",
    "Interactive Music Hierarchy": "InteractiveMusic",
    "States": "States",
    "Switches": "Switches",
    "Triggers": "Triggers",
    "Dynamic Dialogue": "DynamicDialogue",
    "Presets": "Presets",
    "Queries": "Queries",
    "Mixing Sessions": "MixingSessions",
    "Soundcaster Sessions": "SoundcasterSessions",
}


# ── curves (a game parameter's RTPC) ────────────────────────────────────────────
def eval_curve(points: list[list[float]], x: float) -> float:
    """The same reading as the preview's ``evalCurve``: constant segments (9)
    hold their value up to, not at, the next point; the others are linear."""
    if not points:
        return 0.0
    if x <= points[0][0]:
        return float(points[0][1])
    for (x0, y0, interp), (x1, y1, _) in zip(points, points[1:], strict=False):
        if x < x1:
            if interp == 9 or x1 == x0:
                return float(y0)
            return float(y0 + (y1 - y0) * (x - x0) / (x1 - x0))
    return float(points[-1][1])


def curve_value(scaling: int, y: float) -> float:
    return 20 * y if scaling == 2 else 10**y if scaling == 3 else y


def coerce_value(prop: Prop, v: float) -> Any:
    """A curve's value as the property holds it (a flag, a whole number, a float)."""
    if prop.type == "bool":
        return v >= 0.5
    return v if prop.type == "Real32" else round(v)


# ── a Wwise Meter and the property it drives ────────────────────────────────────
METER_LEVELS = 6  # values an effect driven by a Meter is rendered at
METER_MIN_SPAN_DB = 0.5  # a level moving less than this is one value, rendered once


@dataclass(frozen=True)
class MeterDrive:
    """One property an effect's RTPC sets from the Meter's level: the curve's
    points (level in dB, value, segment kind) and its scaling."""

    prop: str
    scaling: int
    points: tuple[tuple[float, float, int], ...]

    def value(self, db: float) -> float:
        return curve_value(self.scaling, eval_curve([list(p) for p in self.points], db))


@dataclass(frozen=True)
class Meter:
    """The Wwise Meter that moves an effect while the game runs (see the module
    docstring): how it follows the level, and what that level sets."""

    attack_s: float
    release_s: float
    min_db: float
    max_db: float
    hold_s: float = 0.0
    rms: bool = False
    drives: tuple[MeterDrive, ...] = ()
    # the Meter hears the level that reaches the effect plus this: what sits between
    # it and the effect in the gear (a wah's two EQs, one boosting for the Meter,
    # one taking it back) changes the level by the opposite of its gain
    offset_db: float = 0.0


@dataclass
class Effect:
    """One effect of a render: a plug-in and its property values. ``meter``: the
    values in ``drives`` follow the level that reaches the effect."""

    plugin: Plugin
    values: dict[str, Any] = field(default_factory=dict)
    meter: Meter | None = None


def _gid() -> str:
    return "{" + str(uuid.uuid4()).upper() + "}"


def _xml_value(prop: Prop, value: Any) -> str:
    if prop.type == "bool":
        return "True" if value else "False"
    if prop.type == "Real32":
        v = float(value)
        if not math.isfinite(v):
            v = 0.0
        if prop.low is not None and prop.high is not None:
            v = min(prop.high, max(prop.low, v))
        return repr(round(v, 6))
    v = int(value)
    if prop.low is not None and prop.high is not None:
        v = int(min(prop.high, max(prop.low, v)))
    return str(v)


def _work_unit(kind: str, wu: str, inner: str) -> str:
    return (
        f'<?xml version="1.0" encoding="utf-8"?>\n<WwiseDocument Type="WorkUnit" ID="{wu}" '
        f'SchemaVersion="{SCHEMA}">\n<{kind}>\n<WorkUnit Name="Default Work Unit" ID="{wu}" '
        f'PersistMode="Standalone">{inner}</WorkUnit>\n</{kind}>\n</WwiseDocument>\n'
    )


def write_project(root: Path, effects: list[Effect], render: bool = True) -> Path:
    """A schema-62 project with one sound, ``Originals/SFX/Input.wav``, carrying
    ``effects`` (at most four) — rendered into the converted media, or (``render``
    False) written in the bank as objects. Returns the ``.wproj``."""
    if len(effects) > 4:
        raise ValueError("a sound has four effect slots")
    shutil.rmtree(root, ignore_errors=True)
    (root / "Originals" / "SFX").mkdir(parents=True)
    wus = {f: _gid() for f in FOLDERS}
    bus, conv, sound, src, bank = _gid(), _gid(), _gid(), _gid(), _gid()
    inner = dict.fromkeys(FOLDERS, "")
    inner["Master-Mixer Hierarchy"] = (
        f'<ChildrenList><Bus Name="Master Audio Bus" ID="{bus}" /></ChildrenList>'
    )
    inner["Conversion Settings"] = (
        f'<ChildrenList><Conversion Name="PCM" ID="{conv}"><ConversionPluginInfoList>'
        '<ConversionPluginInfo Platform="Windows">'
        f'<ConversionPlugin Name="" ID="{_gid()}" PluginName="PCM" CompanyID="0" PluginID="1" />'
        "</ConversionPluginInfo></ConversionPluginInfoList></Conversion></ChildrenList>"
    )
    renders = (
        "".join(
            f'<Property Name="RenderEffect{i}" Type="bool">'
            "<ValueList><Value>True</Value></ValueList></Property>"
            for i in range(len(effects))
        )
        if render
        else ""
    )
    fx = ""
    for i, e in enumerate(effects):
        props = {p.name: p for p in e.plugin.props}
        plist = "".join(
            f'<Property Name="{n}" Type="{props[n].type}" Value="{_xml_value(props[n], v)}" />'
            for n, v in e.values.items()
            if n in props
        )
        fx += (
            f'<CustomEffect Platform="Windows" Index="{i}"><Effect Name="FX{i}" ID="{_gid()}" '
            f'PluginName="{e.plugin.name}" CompanyID="{e.plugin.company}" '
            f'PluginID="{e.plugin.plugin_id}">'
            f"<PropertyList>{plist}</PropertyList></Effect></CustomEffect>"
        )
    inner["Actor-Mixer Hierarchy"] = (
        f'<ChildrenList><Sound Name="Input" ID="{sound}" Type="SoundFX">'
        f"<PropertyList>{renders}</PropertyList>"
        f'<ReferenceList><Reference Name="Conversion"><ObjectRef Name="PCM" ID="{conv}" '
        f'WorkUnitID="{wus["Conversion Settings"]}" /></Reference><Reference Name="OutputBus">'
        f'<ObjectRef Name="Master Audio Bus" ID="{bus}" '
        f'WorkUnitID="{wus["Master-Mixer Hierarchy"]}" />'
        f'</Reference></ReferenceList><ChildrenList><AudioFileSource Name="Input" ID="{src}">'
        "<Language>SFX</Language><AudioFile>Input.wav</AudioFile></AudioFileSource></ChildrenList>"
        f"<EffectInfo>{fx}</EffectInfo></Sound></ChildrenList>"
    )
    inner["SoundBanks"] = (
        f'<ChildrenList><SoundBank Name="Render" ID="{bank}"><ObjectInclusionList>'
        f'<ObjectRef Name="Input" ID="{sound}" '
        f'WorkUnitID="{wus["Actor-Mixer Hierarchy"]}" Filter="7" '
        'Origin="Manual" /></ObjectInclusionList><ObjectExclusionList /><GameSyncExclusionList />'
        "</SoundBank></ChildrenList>"
    )
    for folder, kind in FOLDERS.items():
        (root / folder).mkdir()
        (root / folder / "Default Work Unit.wwu").write_text(
            _work_unit(kind, wus[folder], inner[folder]), encoding="utf-8"
        )
    folders = "".join(
        f'<PhysicalFolder Path="{f}"><WorkUnit Name="{f}" ID="{_gid()}" '
        'PersistMode="Standalone" /></PhysicalFolder>'
        for f in FOLDERS
    )
    curves = "".join(
        f'<ObsOccCurve CurveXType="{x}" CurveYType="{y}" />'
        for x in ("Obstruction", "Occlusion")
        for y in ("Volume", "LPF")
    )
    project = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        f'<WwiseDocument Type="Project" SchemaVersion="{SCHEMA}">'
        f'<ProjectInfo><Project Name="RockForgeRender" ID="{_gid()}"><PropertyList>'
        '<Property Name="DefaultLanguage" Type="int32" Value="12" />'
        '<Property Name="SoundBankPaths" Type="string"><ValueList><Value Platform="Windows">'
        "GeneratedSoundBanks\\Windows\\</Value></ValueList></Property>"
        '<Property Name="IsPlatformDisplayed" Type="bool"><ValueList><Value Platform="Windows">True'
        "</Value></ValueList></Property></PropertyList>"
        '<MiscSettings><MiscSettingEntry Name="Cache"><![CDATA[.cache]]></MiscSettingEntry>'
        '<MiscSettingEntry Name="Originals"><![CDATA[Originals]]></MiscSettingEntry></MiscSettings>'
        '<UsedLanguageList><Language VolumeOffset="0">English(US)</Language></UsedLanguageList>'
        f"<EnvironmentalSettings><ObsOccCurves><Comment></Comment>{curves}</ObsOccCurves>"
        "</EnvironmentalSettings><MotionDeviceList />"
        f"<PhysicalFolderList>{folders}</PhysicalFolderList>"
        "</Project></ProjectInfo></WwiseDocument>\n"
    )
    wproj = root / "RockForgeRender.wproj"
    wproj.write_text(project, encoding="utf-8")
    return wproj


def _kill_tree(proc: subprocess.Popen[bytes]) -> None:
    """``proc`` and whatever it started (a child left behind would keep its files)."""
    if sys.platform == "win32":
        with contextlib.suppress(OSError, subprocess.TimeoutExpired):
            subprocess.run(
                ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=15,
            )
    else:
        with contextlib.suppress(OSError):
            os.killpg(proc.pid, signal.SIGKILL)  # its own group: start_new_session
    with contextlib.suppress(OSError, subprocess.TimeoutExpired):
        proc.kill()
        proc.wait(10)


def _run_cli(root: Path, wproj: Path, audio_s: float = 0.0) -> str:
    """One WwiseCLI run; what it printed. A run takes about a second (1.1 s for 205 s
    of audio): one still going after CLI_TIMEOUT_S and a fifth of the audio is
    stuck, so it is stopped and tried once more. What it prints goes to a file:
    with a pipe, a child of it holding the pipe would keep us waiting for ever."""
    command = [str(root / CLI_RELATIVE), str(wproj), "-GenerateSoundBanks", "-Platform", "Windows"]
    limit = CLI_TIMEOUT_S + audio_s / 5
    said = ""
    for attempt in (1, 2):
        started = time.monotonic()
        with tempfile.TemporaryFile() as out:
            try:
                proc = subprocess.Popen(
                    command,
                    stdin=subprocess.DEVNULL,
                    stdout=out,
                    stderr=subprocess.STDOUT,
                    start_new_session=sys.platform != "win32",
                )
            except OSError as exc:
                raise WwiseRenderError(f"WwiseCLI did not run: {exc}") from exc
            try:
                proc.wait(limit)
                stuck = False
            except subprocess.TimeoutExpired:
                stuck = True
                _kill_tree(proc)
            out.seek(0)
            said = out.read().decode("utf-8", "replace")
        took = time.monotonic() - started
        if not stuck:
            log.info("WwiseCLI: %.1f s for %.0f s of audio", took, audio_s)
            return said
        log.warning(
            "WwiseCLI stuck: stopped after %.0f s (try %d of 2). It said: %s",
            took, attempt, said.strip()[-400:] or "nothing",
        )
    raise WwiseRenderError(
        f"WwiseCLI did not finish in {limit:.0f} s, twice. {said.strip()[-300:]}".strip()
    )


# ── audio in and out ────────────────────────────────────────────────────────────
# Samples travel as 32-bit float arrays (4 bytes each): a song of 3½ minutes is
# 10 million of them, and as Python floats (and one argument each to
# ``struct.pack``) that ran a PC out of memory.
Samples = Sequence[float]


def samples_array(values: Samples) -> array.array[float]:
    """``values`` as a float32 array (itself when it already is one)."""
    if isinstance(values, array.array) and values.typecode == "f":
        return values
    return array.array("f", values)


_NUMPY: Any = False  # False: not tried yet; None: not installed


def _numpy() -> Any:
    """numpy when it is installed (the frozen app leaves it out), else None: the
    sample loops below run in C with it, and in plain Python without."""
    global _NUMPY
    if _NUMPY is False:
        try:
            import numpy

            _NUMPY = numpy
        except ImportError:
            _NUMPY = None
    return _NUMPY


def _view(np: Any, a: Samples) -> Any:
    """``a`` as a numpy array without copying when it is a float32 array (the
    values are read as the Python floats they are: float32 widens exactly)."""
    if isinstance(a, array.array) and a.typecode == "f" and sys.byteorder == "little":
        return np.frombuffer(a, dtype=np.float32)
    return np.asarray(a, dtype=np.float64)


def _from_np(np: Any, a: Any) -> array.array[float]:
    """A numpy float array as a float32 ``array.array``."""
    out = array.array("f")
    out.frombytes(np.ascontiguousarray(a, dtype="<f4").tobytes())
    if sys.byteorder == "big":
        out.byteswap()
    return out


def peak(samples: Samples) -> float:
    """The largest absolute value (0 for none)."""
    if not len(samples):
        return 0.0
    np = _numpy()
    if np is not None:
        a = _view(np, samples)
        return float(max(a.max(), -a.min()))
    return float(max(max(samples), -min(samples)))


def scale(samples: Samples, k: float) -> array.array[float]:
    """Every sample times ``k`` (computed as doubles, kept as float32)."""
    np = _numpy()
    if np is not None:
        return _from_np(np, _view(np, samples).astype(np.float64) * k)
    return array.array("f", (v * k for v in samples))


_PCM_CHUNK = 1 << 16


def to_pcm16_bytes(samples: Samples, scale_: float = 1.0) -> bytes:
    """Little-endian 16-bit PCM of ``samples`` times ``scale_`` * 32767, rounded
    (halves to even) and held within ±32767."""
    k = scale_ * 32767
    np = _numpy()
    if np is not None:
        a = _view(np, samples).astype(np.float64) * k
        np.rint(a, out=a)
        np.clip(a, -32767, 32767, out=a)
        return bytes(a.astype("<i2").tobytes())
    out = array.array("h")
    for start in range(0, len(samples), _PCM_CHUNK):
        ints = list(map(round, [v * k for v in samples[start : start + _PCM_CHUNK]]))
        if ints and (max(ints) > 32767 or min(ints) < -32767):
            ints = [max(-32767, min(32767, i)) for i in ints]
        out.extend(ints)
    return little_endian_bytes(out)


def pcm16_to_float(body: bytes, channels: int = 1, channel: int = 0) -> array.array[float]:
    """One channel (the first) of little-endian 16-bit PCM of ``channels``
    interleaved channels, as floats in [-1, 1)."""
    body = body[: len(body) // 2 * 2]
    np = _numpy()
    if np is not None:
        ints = np.frombuffer(body, dtype="<i2")[channel::channels]
        return _from_np(np, ints.astype(np.float32) / np.float32(32768))
    ints = array.array("h")
    ints.frombytes(body)
    if sys.byteorder == "big":
        ints.byteswap()
    return array.array("f", map((1 / 32768).__mul__, ints[channel::channels]))


def little_endian_bytes(a: array.array[int] | array.array[float]) -> bytes:
    if sys.byteorder == "big":
        a = array.array(a.typecode, a)
        a.byteswap()
    return a.tobytes()


def interleave_pcm16(left: bytes, right: bytes) -> bytes:
    """Two little-endian 16-bit PCM byte strings of one length as one stereo
    (L, R, L, R, ...) byte string."""
    if len(left) != len(right):
        raise ValueError("the two channels differ in length")
    np = _numpy()
    if np is not None:
        pair = np.empty((len(left) // 2, 2), dtype="<i2")
        pair[:, 0] = np.frombuffer(left, dtype="<i2")
        pair[:, 1] = np.frombuffer(right, dtype="<i2")
        return bytes(pair.tobytes())
    a, b = array.array("h"), array.array("h")
    a.frombytes(left)
    b.frombytes(right)
    out = array.array("h", bytes(len(left) * 2))
    out[0::2] = a
    out[1::2] = b
    return out.tobytes() if sys.byteorder == "little" else little_endian_bytes(out)


def write_wav16(
    path: Path,
    samples: Samples,
    scale: float = 1.0,
    channels: int = 1,
    right: Samples | None = None,
) -> None:
    """A 16-bit WAV of ``samples`` times ``scale``: ``channels`` identical channels,
    or (``right`` given) ``samples`` as the left and ``right`` as the right."""
    pcm = to_pcm16_bytes(samples, scale)
    if right is not None:
        channels = 2
        pcm = interleave_pcm16(pcm, pcm if right is samples else to_pcm16_bytes(right, scale))
    elif channels == 2:
        pcm = interleave_pcm16(pcm, pcm)
    elif channels != 1:
        raise ValueError("a WAV of one or two channels")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        w.writeframes(pcm)


def _wem_pcm(data: bytes) -> tuple[int, bytes]:
    """(channel count, the 16-bit PCM body) of a PCM .wem."""
    if data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise WwiseRenderError("the converted media is not a PCM WAVE")
    pos, channels, bits, body = 12, 1, 16, b""
    while pos + 8 <= len(data):
        tag = data[pos : pos + 4]
        (size,) = struct.unpack_from("<I", data, pos + 4)
        if tag == b"fmt ":
            _fmt, channels, _rate, _bps, _align, bits = struct.unpack_from("<HHIIHH", data, pos + 8)
        elif tag == b"data":
            body = data[pos + 8 : pos + 8 + size]
        pos += 8 + size + (size & 1)
    if bits != 16 or not body:
        raise WwiseRenderError("the converted media is not 16-bit PCM")
    return channels, body


def read_pcm_wem(data: bytes) -> Sequence[float]:
    """The samples of a PCM .wem (a RIFF WAVE: 16-bit, mono taken from channel 1)."""
    channels, body = _wem_pcm(data)
    return pcm16_to_float(body, channels)


def read_pcm_wem_channels(data: bytes) -> list[Sequence[float]]:
    """Every channel of a PCM .wem, one array each (one for a mono media)."""
    channels, body = _wem_pcm(data)
    return [pcm16_to_float(body, channels, c) for c in range(channels)]


# ── rendering ───────────────────────────────────────────────────────────────────
def _gain_effect(root: Path, db: float) -> Effect:
    gain = load_plugins(root).get((GAIN_PLUGIN[1] << 16) | (GAIN_PLUGIN[0] << 4) | 3)
    if gain is None:
        raise WwiseRenderError("this Wwise has no Wwise Gain plug-in")
    return Effect(gain, {"FullBandGain": db})


Stereo = tuple[Samples, Samples]  # (left, right), of one length


def as_pair(samples: Samples | Stereo) -> Stereo:
    """``samples`` as (left, right): a pair as it is, one channel as both."""
    if (
        isinstance(samples, tuple)
        and len(samples) == 2
        and not isinstance(samples[0], int | float)
    ):
        return samples
    return samples, samples


def render_pass(
    root: Path,
    workdir: Path,
    effects: list[Effect],
    samples: Samples | Stereo,
    stereo: bool = False,
) -> Any:
    """``samples`` (values may pass ±1) through ``effects`` (at most
    EFFECTS_PER_PASS), as floats. The input goes in under full scale with a Gain
    giving the level back inside Wwise; the output is taken down by a Gain so it
    peaks under full scale, retried lower when it still clips.

    ``stereo``: ``samples`` is one channel (heard on both sides) or a (left,
    right) pair, and the answer a (left, right) pair: the effects after a cabinet
    (delays, reverbs, a chorus) make the width. One peak over both channels
    decides the input level and the output Gain, so both get the same."""
    left: Samples
    right: Samples | None
    if stereo:
        left, right = as_pair(samples)
    else:
        left, right = cast(Samples, samples), None
    peak_in = max(peak(left), peak(right) if right is not None and right is not left else 0.0)
    peak_in = peak_in or 1.0
    in_scale = min(1.0, 0.89 / peak_in)  # under full scale in the file
    back_db = -20 * math.log10(in_scale)
    down_db = 0.0
    for _attempt in range(4):
        chain = [_gain_effect(root, back_db), *effects, _gain_effect(root, -down_db)]
        wproj = write_project(workdir, chain)
        wav = workdir / "Originals" / "SFX" / "Input.wav"
        if right is None:
            write_wav16(wav, left, in_scale)
        elif right is left:
            write_wav16(wav, left, in_scale, channels=2)
        else:
            write_wav16(wav, left, in_scale, right=right)
        out = _run_cli(root, wproj, len(left) / SAMPLE_RATE)
        wems = sorted((workdir / ".cache" / "Windows" / "SFX").glob("Input_*.wem"))
        if not wems:
            raise WwiseRenderError(
                "Wwise rendered nothing: "
                + " ".join(line.strip() for line in out.splitlines() if "rror" in line)[-400:]
            )
        if right is None:
            got = read_pcm_wem(wems[0].read_bytes())
            if peak(got) < 0.99:
                gain = 10 ** (down_db / 20)
                return got if gain == 1.0 else scale(got, gain)
        else:
            both = read_pcm_wem_channels(wems[0].read_bytes())
            if len(both) < 2:  # a media that came back mono: heard on both sides
                both = [both[0], both[0]]
            if max(peak(both[0]), peak(both[1])) < 0.99:
                gain = 10 ** (down_db / 20)
                if gain == 1.0:
                    return both[0], both[1]
                return scale(both[0], gain), scale(both[1], gain)
        down_db += 18
    raise WwiseRenderError("the effects' output stayed past full scale")


def _block_levels(samples: Samples, block: int, rms: bool) -> list[float]:
    """The peak (or RMS) of each ``block`` samples (the last may be shorter)."""
    np = _numpy()
    if np is not None and len(samples):
        a = _view(np, samples)
        full = len(a) // block * block
        parts = []
        for seg in (a[:full].reshape(-1, block), a[full:].reshape(1, -1)):
            if seg.size == 0:
                continue
            if rms:
                seg = seg.astype(np.float64)
                parts.append(np.sqrt((seg * seg).sum(axis=1) / seg.shape[1]))
            else:
                parts.append(np.maximum(seg.max(axis=1), -seg.min(axis=1)).astype(np.float64))
        return [float(x) for x in np.concatenate(parts)]
    out = []
    for start in range(0, len(samples), block):
        seg = samples[start : start + block]
        if rms:
            out.append(math.sqrt(sum(v * v for v in seg) / len(seg)))
        else:
            out.append(max(max(seg), -min(seg)))
    return out


def meter_envelope(samples: Samples, meter: Meter, rate: int = SAMPLE_RATE) -> list[float]:
    """The level a Meter would measure, in dB, once per millisecond: the peak (or
    RMS) of each millisecond through a one-pole follower with the Meter's attack
    and release (time constants; 0 follows at once) and hold, held within its
    min and max."""
    block = max(1, rate // 1000)
    frames = rate / block
    up = math.exp(-1 / (meter.attack_s * frames)) if meter.attack_s > 0 else 0.0
    down = math.exp(-1 / (meter.release_s * frames)) if meter.release_s > 0 else 0.0
    hold_blocks = round(meter.hold_s * frames)
    held, level, out = 0, 0.0, []
    low, high = meter.min_db, max(meter.min_db, meter.max_db)
    for x in _block_levels(samples, block, meter.rms):
        if x >= level:  # a peak that holds (or tops) the level starts the hold again
            level = x + (level - x) * up
            held = hold_blocks
        elif held > 0:
            held -= 1
        else:
            level = x + (level - x) * down
        db = 20 * math.log10(level) + meter.offset_db if level > 1e-9 else -200.0
        out.append(min(high, max(low, db)))
    return out


def meter_levels(envelope: Sequence[float], meter: Meter) -> list[float]:
    """The METER_LEVELS values (dB) an effect is rendered at: evenly between the
    lowest and the highest level the envelope reaches. One value (the middle)
    when the level barely moves or nothing the Meter sets changes across it."""
    if not envelope:
        return [meter.min_db]
    low, high = min(envelope), max(envelope)
    mid = (low + high) / 2
    if high - low < METER_MIN_SPAN_DB:
        return [mid]
    levels = [low + (high - low) * k / (METER_LEVELS - 1) for k in range(METER_LEVELS)]
    for d in meter.drives:
        vals = [d.value(x) for x in levels]
        if max(vals) - min(vals) > 1e-6 * (1 + max(abs(v) for v in vals)):
            return levels
    return [mid]


def level_weights(envelope: Sequence[float], levels: Sequence[float]) -> list[array.array[float]]:
    """Per level, how much of its render each millisecond takes: the two levels
    either side of the envelope share it (triangular), so the weights of one
    millisecond add up to 1."""
    count = len(envelope)
    weights = [array.array("f", [0.0]) * count for _ in levels]
    if len(levels) == 1:
        weights[0] = array.array("f", [1.0]) * count
        return weights
    span = levels[-1] - levels[0]
    np = _numpy()
    if np is not None:
        top = len(levels) - 1.0
        t = np.clip((np.asarray(envelope, dtype=np.float64) - levels[0]) / span * top, 0.0, top)
        i = np.minimum(t.astype(np.int64), len(levels) - 2)
        frac = t - i
        for k in range(len(levels)):
            wk = np.where(i == k, 1.0 - frac, 0.0) + np.where(i + 1 == k, frac, 0.0)
            weights[k] = _from_np(np, wk)
        return weights
    for b, db in enumerate(envelope):
        t = min(len(levels) - 1.0, max(0.0, (db - levels[0]) / span * (len(levels) - 1)))
        i = min(int(t), len(levels) - 2)
        weights[i][b] = 1.0 - (t - i)
        weights[i + 1][b] = t - i
    return weights


def _mix(
    out: array.array[float] | None, got: Samples, weight: Sequence[float], block: int
) -> array.array[float]:
    """``out`` plus ``got`` times the weight of each block (the last block's
    weight carries on past the envelope's end)."""
    n = len(got)
    if out is None:
        out = array.array("f", [0.0]) * n
    elif len(out) < n:
        out.extend(array.array("f", [0.0]) * (n - len(out)))
    np = _numpy()
    if np is not None and len(weight) and sys.byteorder == "little":
        wts = np.asarray(weight, dtype=np.float64)
        dst = np.frombuffer(out, dtype=np.float32)
        src = _view(np, got)
        for s in range(0, n, 1 << 20):
            e = min(s + (1 << 20), n)
            per = wts[np.minimum(np.arange(s, e) // block, len(wts) - 1)]
            dst[s:e] = dst[s:e].astype(np.float64) + per * src[s:e].astype(np.float64)
        del dst
        return out
    for b, wt in enumerate(weight):
        a = b * block
        if a >= n:
            break
        if wt == 0.0:
            continue
        z = min(a + block, n) if b + 1 < len(weight) else n
        out[a:z] = array.array("f", [o + wt * x for o, x in zip(out[a:z], got[a:z], strict=True)])
    return out


def mono_sum(left: Samples, right: Samples) -> array.array[float]:
    """(left + right) / 2, as float32 (what a Meter hears of a stereo signal)."""
    n = len(left)
    np = _numpy()
    if np is not None:
        out = np.empty(n, dtype=np.float32)
        a, b = _view(np, left), _view(np, right)
        for s in range(0, n, 1 << 20):
            e = min(s + (1 << 20), n)
            out[s:e] = (a[s:e].astype(np.float64) + b[s:e].astype(np.float64)) * 0.5
        return _from_np(np, out)
    return array.array("f", ((x + y) * 0.5 for x, y in zip(left, right, strict=True)))


def _render_metered(
    root: Path,
    workdir: Path,
    effect: Effect,
    samples: Samples | Stereo,
    first_pass: int,
    on_pass: Callable[[], None] | None,
    stereo: bool = False,
) -> Any:
    """One effect driven by a Meter: its own passes, one per level, mixed (in
    stereo: the Meter hears the sum of both channels, every level is rendered in
    stereo and both channels are mixed with the same weights)."""
    meter = effect.meter
    assert meter is not None
    pair = as_pair(samples) if stereo else None
    mono = cast(Samples, samples)
    if pair is None:
        envelope = meter_envelope(mono, meter)
    elif pair[1] is pair[0]:
        envelope = meter_envelope(pair[0], meter)
    else:
        envelope = meter_envelope(mono_sum(*pair), meter)
    levels = meter_levels(envelope, meter)
    weights = level_weights(envelope, levels)
    props = {p.name: p for p in effect.plugin.props}
    out: array.array[float] | None = None
    out_r: array.array[float] | None = None
    block = max(1, SAMPLE_RATE // 1000)
    for k, level in enumerate(levels):
        if any(weights[k]):
            values = dict(effect.values)
            for d in meter.drives:
                if d.prop in props:
                    values[d.prop] = coerce_value(props[d.prop], d.value(level))
            todo = workdir / f"pass{first_pass + k}"
            if pair is None:
                got = render_pass(root, todo, [Effect(effect.plugin, values)], mono)
                out = _mix(out, got, weights[k], block)
            else:
                got = render_pass(root, todo, [Effect(effect.plugin, values)], pair, True)
                out = _mix(out, got[0], weights[k], block)
                out_r = _mix(out_r, got[1], weights[k], block)
            del got
        if on_pass:
            on_pass()
    for _ in range(METER_LEVELS - len(levels)):
        if on_pass:
            on_pass()
    if pair is None:
        return out if out is not None else array.array("f", samples_array(mono))
    if out is None or out_r is None:
        return (
            array.array("f", samples_array(pair[0])),
            array.array("f", samples_array(pair[1])),
        )
    return out, out_r


def _runs(effects: Sequence[Effect]) -> list[list[Effect]]:
    """The effects as render_chain takes them: each one driven by a Meter alone,
    the others in runs of the same kind, in order."""
    runs: list[list[Effect]] = []
    for e in effects:
        if e.meter is not None or not runs or runs[-1][0].meter is not None:
            runs.append([e])
        else:
            runs[-1].append(e)
    return runs


def passes_for(effects: Sequence[Effect]) -> int:
    """How many Wwise runs ``render_chain`` makes for these effects: a Meter's
    effect METER_LEVELS, the others EFFECTS_PER_PASS to a run."""
    return sum(
        METER_LEVELS if run[0].meter is not None else -(-len(run) // EFFECTS_PER_PASS)
        for run in _runs(effects)
    )


def render_chain(
    root: Path,
    workdir: Path,
    effects: list[Effect],
    samples: Samples | Stereo,
    on_pass: Callable[[], None] | None = None,
    stereo: bool = False,
) -> Any:
    """``samples`` through every effect in order, EFFECTS_PER_PASS at a time (an
    effect driven by a Meter alone, rendered at METER_LEVELS levels and mixed by
    the level); ``on_pass`` is called after each run (to report progress).
    ``stereo``: ``samples`` is one channel or a (left, right) pair and every pass
    takes and gives a pair; the answer is a (left, right) pair."""
    number = 0
    cur: Any = as_pair(samples) if stereo else samples
    for run in _runs(effects):
        if run[0].meter is not None:
            cur = _render_metered(root, workdir, run[0], cur, number, on_pass, stereo)
            number += METER_LEVELS
            continue
        for start in range(0, len(run), EFFECTS_PER_PASS):
            args = (root, workdir / f"pass{number}", run[start : start + EFFECTS_PER_PASS], cur)
            cur = render_pass(*args, stereo=True) if stereo else render_pass(*args)
            number += 1
            if on_pass:
                on_pass()
    return cur


# ── learning Audiokinetic's own plug-ins' layouts ───────────────────────────────
def _bank_fx_blobs(bank: bytes) -> list[tuple[int, bytes]]:
    """(plugin id, parameter block) of every FX object a bank Wwise 2013 wrote holds
    (type 18 shared, 19 an effect placed on an object)."""
    out = []
    pos = 0
    while pos + 8 <= len(bank):
        tag = bank[pos : pos + 4]
        (size,) = struct.unpack_from("<I", bank, pos + 4)
        body = bank[pos + 8 : pos + 8 + size]
        if tag == b"HIRC" and len(body) >= 4:
            (count,) = struct.unpack_from("<I", body, 0)
            p = 4
            for _ in range(count):
                kind = body[p]
                (osize,) = struct.unpack_from("<I", body, p + 1)
                obj = body[p + 5 : p + 5 + osize]
                p += 5 + osize
                if kind in (18, 19) and len(obj) >= 12:
                    _oid, plug, psize = struct.unpack_from("<III", obj, 0)
                    out.append((plug, obj[12 : 12 + psize]))
        pos += 8 + size
    return out


def learn_layout(root: Path, workdir: Path, plugin: Plugin) -> list[tuple[str, int]] | None:
    """Where Wwise writes each property of one of Audiokinetic's plug-ins: two
    banks with every property at a distinct value, read back (``solve_layout``)."""
    probes = []
    for salt in (0, 3):
        values = [sentinel(p, i, len(plugin.props), salt) for i, p in enumerate(plugin.props)]
        wproj = write_project(
            workdir,
            [Effect(plugin, {p.name: v for p, v in zip(plugin.props, values, strict=True)})],
            render=False,
        )
        (workdir / "Originals" / "SFX" / "Input.wav").write_bytes(_silence_wav())
        _run_cli(root, wproj)
        bank_file = workdir / "GeneratedSoundBanks" / "Windows" / "Render.bnk"
        if not bank_file.is_file():
            return None
        blobs = [b for plug, b in _bank_fx_blobs(bank_file.read_bytes()) if plug == plugin.game_id]
        if len(blobs) != 1:
            return None
        probes.append((values, blobs[0]))
    return solve_layout(plugin, probes)


def _silence_wav() -> bytes:
    import io

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        w.writeframes(b"\x00\x00" * 4800)
    return buf.getvalue()


class Layouts:
    """Each plug-in's layout, kept in ``cache`` per Wwise installation: learned from
    Wwise for Audiokinetic's (company 0), the description's order for the others."""

    def __init__(self, root: Path, cache: Path):
        self.root, self.cache = root, cache
        stamp = hashlib.sha1(str(root).encode()).hexdigest()[:12]
        self._file = cache / f"layouts-{stamp}.json"
        try:
            self._known: dict[str, Any] = json.loads(self._file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self._known = {}

    def get(self, plugin: Plugin) -> list[tuple[str, int]] | None:
        if plugin.company != 0:
            return xml_order_layout(plugin)
        key = str(plugin.game_id)
        if key not in self._known:
            learned = learn_layout(self.root, self.cache / "learn", plugin)
            self._known[key] = [[n, o] for n, o in learned] if learned else None
            try:
                self.cache.mkdir(parents=True, exist_ok=True)
                self._file.write_text(json.dumps(self._known), encoding="utf-8")
            except OSError:
                log.info("could not keep the Wwise plug-in layouts in %s", self.cache)
        found = self._known[key]
        return [(n, int(o)) for n, o in found] if found else None

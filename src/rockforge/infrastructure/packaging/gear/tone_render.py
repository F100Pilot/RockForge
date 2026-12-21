"""A tone played through the game's own effects, as the PC game chains them.

For each piece of the tone (pre pedals, amp, post pedals, then the cabinet, then
the racks) the gear's manifest and bank are read from the player's
``gears.psarc``: the effects in the manifest's order (the Windows ones — iZotope
Trash and McDSP FutzBox included, not their macOS stand-ins), each effect's
values from its bank block (``wwise2013.decode`` with the plug-in's layout), and
every knob of the tone applied along the game's own curve to the property its
engine id names. The effects are rendered by the player's Wwise 2013
(``wwise2013.render_chain``); the cabinet is a convolution with the game's
impulse response for that cabinet and microphone (ffmpeg's ``afir``, at unit
energy times the microphone's level, as the preview plays it).

A wah that moves with the picking (the game's Wwise Meter measures the level and
an RTPC of the effect after it reads it, see ``wwise2013``) is rendered with the
game's own wah at several levels and mixed by the level of the notes
(``wwise2013.render_chain``). The Matrix Reverb's block grows with its number of
delays (45 and 61 bytes, 4 and 8) and is read by ``wwise2013.counted_layout``.

Left out, and said in the answer: a Meter whose game parameter no effect reads, and
any effect whose layout is not known.

The notes go in at ``GUITAR_LEVEL_DB`` under the preview's own level, as the
preview's chain does: how hot a guitar through the game's cable is, is not known
here, and it decides how hard every amp is driven.
"""

from __future__ import annotations

import array
import functools
import io
import json
import logging
import math
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import wave
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

from rockforge.infrastructure.packaging.gear import gear_banks as gb
from rockforge.infrastructure.packaging.gear import wwise2013 as w

log = logging.getLogger(__name__)

GUITAR_LEVEL_DB = -12.0
METER = 0x00810003
CONVOLUTION = gb.CONVOLUTION
FFMPEG_TIMEOUT_S = 120


@dataclass
class Chain:
    """What a tone renders as: the effects before the cabinet, the cabinet, the
    effects after it, and what was left out (with why)."""

    before: list[w.Effect] = field(default_factory=list)
    cabinet: str | None = None
    after: list[w.Effect] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)


# ── the game's gear, from gears.psarc ───────────────────────────────────────────
@functools.lru_cache(maxsize=2)
def _manifests(psarc: Path, stamp: tuple[int, int]) -> dict[str, dict[str, Any]]:
    from rockforge.infrastructure.packaging.psarc.container import read_entries

    out = {}
    raw = read_entries(psarc, lambda n: n.startswith("manifests/gears/") and n.endswith(".json"))
    for blob in raw.values():
        try:
            attrs = gb._attributes(blob)
        except (ValueError, KeyError, StopIteration, TypeError):
            continue
        if attrs.get("Key"):
            out[str(attrs["Key"])] = attrs
    return out


def _bank(psarc: Path, name: str) -> bytes | None:
    from rockforge.infrastructure.packaging.psarc.container import read_entries

    wanted = "audio/windows/" + name.lower()
    found = read_entries(psarc, lambda n: n.lower() == wanted)
    return next(iter(found.values()), None)


# the curve readers live in wwise2013 (a Meter's effect is rendered there)
eval_curve = w.eval_curve
curve_value = w.curve_value


def _knob_value(knobs: dict[str, Any], manifest: dict[str, Any], rtpc: str) -> float | None:
    if rtpc in knobs:
        try:
            return float(knobs[rtpc])
        except (TypeError, ValueError):
            pass
    for k in manifest.get("Knobs") or []:
        if isinstance(k, dict) and k.get("RTPC") == rtpc and k.get("DefaultValue") is not None:
            return float(k["DefaultValue"])
    return None


def gear_effects(
    manifest: dict[str, Any],
    bank: bytes,
    knobs: dict[str, Any],
    plugins: dict[int, w.Plugin],
    layouts: w.Layouts,
) -> tuple[list[w.Effect], list[str]]:
    """One gear's effects as the PC game plays them, with ``knobs`` applied; and
    what was left out."""
    objects = {o["id"]: o for o in gb.fx_objects(bank)}
    rtpcs = {
        gb.fnv1(k["RTPC"]): k["RTPC"]
        for k in manifest.get("Knobs") or []
        if isinstance(k, dict) and k.get("RTPC") and k.get("Name")
    }
    meters = _meters(manifest, objects, rtpcs, knobs)
    effects: list[w.Effect] = []
    skipped: list[str] = []
    key = manifest.get("Key", "?")
    used: set[int] = set()  # the Meters (by the parameter they write) an effect reads
    meter_at: dict[int, int] = {}  # where in `effects` each Meter sits
    for e in manifest.get("Effects") or []:
        obj = objects.get(gb.fnv1(e.get("Name", "")))
        if obj is None:
            skipped.append(f"{key}: {e.get('Name')} (not in its bank)")
            continue
        if obj["plugin"] in (METER, CONVOLUTION):
            if obj["plugin"] == METER:
                known = [r for r, (name, _) in meters.items() if name == e.get("Name")]
                for rtpc in known:
                    meter_at[rtpc] = len(effects)
                if not known:  # a block this reader cannot take, or no parameter written
                    skipped.append(f"{key}: Wwise Meter (moves a wah while the game runs)")
            continue
        plugin = plugins.get(obj["plugin"])
        layout = layouts.get(plugin) if plugin else None
        if plugin is not None and (layout is None or len(obj["blob"]) != w.blob_size(plugin)):
            layout = w.counted_layout(plugin, obj["blob"])
        if plugin is None or layout is None:
            name = plugin.name if plugin else f"0x{obj['plugin']:08x}"
            skipped.append(f"{key}: {name} (its values cannot be read)")
            continue
        values = w.decode(plugin, obj["blob"], layout)
        by_id = plugin.by_engine_id()
        driven: dict[int, list[w.MeterDrive]] = {}
        for r in obj["rtpcs"]:
            prop = by_id.get(r["param"])
            if r["rtpc"] in meters and prop is not None:
                points = tuple((float(a), float(b), int(c)) for a, b, c in r["points"])
                driven.setdefault(r["rtpc"], []).append(
                    w.MeterDrive(prop.name, int(r["scaling"]), points)
                )
                continue
            knob = rtpcs.get(r["rtpc"])
            if knob is None or prop is None:
                continue
            x = _knob_value(knobs, manifest, knob)
            if x is None:
                continue
            values[prop.name] = w.coerce_value(
                prop, curve_value(r["scaling"], eval_curve(r["points"], x))
            )
        by_name = {p.name: p for p in plugin.props}
        for rtpc in driven:
            low, high = meters[rtpc][1].min_db, meters[rtpc][1].max_db
            for d in driven[rtpc]:  # until it is rendered level by level: the middle one
                values[d.prop] = w.coerce_value(by_name[d.prop], d.value((low + high) / 2))
            driven[rtpc] = _moving_drives(driven[rtpc], values, meters[rtpc][1])
        meter = _effect_meter(key, meters, driven, meter_at, effects, skipped)
        used.update(driven)
        effects.append(w.Effect(plugin, values, meter))
    reads = {r["rtpc"] for o in objects.values() for r in o["rtpcs"]}
    for rtpc in meters:
        if rtpc not in used and not (rtpc in reads and _read_by_a_skipped(skipped, key)):
            skipped.append(f"{key}: Wwise Meter (moves a wah while the game runs)")
    return effects, skipped


def _read_by_a_skipped(skipped: list[str], key: str) -> bool:
    """Whether an effect of this gear was left out (a Meter's target may be it)."""
    return any(s.startswith(f"{key}: ") and "Meter" not in s for s in skipped)


# a Meter's own RTPCs (a wah's Speed knob): the property each engine id is
_METER_PROPS = {0: "attack_s", 1: "release_s", 4: "min_db", 5: "max_db", 6: "hold_s"}


def _meters(
    manifest: dict[str, Any],
    objects: dict[int, dict[str, Any]],
    rtpcs: dict[int, str],
    knobs: dict[str, Any],
) -> dict[int, tuple[str, w.Meter]]:
    """The gear's Wwise Meters by the game parameter each writes, in the
    manifest's order: (the Effect's name, the Meter with its knobs applied but
    not yet what it sets: ``_effect_meter`` adds that)."""
    out: dict[int, tuple[str, w.Meter]] = {}
    for e in manifest.get("Effects") or []:
        obj = objects.get(gb.fnv1(e.get("Name", "")))
        if obj is None or obj["plugin"] != METER:
            continue
        p = gb.decode_params(METER, obj["blob"])
        if p is None or not p["output_rtpc"]:
            continue
        f = {
            "attack_s": float(p["attack"]),
            "release_s": float(p["release"]),
            "min_db": float(p["min_db"]),
            "max_db": float(p["max_db"]),
            "hold_s": float(p["hold"]),
        }
        for r in obj["rtpcs"]:
            field_name = _METER_PROPS.get(r["param"])
            knob = rtpcs.get(r["rtpc"])
            x = _knob_value(knobs, manifest, knob) if knob else None
            if field_name and x is not None:
                v = curve_value(r["scaling"], eval_curve(r["points"], x))
                f[field_name] = max(0.0, v) if field_name.endswith("_s") else v
        meter = w.Meter(
            f["attack_s"], f["release_s"], f["min_db"], f["max_db"], f["hold_s"],
            _rms_mode(obj["blob"]),
        )
        out[int(p["output_rtpc"])] = (str(e.get("Name")), meter)
    return out


def _rms_mode(blob: bytes) -> bool:
    """The Meter block's mode byte (after its five floats): 0 peak, 1 RMS."""
    return len(blob) > 20 and blob[20] == 1


_BAND_ENABLE = re.compile(r"^((?:Pre|Post)EQBand\d)(?!Enable)")


def _moving_drives(
    drives: list[w.MeterDrive], values: dict[str, Any], meter: w.Meter
) -> list[w.MeterDrive]:
    """What the Meter sets that is heard: not a property of an EQ band the gear
    has switched off (a wah's Auto knob turns its auto band off), and not an
    output level that moves under 3 dB (then the render is once, not at every
    level)."""
    kept = []
    for d in drives:
        band = _BAND_ENABLE.match(d.prop)
        if band and values.get(band.group(1) + "Enable") is False:
            continue
        if d.prop == "OutputLevel":
            lo, hi = d.value(meter.min_db), d.value(meter.max_db)
            if abs(hi - lo) < 3.0:
                continue
        kept.append(d)
    return kept


def _effect_meter(
    key: str,
    meters: dict[int, tuple[str, w.Meter]],
    driven: dict[int, list[w.MeterDrive]],
    meter_at: dict[int, int],
    before: list[w.Effect],
    skipped: list[str],
) -> w.Meter | None:
    """The one Meter an effect follows, with every property it sets and the gain
    of the EQs between it and the effect. An effect read by two Meters
    (Bass_Pedal_MBComp) follows the first; the other's properties join it when it
    measures the same way, else are left out."""
    live = [r for r in meters if driven.get(r)]
    if not live:
        return None
    base = meters[live[0]][1]
    drives = list(driven[live[0]])
    for rtpc in live[1:]:
        other = meters[rtpc][1]
        if replace(other, drives=()) == replace(base, drives=()):
            drives.extend(driven[rtpc])
        else:
            skipped.append(f"{key}: a second Wwise Meter measuring otherwise (left out)")
    between = before[meter_at.get(live[0], len(before)) :]
    gain = sum(
        float(e.values.get("OutputLevel", 0.0))
        for e in between
        if e.plugin.name == "Wwise Parametric EQ"
    )
    return replace(base, drives=tuple(drives), offset_db=-gain)


def tone_chain(tone: dict[str, Any], game_folder: Path, root: Path, cache: Path) -> Chain:
    """The tone's chain from the player's game."""
    psarc = game_folder / "gears.psarc"
    stat = psarc.stat()
    manifests = _manifests(psarc, (stat.st_size, int(stat.st_mtime)))
    plugins = w.load_plugins(root)
    layouts = w.Layouts(root, cache)
    chain = Chain()

    def add(slot: list[w.Effect], gear: dict[str, Any] | None) -> None:
        if not gear or not gear.get("key"):
            return
        manifest = manifests.get(str(gear["key"]))
        bank = _bank(psarc, str(manifest.get("SoundBank", ""))) if manifest else None
        if manifest is None or bank is None:
            chain.skipped.append(f"{gear['key']}: not in the game")
            return
        effects, skipped = gear_effects(manifest, bank, gear.get("knobs") or {}, plugins, layouts)
        slot.extend(effects)
        chain.skipped.extend(skipped)

    for g in tone.get("pre") or []:
        add(chain.before, g)
    add(chain.before, tone.get("amp"))
    for g in tone.get("post") or []:
        add(chain.before, g)
    cab = tone.get("cabinet") or {}
    chain.cabinet = str(cab["key"]) if cab.get("key") else None
    for g in tone.get("racks") or []:
        add(chain.after, g)
    return chain


# ── float WAV, which Python's wave module does not write ────────────────────────
def _interleave_f32(left: w.Samples, right: w.Samples) -> bytes:
    """Two channels of 32-bit floats as one little-endian (L, R, L, R, ...) byte string."""
    if len(left) != len(right):
        raise ValueError("the two channels differ in length")
    np = w._numpy()
    if np is not None:
        pair = np.empty((len(left), 2), dtype="<f4")
        pair[:, 0] = w._view(np, left)
        pair[:, 1] = w._view(np, right)
        return bytes(pair.tobytes())
    out = array.array("f", bytes(len(left) * 8))
    out[0::2] = w.samples_array(left)
    out[1::2] = w.samples_array(right)
    return w.little_endian_bytes(out)


def write_f32(
    path: Path,
    samples: w.Samples,
    rate: int = w.SAMPLE_RATE,
    right: w.Samples | None = None,
) -> None:
    """A 32-bit float WAV: ``samples`` as its one channel, or (``right`` given) as
    the left of a stereo one; the header says which."""
    if right is None:
        data = w.little_endian_bytes(w.samples_array(samples))
        n = 1
    else:
        data = _interleave_f32(samples, right)
        n = 2
    head = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + len(data),
        b"WAVE",
        b"fmt ",
        16,
        3,
        n,
        rate,
        rate * 4 * n,
        4 * n,
        32,
        b"data",
        len(data),
    )
    with path.open("wb") as f:
        f.write(head)
        f.write(data)


def read_f32(data: bytes, channel: int = 0) -> Sequence[float]:
    """One channel (the first) of a WAV, 32-bit float or 16-bit."""
    pos, fmt, channels, bits, body = 12, 1, 1, 16, b""
    while pos + 8 <= len(data):
        tag = data[pos : pos + 4]
        (size,) = struct.unpack_from("<I", data, pos + 4)
        if tag == b"fmt ":
            fmt, channels, _r, _b, _a, bits = struct.unpack_from("<HHIIHH", data, pos + 8)
        elif tag == b"data":
            body = data[pos + 8 : pos + 8 + size]
        pos += 8 + size + (size & 1)
    if fmt == 3 and bits == 32:
        vals = array.array("f")
        vals.frombytes(body[: len(body) // 4 * 4])
        if sys.byteorder == "big":
            vals.byteswap()
        return vals[channel::channels]
    if bits == 16:
        return w.pcm16_to_float(body, channels, channel)
    raise w.WwiseRenderError("a WAV this reader does not know")


def read_wav16(data: bytes) -> Sequence[float]:
    with wave.open(io.BytesIO(data)) as f:
        frames = f.readframes(f.getnframes())
        ch = f.getnchannels()
    return w.pcm16_to_float(frames, ch)


def convolve_cabinet(
    samples: w.Samples, ir: w.Samples, level_db: float, workdir: Path
) -> Sequence[float]:
    """``samples`` through the cabinet's impulse response (unit energy times the
    microphone's level), by ffmpeg."""
    energy = sum(v * v for v in ir)
    scale = (
        (10 ** (max(-12.0, min(12.0, level_db)) / 20)) / math.sqrt(energy) if energy > 0 else 1.0
    )
    workdir.mkdir(parents=True, exist_ok=True)
    src, irf, out = workdir / "in.wav", workdir / "ir.wav", workdir / "out.wav"
    write_f32(src, samples)
    write_f32(irf, w.scale(ir, scale))
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise w.WwiseRenderError("ffmpeg is not installed")
    proc = subprocess.run(
        [
            ffmpeg,
            "-v",
            "error",
            "-y",
            "-i",
            str(src),
            "-i",
            str(irf),
            "-filter_complex",
            "[0:a][1:a]afir=irnorm=-1:irgain=1",
            "-c:a",
            "pcm_f32le",
            str(out),
        ],
        capture_output=True,
        text=True,
        stdin=subprocess.DEVNULL,
        timeout=FFMPEG_TIMEOUT_S,
    )
    if proc.returncode != 0 or not out.is_file():
        raise w.WwiseRenderError("ffmpeg's convolution failed: " + (proc.stderr or "")[-300:])
    return read_f32(out.read_bytes())


# Renders may run side by side, each in its own work folder; what they share is
# ``cache``, where a plug-in's layout is learned (a Wwise run in one folder).
_CHAIN_LOCK = threading.Lock()


def render_tone(
    tone: dict[str, Any],
    dry: w.Samples,
    game_folder: Path,
    root: Path,
    cache: Path,
    cabinet_ir: Any = None,
    progress: Callable[[int, int], None] | None = None,
) -> tuple[Sequence[float], list[str]]:
    """``render_tone_channels``' first channel (the mono render)."""
    channels, skipped = render_tone_channels(
        tone, dry, game_folder, root, cache, cabinet_ir, progress
    )
    return channels[0], skipped


def render_tone_channels(
    tone: dict[str, Any],
    dry: w.Samples,
    game_folder: Path,
    root: Path,
    cache: Path,
    cabinet_ir: Any = None,
    progress: Callable[[int, int], None] | None = None,
    stereo: bool = False,
) -> tuple[list[w.Samples], list[str]]:
    """``dry`` (the preview's notes, at its own level) through the tone as the
    game plays it, as a list of channels. ``cabinet_ir(key)`` → (ir samples,
    level dB) or None. ``progress(done, total)`` is called as each step ends: a
    Wwise run (two effects) or the cabinet.

    The effects before the cabinet and the cabinet are mono. ``stereo``: the
    effects after it (delay, reverb, chamber, chorus: the width the game has) run
    in stereo, so two channels come back; with none after it, one."""
    with _CHAIN_LOCK:
        chain = tone_chain(tone, game_folder, root, cache)
    total = w.passes_for(chain.before) + w.passes_for(chain.after) + (1 if chain.cabinet else 0)
    done = 0

    def step() -> None:
        nonlocal done
        done += 1
        if progress:
            progress(done, total)

    if progress:
        progress(0, total)
    trim = 10 ** (GUITAR_LEVEL_DB / 20)
    samples: Sequence[float] = w.scale(dry, trim)
    with tempfile.TemporaryDirectory(prefix="rf-render-") as tmp:
        work = Path(tmp)
        if chain.before:
            samples = w.render_chain(root, work / "before", chain.before, samples, step)
        if chain.cabinet and cabinet_ir is not None:
            found = cabinet_ir(chain.cabinet)
            if found is not None:
                samples = convolve_cabinet(samples, found[0], found[1], work / "cab")
            else:
                chain.skipped.append(f"{chain.cabinet}: no impulse response in the game")
            step()
        if chain.after and stereo:
            pair = w.render_chain(root, work / "after", chain.after, samples, step, stereo=True)
            return [pair[0], pair[1]], chain.skipped
        if chain.after:
            samples = w.render_chain(root, work / "after", chain.after, samples, step)
    return [samples], chain.skipped


def tone_key(tone: dict[str, Any], phrase: str, stereo: bool = False) -> str:
    """What a render is kept under: the tone's gear and knobs, and which phrase
    played it (the notes themselves differ a little every time: the pluck is
    noise); a stereo render has its own."""
    import hashlib

    gear = {k: tone.get(k) for k in ("amp", "cabinet", "pre", "post", "racks")}
    h = hashlib.sha1(json.dumps(gear, sort_keys=True).encode())
    h.update(phrase.encode())
    h.update(b"v2")
    if stereo:
        h.update(b"stereo")
    return h.hexdigest()

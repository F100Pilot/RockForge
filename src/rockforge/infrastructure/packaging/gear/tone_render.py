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

Left out, and said in the answer: the Wwise Meter (it measures the level to move
a wah's filter while the game runs; a render has no game running, so a wah
stays where its knobs put it) and any effect whose layout is not known (the
Matrix Reverb, whose block grows with its number of delays).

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
import shutil
import struct
import subprocess
import sys
import tempfile
import wave
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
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
    effects, skipped = [], []
    key = manifest.get("Key", "?")
    for e in manifest.get("Effects") or []:
        obj = objects.get(gb.fnv1(e.get("Name", "")))
        if obj is None:
            skipped.append(f"{key}: {e.get('Name')} (not in its bank)")
            continue
        if obj["plugin"] in (METER, CONVOLUTION):
            if obj["plugin"] == METER:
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
        for r in obj["rtpcs"]:
            knob = rtpcs.get(r["rtpc"])
            prop = by_id.get(r["param"])
            if knob is None or prop is None:
                continue
            x = _knob_value(knobs, manifest, knob)
            if x is None:
                continue
            v = curve_value(r["scaling"], eval_curve(r["points"], x))
            values[prop.name] = (
                (v >= 0.5) if prop.type == "bool" else (round(v) if prop.type != "Real32" else v)
            )
        effects.append(w.Effect(plugin, values))
    return effects, skipped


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
def write_f32(path: Path, samples: w.Samples, rate: int = w.SAMPLE_RATE) -> None:
    arr = w.samples_array(samples)
    data = w.little_endian_bytes(arr)
    head = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + len(data),
        b"WAVE",
        b"fmt ",
        16,
        3,
        1,
        rate,
        rate * 4,
        4,
        32,
        b"data",
        len(data),
    )
    with path.open("wb") as f:
        f.write(head)
        f.write(data)


def read_f32(data: bytes) -> Sequence[float]:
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
        return vals[::channels]
    if bits == 16:
        ints = array.array("h")
        ints.frombytes(body[: len(body) // 2 * 2])
        if sys.byteorder == "big":
            ints.byteswap()
        return array.array("f", (v / 32768 for v in ints[::channels]))
    raise w.WwiseRenderError("a WAV this reader does not know")


def read_wav16(data: bytes) -> Sequence[float]:
    with wave.open(io.BytesIO(data)) as f:
        frames = f.readframes(f.getnframes())
        ch = f.getnchannels()
    ints = array.array("h")
    ints.frombytes(frames[: len(frames) // 2 * 2])
    if sys.byteorder == "big":
        ints.byteswap()
    return array.array("f", (v / 32768 for v in ints[::ch]))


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
    write_f32(irf, [v * scale for v in ir])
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


def render_tone(
    tone: dict[str, Any],
    dry: w.Samples,
    game_folder: Path,
    root: Path,
    cache: Path,
    cabinet_ir: Any = None,
    progress: Callable[[int, int], None] | None = None,
) -> tuple[Sequence[float], list[str]]:
    """``dry`` (the preview's notes, at its own level) through the tone as the
    game plays it. ``cabinet_ir(key)`` → (ir samples, level dB) or None.
    ``progress(done, total)`` is called as each step ends: a Wwise run (two
    effects) or the cabinet."""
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
    samples: Sequence[float] = array.array("f", (v * trim for v in dry))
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
        if chain.after:
            samples = w.render_chain(root, work / "after", chain.after, samples, step)
    return samples, chain.skipped


def tone_key(tone: dict[str, Any], phrase: str) -> str:
    """What a render is kept under: the tone's gear and knobs, and which phrase
    played it (the notes themselves differ a little every time: the pluck is
    noise)."""
    import hashlib

    gear = {k: tone.get(k) for k in ("amp", "cabinet", "pre", "post", "racks")}
    h = hashlib.sha1(json.dumps(gear, sort_keys=True).encode())
    h.update(phrase.encode())
    h.update(b"v1")
    return h.hexdigest()

"""How each piece of gear shapes the sound, read from the player's own game.

Rocksmith 2014 keeps, for every amp, pedal and rack, a gear manifest (its knobs
and the names of its effects) and a small Wwise SoundBank (``gears.psarc`` →
``audio/windows/<bank>.bnk``) holding no audio and no code: only which Wwise
effects to run, their parameter values, and the curves by which each knob moves
a parameter (RTPC curves). This module reads that structure from the copy
installed on the player's machine and returns it as plain data for the tone
preview (``web/tone-chain.js``). RockForge's own code; nothing from the game is
copied into the repository or the app, and the result is only ever kept in the
player's own work folder.

What is decoded, from the files themselves (Wwise bank version 91):

* the HIRC FX objects (type 18): object id, plugin id, the plugin's parameter
  block, its RTPC list — per RTPC the game parameter's FNV-1 hash (the lower-case
  knob RTPC name of the manifest), the plugin parameter number, the curve's
  scaling (0 none, 2 dB, 3 log frequency) and its points (x, y, interpolation);
* the parameter blocks of two plugins, whose layouts read unambiguously off the
  values: Wwise Guitar Distortion (``0x007E0003``: 6 EQ bands of 17 bytes — type,
  gain, frequency, Q, on — then distortion type, drive, tone, rectification,
  output level, wet/dry mix; parameter numbers band×10 + {0 type, 1 gain,
  2 frequency, 3 Q, 4 on}, 60-65 the rest) and Wwise Parametric EQ
  (``0x00690003``: 3 such bands, then the output gain; numbers band×5 + the
  same, 15 the output);
* the parameter blocks of the time and level effects of the pedals and racks,
  read the same way (values such as delay times in ms and levels in dB, and
  the knob curves that move them): Wwise Flanger (``0x007D0003``, 59 bytes —
  the game's flangers, choruses and vibes: delay ms, dry/feed-forward/feedback
  levels, modulation depth % and rate Hz, LFO waveform, smoothing, pulse width,
  phase spread, output dB, wet/dry %), Wwise Tremolo (``0x00830003``, 38 bytes:
  depth %, rate Hz, waveform, smoothing, pulse width, output dB), Wwise
  Compressor and Peak Limiter (``0x006C0003``/``0x006E0003``, 22 bytes:
  threshold dB, ratio, attack s, release s, output dB), Wwise Stereo Delay
  (``0x00870003``, 62 bytes: per side delay s, feedback dB, crossfeed dB; a
  filter type/gain/frequency/Q; dry and wet dB), iZotope Trash Delay
  (``0x00041033``, 40 bytes: dry %, wet %, low cut Hz and its Q, high cut Hz and
  its Q, time ms, feedback %), and the two reverbs only as far as the preview
  needs them — Matrix Reverb (``0x00760003``: decay s and HF ratio; its levels
  come from the knob curves) and RoomVerb (``0x00730003``: decay s, HF damping,
  reverb level dB);
* what makes the wahs, auto-filters, the noise gate and the octave pedals: the
  Wwise Envelope (``0x00810003``, 25 bytes: attack s, release s, the level range
  −36…−12 dB, a hold time, a flag, and the id of the game parameter it writes —
  the curves of the gear's other effects on that id, which are no knob of the
  gear, say how the level moves them: a wah's filter frequency and Q), the
  Expander (``0x006D0003``, the noise gate: the compressor's 22-byte layout),
  the Harmonizer (``0x008A0003``, 68 bytes: two voices of on, pitch in cents,
  gain dB and a filter type/gain/frequency/Q, then input, dry dB, wet dB and
  window in samples) and the Pitch Shifter (``0x00880003``, 38 bytes: input, dry
  dB, wet dB, delay ms, pitch in cents, two flags, filter type/gain/freq/Q).

A cabinet is one Wwise Convolution Reverb (``0x007F0003``) whose single media
item, in the bank's DIDX/DATA, is the cabinet's impulse response stored for the
game's partitioned convolution, read here off the bytes and checked on every
cabinet of the game (consecutive blocks agree on the half they share): a
48-byte header (``<IIIIIff…``: block 128 samples, FFT 256, sample rate,
channels, block count, …, gain dB), one u16 per block with how many frequency
bins it keeps (the late blocks drop the highs), padding to 16 bytes, then per
block its bins as interleaved float32 (re, im; bin 0's real first, the Nyquist
in its imaginary slot). Each block is the spectrum of 256 samples of the IR
whose first half is the previous block's second half, so the IR is the second
halves of the blocks' inverse FFTs, in order (``cabinet_ir``).

An effect the manifest also names for macOS (``Name_MacOS``) is read from that
object when the Windows one is a plugin RockForge cannot decode (iZotope Trash
on most amps has a Wwise Guitar Distortion there): the game's own equivalent.
"""

from __future__ import annotations

import cmath
import json
import logging
import math
import re
import struct
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)

BANK_VERSION = 91
# Bumped whenever what is decoded changes, so a kept answer is read again.
CACHE_VERSION = 4
GUITAR_DISTORTION = 0x007E0003
PARAMETRIC_EQ = 0x00690003

# For the record and the UI: what the other plugin ids are (from the plugin
# vendors' published plugin ids). RockForge does not decode their parameters.
PLUGIN_NAMES = {
    GUITAR_DISTORTION: "guitar_distortion",
    PARAMETRIC_EQ: "parametric_eq",
    0x006C0003: "compressor",
    0x006D0003: "expander",
    0x006E0003: "peak_limiter",
    0x00730003: "roomverb",
    0x00760003: "matrix_reverb",
    0x007D0003: "flanger",
    0x007F0003: "convolution_reverb",
    0x00810003: "envelope",
    0x00830003: "tremolo",
    0x00870003: "stereo_delay",
    0x00880003: "pitch_shifter",
    0x008A0003: "harmonizer",
    0x00041033: "izotope_trash_delay",
    0x00061033: "izotope_trash_filters",
    0x00091033: "izotope_trash_distortion",
    0x006E1003: "mcdsp_futzbox",
}
FLANGER = 0x007D0003
TREMOLO = 0x00830003
COMPRESSOR = 0x006C0003
PEAK_LIMITER = 0x006E0003
STEREO_DELAY = 0x00870003
TRASH_DELAY = 0x00041033
MATRIX_REVERB = 0x00760003
ROOMVERB = 0x00730003
CONVOLUTION = 0x007F0003

# Fixed layouts: plugin -> (size, struct format, field names; "_" = not used).
_LAYOUTS: dict[int, tuple[int, str, tuple[str, ...]]] = {
    FLANGER: (59, "<ffffffIffIffff", (
        "delay", "dry", "ffwd", "fback", "depth", "freq", "waveform", "smooth", "pwm",
        "_", "_", "phase_spread", "output", "mix")),
    TREMOLO: (38, "<ffIffffff", (
        "depth", "freq", "waveform", "smooth", "pwm", "_", "_", "_", "output")),
    COMPRESSOR: (22, "<fffff", ("threshold", "ratio", "attack", "release", "output")),
    PEAK_LIMITER: (22, "<fffff", ("threshold", "ratio", "attack", "release", "output")),
    STEREO_DELAY: (62, "<IfffIfffIffffff", (
        "_", "left_time", "left_feedback", "left_crossfeed",
        "_", "right_time", "right_feedback", "right_crossfeed",
        "filter_type", "filter_gain", "filter_freq", "filter_q", "dry", "wet", "_")),
    TRASH_DELAY: (40, "<fffffffffI", (
        "dry", "wet", "low_cut", "low_q", "high_cut", "high_q", "time", "feedback", "_", "_")),
}
ENVELOPE = 0x00810003
EXPANDER = 0x006D0003
HARMONIZER = 0x008A0003
PITCH_SHIFTER = 0x00880003
_LAYOUTS[EXPANDER] = _LAYOUTS[COMPRESSOR]
_LAYOUTS[ENVELOPE] = (25, "<fffffBI", (
    "attack", "release", "min_db", "max_db", "hold", "_", "output_rtpc"))
_LAYOUTS[PITCH_SHIFTER] = (38, "<IffffBBIfff", (
    "_", "dry", "wet", "delay", "pitch", "_", "_",
    "filter_type", "filter_gain", "filter_freq", "filter_q"))
_VOICE = struct.Struct("<BffIfff")  # on, pitch, gain, filter type/gain/freq/Q
DECODED = {GUITAR_DISTORTION, PARAMETRIC_EQ, *_LAYOUTS, MATRIX_REVERB, ROOMVERB, HARMONIZER}

_BAND = struct.Struct("<IfffB")  # type, gain dB, frequency Hz, Q, on


def fnv1(name: str) -> int:
    """Wwise's id of a name: 32-bit FNV-1 of its lower-case bytes."""
    h = 2166136261
    for c in name.lower().encode("utf-8"):
        h = ((h * 16777619) & 0xFFFFFFFF) ^ c
    return h


class BankError(ValueError):
    """A bank this reader does not understand."""


def _bands(blob: bytes, count: int) -> list[dict[str, Any]]:
    out = []
    for k in range(count):
        kind, gain, freq, q, on = _BAND.unpack_from(blob, k * _BAND.size)
        out.append({"type": kind, "gain": gain, "freq": freq, "q": q, "on": bool(on)})
    return out


def decode_params(plugin: int, blob: bytes) -> dict[str, Any] | None:
    """The parameter block of a plugin this reader knows, else None."""
    if plugin == GUITAR_DISTORTION and len(blob) == 126:
        dist, drive, tone, rect, out, mix = struct.unpack_from("<Ifffff", blob, 102)
        return {"bands": _bands(blob, 6), "distortion": dist, "drive": drive, "tone": tone,
                "rectification": rect, "output": out, "mix": mix}
    if plugin == PARAMETRIC_EQ and len(blob) == 56:
        (out,) = struct.unpack_from("<f", blob, 51)
        return {"bands": _bands(blob, 3), "output": out}
    layout = _LAYOUTS.get(plugin)
    if layout is not None and len(blob) == layout[0]:
        values = struct.unpack_from(layout[1], blob, 0)
        return {k: v for k, v in zip(layout[2], values, strict=True) if k != "_"}
    if plugin == HARMONIZER and len(blob) == 68:
        voices = []
        for k in range(2):
            on, pitch, gain, ftype, fgain, freq, q = _VOICE.unpack_from(blob, k * _VOICE.size)
            voices.append({"on": bool(on), "pitch": pitch, "gain": gain, "filter_type": ftype,
                           "filter_gain": fgain, "filter_freq": freq, "filter_q": q})
        _input, dry, wet, window = struct.unpack_from("<IffI", blob, 2 * _VOICE.size)
        return {"voices": voices, "dry": dry, "wet": wet, "window": window}
    if plugin == MATRIX_REVERB and len(blob) >= 8:
        decay, hf_ratio = struct.unpack_from("<ff", blob, 0)
        return {"decay": decay, "hf_ratio": hf_ratio}
    if plugin == ROOMVERB and len(blob) >= 20:
        decay, hf_damping = struct.unpack_from("<ff", blob, 0)
        (level,) = struct.unpack_from("<f", blob, 16)
        return {"decay": decay, "hf_damping": hf_damping, "level": level}
    return None


def fx_objects(bank: bytes) -> Iterator[dict[str, Any]]:
    """The FX objects of a SoundBank: id, plugin, parameter block, RTPCs."""
    pos = 0
    version = None
    while pos + 8 <= len(bank):
        tag = bank[pos:pos + 4]
        (size,) = struct.unpack_from("<I", bank, pos + 4)
        body = bank[pos + 8:pos + 8 + size]
        if tag == b"BKHD":
            (version,) = struct.unpack_from("<I", body, 0)
            if version != BANK_VERSION:
                raise BankError(f"bank version {version}, not {BANK_VERSION}")
        elif tag == b"HIRC":
            (count,) = struct.unpack_from("<I", body, 0)
            p = 4
            for _ in range(count):
                kind = body[p]
                (osize,) = struct.unpack_from("<I", body, p + 1)
                obj = body[p + 5:p + 5 + osize]
                p += 5 + osize
                if kind == 18:
                    parsed = _fx(obj)
                    if parsed is not None:
                        yield parsed
        pos += 8 + size


def _fx(b: bytes) -> dict[str, Any] | None:
    try:
        oid, plugin, psize = struct.unpack_from("<III", b, 0)
        blob = b[12:12 + psize]
        q = 12 + psize
        # media this effect uses (a convolution's IRs): u8 count, then per item
        # u8 index + u32 id
        media = [struct.unpack_from("<I", b, q + 2 + 5 * k)[0] for k in range(b[q])]
        q += 1 + 5 * b[q]
        (nr,) = struct.unpack_from("<H", b, q)
        q += 2
        rtpcs = []
        for _ in range(nr):
            rid, _accum, param, _curve, scaling, npts = struct.unpack_from("<IBBIBH", b, q)
            q += 13
            pts = [list(struct.unpack_from("<ffI", b, q + 12 * k)) for k in range(npts)]
            q += 12 * npts
            rtpcs.append({"rtpc": rid, "param": param, "scaling": scaling, "points": pts})
    except struct.error:
        return None  # a layout this reader does not know
    return {"id": oid, "plugin": plugin, "blob": blob, "rtpcs": rtpcs, "media": media}


def bank_media(bank: bytes) -> dict[int, bytes]:
    """The media items a bank carries in itself (DIDX index + DATA), by id."""
    index: list[tuple[int, int, int]] = []
    data = b""
    pos = 0
    while pos + 8 <= len(bank):
        tag = bank[pos : pos + 4]
        (size,) = struct.unpack_from("<I", bank, pos + 4)
        if tag == b"DIDX":
            index = [struct.unpack_from("<III", bank, pos + 8 + i) for i in range(0, size - 11, 12)]
        elif tag == b"DATA":
            data = bank[pos + 8 : pos + 8 + size]
        pos += 8 + size
    return {mid: data[off : off + n] for mid, off, n in index if off + n <= len(data)}


def _ifft(a: list[complex]) -> list[complex]:
    """Inverse FFT of a power-of-two list (iterative radix-2, unscaled)."""
    n = len(a)
    a = list(a)
    j = 0
    for i in range(1, n):
        bit = n >> 1
        while j & bit:
            j ^= bit
            bit >>= 1
        j |= bit
        if i < j:
            a[i], a[j] = a[j], a[i]
    size = 2
    while size <= n:
        w = cmath.exp(2j * math.pi / size)
        half = size // 2
        for start in range(0, n, size):
            wk = 1 + 0j
            for k in range(start, start + half):
                t = a[k + half] * wk
                a[k + half] = a[k] - t
                a[k] = a[k] + t
                wk *= w
        size *= 2
    return a


def cabinet_ir(media: bytes) -> dict[str, Any]:
    """A cabinet's impulse response from its media item (see the module notes):
    ``{"sample_rate", "samples", "gain_db"}``. BankError for another layout."""
    try:
        block, fft, rate, channels, count = struct.unpack_from("<IIIII", media, 0)
        (gain_db,) = struct.unpack_from("<f", media, 24)
        if (block, fft, channels) != (128, 256, 1) or not 0 < count <= 4096:
            raise BankError(f"impulse response layout {block}/{fft}/{channels}")
        bins = struct.unpack_from(f"<{count}H", media, 48)
        q = (48 + 2 * count + 15) // 16 * 16
        if q + 8 * sum(bins) != len(media) or max(bins) > block:
            raise BankError("impulse response sizes do not add up")
        samples: list[float] = []
        for kept in bins:
            vals = struct.unpack_from(f"<{2 * kept}f", media, q)
            q += 8 * kept
            spec = [0j] * (fft // 2 + 1)
            if kept:
                spec[0] = complex(vals[0])
                for k in range(1, kept):
                    spec[k] = complex(vals[2 * k], vals[2 * k + 1])
                if kept == block:
                    spec[block] = complex(vals[1])
            full = spec + [c.conjugate() for c in reversed(spec[1:block])]
            x = _ifft(full)
            samples.extend(v.real / fft for v in x[block:])
    except struct.error as exc:
        raise BankError(f"impulse response truncated ({exc})") from exc
    return {"sample_rate": rate, "samples": samples, "gain_db": gain_db}


def wav_bytes(samples: list[float], rate: int) -> bytes:
    """16-bit mono WAV, peak at 0.9 (the preview sets its own level)."""
    peak = max((abs(v) for v in samples), default=0.0) or 1.0
    scale = 0.9 * 32767 / peak
    pcm = struct.pack(f"<{len(samples)}h", *(round(v * scale) for v in samples))
    head = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF", 36 + len(pcm), b"WAVE", b"fmt ", 16, 1, 1, rate, rate * 2, 2, 16,
        b"data", len(pcm),
    )
    return head + pcm


Reader = Callable[[Callable[[str], bool]], dict[str, bytes]]


# The game sets each cabinet's convolution level (its parameter block's float at
# byte 40) so that IR energy + that level is about the same for every cabinet
# and microphone (within 2.7 dB over the 443 of the game); this is the median
# of that sum, so a cabinet's own difference from it can be played.
CABINET_LEVEL_REF_DB = -5.8


def cabinet_ir_wav(read: Reader, key: str) -> tuple[bytes, float] | None:
    """The impulse response of the cabinet ``key`` as a WAV, and how much louder
    (dB) the game plays it than its cabinets' median, from ``read`` (a
    ``read_entries`` bound to the game's ``gears.psarc``); None when the game
    has no such cabinet or it carries no impulse response."""
    manifests = read(lambda n: n.startswith("manifests/gears/") and n.endswith(".json"))
    attrs = None
    for raw in manifests.values():
        try:
            entry = _attributes(raw)
        except (ValueError, KeyError, StopIteration, TypeError):
            continue
        if entry.get("Key") == key and entry.get("Type") == "Cabinets":
            attrs = entry
            break
    if attrs is None or not attrs.get("SoundBank"):
        return None
    wanted = "audio/windows/" + str(attrs["SoundBank"]).lower()
    banks = read(lambda n: n.lower() == wanted)
    if not banks:
        return None
    bank = next(iter(banks.values()))
    objects = {o["id"]: o for o in fx_objects(bank)}
    media = bank_media(bank)
    for e in attrs.get("Effects") or []:
        obj = objects.get(fnv1(e.get("Name", "")))
        if obj and obj["plugin"] == CONVOLUTION and obj["media"] and obj["media"][0] in media:
            ir = cabinet_ir(media[obj["media"][0]])
            energy = sum(v * v for v in ir["samples"])
            blob = obj["blob"]
            wet_db = struct.unpack_from("<f", blob, 40)[0] if len(blob) >= 44 else 0.0
            level = 0.0
            if energy > 0:
                level = 10 * math.log10(energy) + wet_db - CABINET_LEVEL_REF_DB
            return wav_bytes(ir["samples"], ir["sample_rate"]), round(level, 2)
    return None


def cabinet_ir_for(game_folder: Path, key: str, cache: Path) -> tuple[bytes, float] | None:
    """``cabinet_ir_wav`` from the installed game, kept in ``cache`` (a folder
    of the player's work folder, per copy of ``gears.psarc``; the level beside
    the WAV)."""
    from rockforge.infrastructure.packaging.psarc.container import read_entries

    psarc = game_folder / "gears.psarc"
    stat = psarc.stat()
    folder = cache / f"{stat.st_size}-{int(stat.st_mtime)}"
    kept, level_file = folder / f"{key}.wav", folder / f"{key}.level"
    if kept.is_file() and level_file.is_file():
        try:
            return kept.read_bytes(), float(level_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass
    found = cabinet_ir_wav(lambda wanted: read_entries(psarc, wanted), key)
    if found is not None:
        try:
            folder.mkdir(parents=True, exist_ok=True)
            kept.write_bytes(found[0])
            level_file.write_text(str(found[1]), encoding="utf-8")
        except OSError:
            log.info("could not keep the impulse response of %s", key)
    return found


def gear_model(manifest: dict[str, Any], bank: bytes) -> dict[str, Any]:
    """One gear's chain: its effects in the manifest's order, each with its
    plugin, its decoded parameters (or None) and the curves of its own knobs
    (keyed by the knob's RTPC name, which is the catalogue's knob key). A curve
    on the game parameter one of the gear's envelopes writes is kept too, as
    ``{"follow": <that envelope's place in the chain>, …}`` (a wah's sweep)."""
    objects = {o["id"]: o for o in fx_objects(bank)}
    knobs = {fnv1(k["RTPC"]): k["RTPC"] for k in manifest.get("Knobs") or []
             if isinstance(k, dict) and k.get("RTPC") and k.get("Name")}
    chosen: list[tuple[dict[str, Any] | None, str | None]] = []
    for e in manifest.get("Effects") or []:
        obj = objects.get(fnv1(e.get("Name", "")))
        via = None
        alt_name = e.get("Name_MacOS")
        if (obj is None or obj["plugin"] not in DECODED) and alt_name:
            alt = objects.get(fnv1(alt_name))
            if alt is not None and alt["plugin"] in DECODED:
                obj, via = alt, "macos"
        chosen.append((obj, via))
    params = [decode_params(o["plugin"], o["blob"]) if o else None for o, _ in chosen]
    followed = {
        int(pr["output_rtpc"]): i
        for i, ((o, _), pr) in enumerate(zip(chosen, params, strict=True))
        if o and o["plugin"] == ENVELOPE and pr and pr.get("output_rtpc")
    }
    effects: list[dict[str, Any]] = []
    for (obj, via), decoded in zip(chosen, params, strict=True):
        if obj is None:
            effects.append({"plugin": None, "kind": "missing", "params": None, "curves": []})
            continue
        curves: list[dict[str, Any]] = []
        for r in obj["rtpcs"]:
            if r["rtpc"] in knobs:
                source: dict[str, Any] = {"knob": knobs[r["rtpc"]]}
            elif r["rtpc"] in followed:
                source = {"follow": followed[r["rtpc"]]}
            else:
                continue
            curves.append({**source, "param": r["param"], "scaling": r["scaling"],
                           "points": r["points"]})
        effects.append({
            "plugin": obj["plugin"],
            "kind": PLUGIN_NAMES.get(obj["plugin"], f"0x{obj['plugin']:08x}"),
            "via": via,
            "params": decoded,
            "curves": curves,
        })
    return {"effects": effects}


def _attributes(raw: bytes) -> dict[str, Any]:
    """A gear manifest's attributes. One of the game's manifests has a comma
    before a closing bracket, which strict JSON refuses: read it without."""
    try:
        doc = json.loads(raw)
    except ValueError:
        doc = json.loads(re.sub(rb",(\s*[}\]])", rb"\1", raw))
    attrs = next(iter(doc["Entries"].values()))["Attributes"]
    if not isinstance(attrs, dict):
        raise TypeError("attributes are not an object")
    return attrs


def read_gear_models(read: Callable[[Callable[[str], bool]], dict[str, bytes]]) -> dict[str, Any]:
    """Every gear's chain, from ``read`` (a ``read_entries`` bound to the game's
    ``gears.psarc``). A manifest or bank that does not read is skipped, logged."""
    manifests = read(lambda n: n.startswith("manifests/gears/") and n.endswith(".json"))
    banks = read(lambda n: n.startswith("audio/windows/") and n.endswith(".bnk"))
    bank_by_name = {Path(n).name.lower(): b for n, b in banks.items()}
    gears: dict[str, Any] = {}
    for name, raw in manifests.items():
        try:
            attrs = _attributes(raw)
            key, bank_name = attrs["Key"], attrs.get("SoundBank")
        except (ValueError, KeyError, StopIteration, TypeError):
            log.info("gear manifest %s does not read; skipped", name)
            continue
        bank = bank_by_name.get(str(bank_name or "").lower())
        if bank is None:
            continue
        try:
            gears[key] = gear_model(attrs, bank)
        except (BankError, struct.error) as exc:
            log.info("gear bank of %s does not read (%s); skipped", key, exc)
    return gears


def gear_models_for(game_folder: Path, cache: Path) -> dict[str, Any]:
    """The game's gear chains, read once and kept in ``cache`` (the player's
    work folder) until ``gears.psarc`` changes."""
    from rockforge.infrastructure.packaging.psarc.container import read_entries

    psarc = game_folder / "gears.psarc"
    stat = psarc.stat()
    stamp = {"size": stat.st_size, "mtime": int(stat.st_mtime)}
    try:
        kept = json.loads(cache.read_text(encoding="utf-8"))
        if kept.get("source") == stamp and kept.get("version") == CACHE_VERSION:
            return dict(kept["gears"])
    except (OSError, ValueError, KeyError, TypeError):
        pass
    gears = read_gear_models(lambda wanted: read_entries(psarc, wanted))
    try:
        cache.parent.mkdir(parents=True, exist_ok=True)
        kept_now = {"version": CACHE_VERSION, "source": stamp, "gears": gears}
        cache.write_text(json.dumps(kept_now), encoding="utf-8")
    except OSError:
        log.info("could not keep the gear chains in %s", cache)
    return gears

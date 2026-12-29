"""Tones: detection, suggestions per part of each track, the swaps, the tone
library and the tones of the player's own songs."""

from __future__ import annotations

from pathlib import Path
from typing import Any, cast

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from rockforge import i18n
from rockforge.infrastructure.db.models import JobStatus
from rockforge.infrastructure.packaging.gear.default_tones import default_tone_dicts
from rockforge.infrastructure.packaging.gear.tone_presets import bass_character, bass_presets
from rockforge.infrastructure.rsxml.reader import section_elements
from rockforge.interfaces.api import app as api
from rockforge.interfaces.api.schemas import (
    DetectTonesOut,
    JobOut,
    ToneChangeIn,
    ToneCollectionScanIn,
    ToneNotesIn,
    TonePlanAskIn,
    TonePlanIn,
    TonePlanOut,
    TonePlanTrackOut,
    ToneReasonOut,
    ToneSegmentOut,
    ToneSuggestionsOut,
    ToneSwapIn,
    ToneSwapsIn,
    TrackTonePlanOut,
)

router = APIRouter()


@router.post("/jobs/{job_id}/detect-tones", response_model=JobOut, status_code=202)
def detect_tones_endpoint(job_id: str) -> JobOut:
    """Kick off asynchronous tone detection (Demucs guitar separation + spectral
    analysis) on the job's source recording.  Slow — poll
    GET /jobs/{job_id}/detected-tones for the result.  Progress is tracked via
    params["tone_detection_status"]; never overwrites a completed build's status."""
    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        if job.source_type not in {"gp", "upload"}:
            raise HTTPException(422, "tone detection is not supported for this job's source")
        if not Path(job.source).exists():
            raise HTTPException(409, "source recording no longer exists on the work volume")
        params = dict(job.params or {})
        params["tone_detection_status"] = "detecting"
        job.params = params
        session.commit()
        api._enqueue_detect_tones(job)
        return api._to_out(job)


@router.get("/jobs/{job_id}/detected-tones", response_model=DetectTonesOut)
def get_detected_tones(job_id: str) -> DetectTonesOut:
    """Current tone-detection status and suggested presets."""
    from rockforge.infrastructure import guitar_profile

    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        params = job.params or {}
        status = str(params.get("tone_detection_status", "none"))
        log = cast("list[str]", params.get("tone_detection_log") or [])
        detected = cast("dict[str, Any]", params.get("detected_tones") or {})
        reading = detected.get("bass_reading")
        flatness = reading.get("flatness") if isinstance(reading, dict) else None
        bass_char = bass_character(
            float(flatness) if isinstance(flatness, (int, float)) else None
        )
        # The guitar presets set for the player's guitar (guitar_profile), said on
        # each one that changed; what is stored stays the preset itself.
        profile = guitar_profile.load()

        def fit(tone: object) -> dict[str, Any]:
            return guitar_profile.fit_tones([tone], profile)[0] if isinstance(tone, dict) else {}

        return DetectTonesOut(
            status=status,
            category=str(detected.get("category", "")),
            lead=fit(detected.get("lead", {})),
            rhythm=fit(detected.get("rhythm", {})),
            lead_candidates=guitar_profile.fit_tones(
                list(detected.get("lead_candidates", [])), profile),
            rhythm_candidates=guitar_profile.fit_tones(
                list(detected.get("rhythm_candidates", [])), profile),
            # Always the presets as they are now, in the order the stored bass
            # reading gives (a detection from before has none: clean first).
            bass_candidates=(
                bass_presets(bass_char) if detected.get("bass_candidates") else []
            ),
            bass_character=bass_char or "",
            profile=dict(detected.get("profile", {})),
            log=[str(line) for line in log],
            has_timeline=bool(detected.get("timeline")),
        )


@router.get("/jobs/{job_id}/tone-suggestions", response_model=ToneSuggestionsOut)
def get_tone_suggestions(job_id: str) -> ToneSuggestionsOut:
    """A tone for each part of each track: the recording's tone over time (from
    "Detetar tom") read against what each track plays there. Computed from the
    CURRENT build, so its parts and times follow every applied correction. 409
    until the project is built and the detection has measured the tone over
    time. See ``tone_analysis/sections.py``."""
    import xml.etree.ElementTree as ET

    from rockforge.infrastructure.rsxml.reader import read_arrangement_xml
    from rockforge.infrastructure.tone_analysis.sections import TrackChart, plan_tones, segments_for

    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        if job.status is not JobStatus.COMPLETED or not job.bundle_dir:
            raise HTTPException(409, "the project has to be built first")
        params = dict(job.params or {})
        bundle = Path(job.bundle_dir)
    detected = params.get("detected_tones") or {}
    raw = detected.get("timeline") if isinstance(detected, dict) else None
    if not raw:
        raise HTTPException(409, i18n.tr(
            "ainda não há análise do tom ao longo da música — corre «Detetar tom» "
            "(de novo, se correu antes desta versão)",
            "no tone-over-time analysis yet — run «Detect tone» (again, if it ran "
            "before this version)",
        ))
    windows = _timeline_windows(raw)
    profile_raw = detected.get("profile") if isinstance(detected, dict) else None
    profile = profile_raw if isinstance(profile_raw, dict) else {}
    song = (
        float(profile.get("gain_level", 0.4)),
        float(profile.get("brightness", 0.5)),
        float(profile.get("low_end", 0.5)),
    )

    pad_s = _recording_pad(params)
    charts: list[TrackChart] = []
    for xml_path in sorted(bundle.glob("arrangement_*.xml")):
        try:
            root = ET.parse(xml_path).getroot()
            arr = read_arrangement_xml(xml_path)
        except (ET.ParseError, ValueError, OSError):
            continue
        kind = api._built_arrangement_kind(xml_path, root)
        if kind == "Bass":
            # The timeline was measured on the GUITAR stem, and the presets are
            # guitar amps: nothing here speaks for the bass.
            continue
        end = max(
            [n.time + n.sustain for n in arr.notes] + [b.time for b in arr.tempo_map.beats] + [0.0]
        )
        charts.append(TrackChart(
            kind=kind,
            notes=arr.notes,
            segments=segments_for(
                [(sec.name, sec.start_time) for sec in arr.sections],
                [b.time for b in arr.tempo_map.beats if b.measure > 0],
                end,
            ),
        ))
    charts.sort(key=lambda c: api._build_order(c.kind))
    plans = plan_tones(windows, pad_s, song, charts)
    from rockforge.infrastructure import guitar_profile

    profile = guitar_profile.load()
    return ToneSuggestionsOut(
        tracks=[
            TrackTonePlanOut(
                kind=p.kind,
                segments=[
                    ToneSegmentOut(
                        name=g.name, start=g.start, end=g.end, role=g.role,
                        tone_key=g.tone_key, tone_name=g.tone_name, match=g.match,
                        confidence=g.confidence,
                        reasons=[ToneReasonOut(code=r.code, value=r.value) for r in g.reasons],
                        gain=g.gain, brightness=g.brightness, low_end=g.low_end,
                    )
                    for g in p.segments
                ],
                base=p.base, names=p.names,
                changes=[ToneChangeIn(time=t, name=k) for t, k in p.changes],
                tones=guitar_profile.fit_tones(list(p.tones), profile),
            )
            for p in plans
        ],
        timeline=[[round(w.t + pad_s, 3), w.gain_level, 1.0 if w.active else 0.0] for w in windows],
        swaps=_stored_tone_swaps(params),
    )


def _timeline_windows(raw: Any) -> list[Any]:
    """The stored tone-over-time rows (``detected_tones["timeline"]``) as windows."""
    from rockforge.infrastructure.tone_analysis.analyzer import WindowProfile

    return [
        WindowProfile(t=float(r[0]), gain_level=float(r[1]), brightness=float(r[2]),
                      low_end=float(r[3]), active=bool(r[4]))
        for r in raw if isinstance(r, list) and len(r) >= 5
    ]


def _measured_parts(params: dict[str, Any], charts: list[Any], pad_s: float) -> list[Any]:
    """What "Detetar tom" heard in each part of the song, named as the request
    names the parts, then in each passage of the user's notes; empty before a
    detection."""
    from rockforge.infrastructure.tone_analysis.sections import audio_in, segments_for
    from rockforge.infrastructure.tone_plan import MeasuredPart, note_spans, section_labels

    detected = params.get("detected_tones")
    raw = detected.get("timeline") if isinstance(detected, dict) else None
    ref = next((c for c in charts if not c.bass), None)  # the guitar stem was measured
    if not isinstance(raw, list) or not raw or ref is None:
        return []
    windows = _timeline_windows(raw)
    named = len(ref.sections) >= 2
    out = []
    for seg in segments_for(section_labels(ref.sections), ref.bars, ref.end):
        heard = audio_in(windows, pad_s, seg.start, seg.end)
        if heard is None:
            continue
        bar = sum(1 for b in ref.bars if b <= seg.start + 1e-3) or 1
        gain, bright, low, playing = heard
        out.append(MeasuredPart(label=seg.name if named else f"bar {bar}", gain=gain,
                                brightness=bright, low_end=low, playing=playing))
    for label, start, stop in note_spans(_tone_notes(params)):
        # a window is named by its middle: a short passage has the nearest ones
        heard = audio_in(windows, 0.0, start, stop) or audio_in(
            windows, 0.0, start - 1.0, stop + 1.0)
        if heard is not None:
            out.append(MeasuredPart(label, *heard))
    return out


def _tone_notes(params: dict[str, Any]) -> str:
    notes = params.get("tone_notes")
    return notes if isinstance(notes, str) else ""


def _recording_pad(params: dict[str, Any]) -> float:
    """How much later than in the recording file the build puts everything —
    the build's own lead-in pad (``gp_pipeline``)."""
    from rockforge.application.gp_pipeline import recording_pad

    def _num(key: str) -> float:
        v = params.get(key, 0.0)
        try:
            return float(v) if isinstance(v, (int, float, str)) else 0.0
        except ValueError:
            return 0.0

    return recording_pad(_num("offset_s"), _num("lead_in_s"))


def _tone_plan_context(job_id: str) -> Any:
    """The built charts (bars, sections, length, first note) of a project, for
    the tone-plan request and its reading. 409 before a build."""
    import xml.etree.ElementTree as ET

    from rockforge.domain.arrangement import ArrangementKind, game_names
    from rockforge.infrastructure.tone_plan import ChartContext, PlanContext

    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        if job.status is not JobStatus.COMPLETED or not job.bundle_dir:
            raise HTTPException(409, i18n.tr("o projeto tem de ser construído primeiro",
                                             "the project has to be built first"))
        params = dict(job.params or {})
        bundle = Path(job.bundle_dir)
        title, artist, album = job.title, job.artist, job.album or ""
    found: list[tuple[str, list[float], list[tuple[str, float]], float, float | None]] = []
    for xml_path in bundle.glob("arrangement_*.xml"):
        try:
            root = ET.parse(xml_path).getroot()
        except (ET.ParseError, OSError):
            continue
        kind = api._built_arrangement_kind(xml_path, root)
        if kind not in {k.value for k in ArrangementKind}:
            continue
        ebeats = root.findall("ebeats/ebeat")
        bars = [float(eb.get("time", "0")) for eb in ebeats if int(eb.get("measure", "-1")) > 0]
        if bars and ebeats and int(ebeats[-1].get("measure", "-1")) > 0:
            bars.pop()  # the closing bar line, not a bar (see /arrangements)
        sections = [(el.get("name", "?"), float(el.get("startTime", "0")))
                    for el in section_elements(root)]
        times = [float(el.get("time", "0")) for el in root.findall("levels/level/notes/note")]
        times += [float(el.get("time", "0")) for el in root.findall("levels/level/chords/chord")]
        end = float(ebeats[-1].get("time", "0")) if ebeats else max(times, default=0.0)
        found.append((kind, bars, sections, end, min(times) if times else None))
    if not found:
        raise HTTPException(409, i18n.tr("a versão construída não tem pistas",
                                         "the built version has no charts"))
    found.sort(key=lambda f: api._build_order(f[0]))
    names = game_names([ArrangementKind(f[0]) for f in found])
    charts = [ChartContext(kind=k, game_name=n, bars=b, sections=s, end=e, first_note=fn)
              for (k, b, s, e, fn), n in zip(found, names, strict=True)]
    pad_s = _recording_pad(params)
    return PlanContext(title=title, artist=artist, album=album, pad_s=pad_s, charts=charts,
                       measured=_measured_parts(params, charts, pad_s),
                       notes=_tone_notes(params))


@router.get("/jobs/{job_id}/tone-plan/prompt")
def get_tone_plan_prompt(job_id: str) -> dict[str, Any]:
    """The request to paste into ChatGPT (or any assistant) for this song's
    tones: the song, its charts, sections with bars and times, the answer
    format and the game's gear. See ``infrastructure/tone_plan.py``.
    ``measured``: it carries what "Detetar tom" heard; ``audio``: which
    recording could go to an AI with it ("guitar", "mix", "" for none) and
    ``audio_s``, how long it is."""
    from rockforge.infrastructure.tone_plan import build_prompt

    ctx = _tone_plan_context(job_id)
    source, _ = _ai_recording(job_id)
    return {"prompt": _plan_prompt(ctx, build_prompt), "measured": bool(ctx.measured),
            "notes": ctx.notes,
            "asked": [c.game_name for c in ctx.asked] if len(ctx.asked) < len(ctx.charts) else [],
            "audio": source,
            "audio_s": max((c.end for c in ctx.charts), default=0.0) - ctx.pad_s}


@router.patch("/jobs/{job_id}/tone-notes")
def set_tone_notes(job_id: str, payload: ToneNotesIn) -> dict[str, str]:
    """Where each guitar is heard on its own, kept with the project for the
    tones' request. Nothing is rebuilt."""
    notes = payload.notes.strip()
    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        params = dict(job.params or {})
        if notes:
            params["tone_notes"] = notes
        else:
            params.pop("tone_notes", None)
        job.params = params
        session.commit()
    return {"notes": notes}


def _ai_recording(job_id: str) -> tuple[str, Path | None]:
    """What an AI would listen to: the separated guitar when there is one (its
    seconds are the recording's), else the recording itself."""
    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        guitar = api._separated_stems(job.id, dict(job.params or {})).get("guitar")
        src = Path(job.source) if job.source else None
    if guitar is not None:
        return "guitar", guitar
    if src is not None and src.is_file():
        return "mix", src
    return "", None


def _plan_prompt(ctx: Any, build: Any, audio: str = "") -> str:
    """The song's request with what the player plays (``guitar_profile``)."""
    from rockforge.infrastructure import guitar_profile

    bass = any(c.bass for c in ctx.charts)
    guitar = any(not c.bass for c in ctx.charts)
    return str(build(ctx, guitar_profile.describe(guitar_profile.load(), guitar=guitar,
                                                  bass=bass), audio))


@router.post("/jobs/{job_id}/tone-plan/preview", response_model=TonePlanOut)
def preview_tone_plan(job_id: str, body: TonePlanIn) -> TonePlanOut:
    """Read a pasted answer into tones and each chart's changes. Nothing is
    stored: the UI applies it as ordinary pending tone edits. 422 for a text
    that is not a tone plan."""
    from rockforge.infrastructure.tone_plan import TonePlanError, read_plan

    ctx = _tone_plan_context(job_id)
    try:
        res = read_plan(body.text, ctx)
    except TonePlanError as exc:
        raise HTTPException(422, str(exc)) from exc
    return _plan_out(res, ctx)


@router.post("/jobs/{job_id}/tone-plan/ask", response_model=TonePlanOut)
def ask_tone_plan(job_id: str, body: TonePlanAskIn | None = None) -> Any:
    """The song's request asked of the AI chosen in Definições, its answer read
    like a pasted one. An answer that is not a plan comes back as a 422 that
    carries the answer, so the page shows what the AI said. With ``with_audio``
    the recording goes along (the separated guitar when there is one)."""
    from rockforge.infrastructure import ai_assistant, ai_audio
    from rockforge.infrastructure.tone_plan import TonePlanError, build_prompt, read_plan

    ctx = _tone_plan_context(job_id)
    try:
        source, audio = "", None
        if body is not None and body.with_audio:
            source, path = _ai_recording(job_id)
            if path is None:
                raise HTTPException(409, i18n.tr("a gravação deste projeto já não existe",
                                                 "this project's recording no longer exists"))
            ai_assistant.check_hears_audio()
            audio = ai_audio.small_mp3(path)
        answer = ai_assistant.ask(_plan_prompt(ctx, build_prompt, source), audio=audio)
    except ai_assistant.AiError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
    try:
        res = read_plan(answer.text, ctx)
    except TonePlanError as exc:
        return JSONResponse(status_code=422, content={
            "detail": str(exc), "answer": answer.text, "model": answer.model})
    out = _plan_out(res, ctx)
    out.answer, out.model = answer.text, answer.model
    return out


def _plan_out(res: Any, ctx: Any) -> TonePlanOut:
    return TonePlanOut(
        tones=res.tones,
        tracks=[
            TonePlanTrackOut(
                kind=t.kind, game_name=t.game_name, tone_base=t.tone_base,
                tone_names=t.tone_names,
                tone_changes=[ToneChangeIn(time=tt, name=k) for tt, k in t.tone_changes],
            )
            for t in res.tracks
        ],
        warnings=res.warnings, notes=res.notes, sources=res.sources, pad_s=ctx.pad_s,
    )


_MAX_TONE_SWAPS = 32


def _stored_tone_swaps(params: dict[str, Any]) -> dict[str, ToneSwapIn]:
    """The project's stored stand-ins, skipping any entry that no longer reads."""
    out: dict[str, ToneSwapIn] = {}
    raw = params.get("tone_swaps")
    for key, value in (raw.items() if isinstance(raw, dict) else []):
        try:
            out[str(key)] = ToneSwapIn.model_validate(value)
        except ValidationError:
            continue
    return out


@router.patch("/jobs/{job_id}/tone-swaps")
def set_tone_swaps(job_id: str, payload: ToneSwapsIn) -> dict[str, Any]:
    """Keep the tones the user picked to stand in for the suggested ones (the
    whole map, replaced), so leaving the project does not lose them. Nothing is
    rebuilt; it lives in `params`, so a fork inherits it. Each stand-in must be
    a real tone (an amp and cabinet the catalogue knows)."""
    from rockforge.infrastructure.packaging.gear.gear_catalogue import tone_from_dict

    if len(payload.swaps) > _MAX_TONE_SWAPS:
        raise HTTPException(422, f"at most {_MAX_TONE_SWAPS} tone swaps")
    for key, swap in payload.swaps.items():
        if not key or len(key) > 200:
            raise HTTPException(422, "a suggested tone key must be 1-200 characters")
        try:
            valid = tone_from_dict(swap.tone) is not None
        except (KeyError, TypeError, ValueError):
            valid = False
        if not valid:
            raise HTTPException(422, i18n.tr(
                f"o tom escolhido para «{key}» não tem amplificador e coluna válidos",
                f"the tone chosen for “{key}” has no valid amp and cabinet",
            ))
    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        params = dict(job.params or {})
        if payload.swaps:
            params["tone_swaps"] = {k: v.model_dump() for k, v in payload.swaps.items()}
        else:
            params.pop("tone_swaps", None)
        job.params = params
        session.commit()
    return {"swaps": {k: v.model_dump() for k, v in payload.swaps.items()}}


@router.get("/tone-library")
def get_tone_library() -> dict[str, Any]:
    """All tones saved to the cross-project library (work_dir/tone_library.json).
    The UI loads one of these into a project's tone editor to reuse a dialled-in
    gear chain without rebuilding it."""
    from rockforge import tone_library

    return {"tones": tone_library.load()}


@router.post("/tone-library")
def save_tone_to_library(tone: dict[str, Any]) -> dict[str, Any]:
    """Save (or overwrite, by key) one tone in the library. The body is the same
    tone dict the tone editor stores in a job — it must carry an amp and cabinet
    (a tone is meaningless without them) and a key/name to file it under."""
    from rockforge import tone_library
    from rockforge.infrastructure.packaging.gear.gear_catalogue import tone_from_dict

    api._check_tones([tone])
    if tone_from_dict(tone) is None:
        raise HTTPException(422, "a saved tone needs a valid amp and cabinet")
    try:
        tones = tone_library.save_tone(tone)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"tones": tones}


@router.delete("/tone-library/{key}")
def delete_tone_from_library(key: str) -> dict[str, Any]:
    """Remove a tone from the library by its key (a no-op if it isn't there)."""
    from rockforge import tone_library

    return {"tones": tone_library.delete_tone(key)}


def _tone_collection_folder() -> Path | None:
    from rockforge import runtime_settings

    return runtime_settings.rocksmith_dlc_dir()


def _gear_name(gear: object) -> str:
    from rockforge.infrastructure.packaging.gear.gear_catalogue import gear_name

    return gear_name(str(gear.get("key", ""))) if isinstance(gear, dict) else ""


def _tone_collection_status() -> dict[str, Any]:
    from rockforge.i18n import tr
    from rockforge.infrastructure import tone_collection

    status = tone_collection.status()
    if status.get("error") == "psarc":
        status["error"] = tr(
            "Ler os ficheiros .psarc precisa do extra [psarc] "
            "(pip install -e \".[psarc]\").",
            "Reading .psarc files needs the [psarc] extra (pip install -e \".[psarc]\").",
        )
    return status


@router.get("/tone-collection")
def get_tone_collection(
    q: str = "", artist: str = "", offset: int = 0, limit: int = 200,
) -> dict[str, Any]:
    """The tones of every song in the player's Rocksmith dlc folder, as the last
    scan found them (``tone_collection``), filtered by ``q`` and/or one
    ``artist`` and paged — a large library has thousands. Each row is light
    (names only); the full tone is ``/tone-collection/tone``. ``artists`` lists
    every artist of the whole collection, whatever the filter, for the picker."""
    from rockforge.infrastructure import tone_collection

    # The status BEFORE the list: a scan finishing between the two reads would
    # otherwise answer "done" with the list from before it (the next poll
    # would fix it, but a "done" must mean the list is complete).
    status = _tone_collection_status()
    data = tone_collection.load()
    folder = _tone_collection_folder()
    if folder is not None and data.get("folder") not in (None, str(folder)):
        data = {}  # the cache belongs to another folder: nothing scanned here yet
    matched = tone_collection.search(q, data, artist)
    files = data.get("files") or {}
    page = []
    for row in matched[max(0, offset): max(0, offset) + max(1, min(limit, 500))]:
        tone = row["tone"]
        effects = [
            _gear_name(g)
            for slot in ("pre", "post", "racks")
            for g in tone.get(slot) or []
            if isinstance(g, dict)
        ]
        page.append({
            "id": row["id"],
            "name": tone.get("name") or tone.get("key"),
            "key": tone.get("key"),
            "song": row.get("song", ""),
            "artist": row.get("artist", ""),
            "album": row.get("album", ""),
            "arrangements": row.get("arrangements", []),
            "amp": _gear_name(tone.get("amp")),
            "cabinet": _gear_name(tone.get("cabinet")),
            "effects": effects,
            "file": row["file"],
        })
    suggested = tone_collection.suggested_folder()
    return {
        "folder": str(folder) if folder else None,
        "suggested_folder": str(suggested) if suggested else None,
        "status": status,
        "scanned_at": data.get("scanned_at"),
        "files": len(files),
        "unreadable": sum(1 for f in files.values() if isinstance(f, dict) and f.get("error")),
        "blocked_folders": len(data.get("blocked_folders") or []),
        "tones_total": sum(len((f or {}).get("tones") or []) for f in files.values()),
        "matched": len(matched),
        "artists": tone_collection.artists(data),
        "entries": page,
    }


@router.get("/tone-collection/status")
def get_tone_collection_status() -> dict[str, Any]:
    """How the scan is going, and nothing else: asked every second while one runs.
    ``saved`` grows when the stored list did, which is when to read it again."""
    return _tone_collection_status()


@router.get("/tone-collection/tone")
def get_tone_collection_tone(id: str) -> dict[str, Any]:
    """One tone of the collection, whole, ready to add to a project or the library."""
    from rockforge.i18n import tr
    from rockforge.infrastructure import tone_collection

    for row in tone_collection.rows():
        if row["id"] == id:
            return {"tone": row["tone"], "song": row.get("song", ""),
                    "artist": row.get("artist", "")}
    raise HTTPException(404, tr(
        "tom não encontrado na coleção", "tone not found in the collection",
    ))


@router.post("/tone-collection/scan", status_code=202)
def scan_tone_collection(body: ToneCollectionScanIn) -> dict[str, Any]:
    """Read the tones of every ``.psarc`` under ``folder`` (or the folder stored
    last time) on a background thread; poll ``GET /tone-collection``. The folder
    is remembered. The archives are only read."""
    from rockforge import runtime_settings
    from rockforge.i18n import tr
    from rockforge.infrastructure import tone_collection

    raw = (body.folder or "").strip().strip('"')
    folder = Path(raw).expanduser() if raw else _tone_collection_folder()
    if folder is None:
        raise HTTPException(422, tr(
            "Indica a pasta dlc do Rocksmith.", "Give the Rocksmith dlc folder.",
        ))
    if not folder.is_dir():
        raise HTTPException(422, tr(
            f"A pasta não existe: {folder}", f"The folder does not exist: {folder}",
        ))
    runtime_settings.save({**runtime_settings.load(), "rocksmith_dlc_dir": str(folder)})
    if not tone_collection.start_scan(folder):
        raise HTTPException(409, tr(
            "Já está a decorrer uma leitura da pasta.", "A scan of the folder is already running.",
        ))
    return {"folder": str(folder), "status": _tone_collection_status()}


@router.get("/jobs/{job_id}/tones")
def get_tones(job_id: str) -> dict[str, Any]:
    """The job's current tone setup (full gear definitions, the base/extra tone
    keys, and the timed changes placed on the partitura). Backs the tone editor."""
    with api._session_factory() as session:
        job = api._job_or_404(session, job_id)
        params = job.params or {}
        names = params.get("tone_names")
        tones = params.get("tones")
        changes = params.get("tone_changes")
        per_track = params.get("arrangement_tones")
        return {
            "tone_base": params.get("tone_base"),
            "tone_names": list(names) if isinstance(names, list) else [],
            "tones": list(tones) if isinstance(tones, list) else [],
            "tone_changes": list(changes) if isinstance(changes, list) else [],
            # Tracks with their own setup; the rest use the song-level one above.
            "arrangement_tones": dict(per_track) if isinstance(per_track, dict) else {},
            # What a chart with no tone of its own is built with, by route.
            "standard": default_tone_dicts(),
        }

// A Rocksmith tone as a Web Audio signal chain — RockForge's own approximation.
//
// The game renders a tone with Wwise plugins and convolution cabinets; RockForge
// has none of that and copies none of it. This builds, from the tone's gear
// keys and knob values and the gear catalogue's knob ranges (GET
// /gear-catalogue), a chain of ordinary Web Audio nodes in the game's order —
// pre-amp pedals, amp, post-amp pedals, cabinet, racks — so a tone's drive, EQ,
// modulation, delay and reverb are heard, and two tones built differently sound
// different. A cabinet uses a real impulse response when the user gives one
// (their own file, never a game asset); else a filter shaped by its microphone
// and position. Still an approximation, said as such in the UI.
//
// planTone() is pure (tests/web/tone-chain.test.js runs it under Node);
// buildToneChain() turns a plan into nodes on any AudioContext.
(function (root) {
  'use strict';

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // ── reading knobs ──────────────────────────────────────────────────────────
  // A knob of `entry` (a catalogue gear: {key, knobs:[{key,name,unit,min,max,default}]})
  // whose name matches `re`, valued from the tone's own knobs or the default.
  function knob(entry, values, re) {
    for (const k of (entry && entry.knobs) || []) {
      if (!re.test(k.name || '')) continue;
      const raw = values && values[k.key] != null && isFinite(+values[k.key]) ? +values[k.key] : +k.default;
      const lo = +k.min, hi = +k.max;
      const norm = hi > lo ? clamp((raw - lo) / (hi - lo), 0, 1) : 0;
      return { value: raw, norm, unit: (k.unit || 'number').toLowerCase(), min: lo, max: hi, name: k.name };
    }
    return null;
  }
  const norm = (k, dflt) => (k ? k.norm : dflt);
  // A gain in dB: a knob in dB is taken as it is; 0-100 knobs centre on 50.
  function db(k, range) {
    if (!k) return 0;
    if (k.unit === 'db') return clamp(k.value, -24, 24);
    return (k.norm - 0.5) * 2 * range;
  }
  // A rate in Hz: an Hz knob as it is; a 0-100 knob mapped 0.1-8 Hz.
  function hz(k, lo = 0.1, hi = 8) {
    if (!k) return (lo + hi) / 4;
    if (k.unit === 'hz') return clamp(k.value, 0.05, 20);
    return lo * Math.pow(hi / lo, k.norm);
  }
  // A time in seconds: an ms knob as it is.
  function seconds(k, lo, hi) {
    if (!k) return (lo + hi) / 2;
    if (k.unit === 'ms') return clamp(k.value / 1000, 0.001, 2);
    return lo + (hi - lo) * k.norm;
  }
  // A frequency band named like "63hz", "1.1khz", "50HZ", "1.6KHZ".
  function bandFreq(name) {
    const m = /^\s*([\d.]+)\s*(k?)hz\s*$/i.exec(name || '');
    return m ? parseFloat(m[1]) * (m[2] ? 1000 : 1) : null;
  }

  // ── what each catalogue entry becomes ──────────────────────────────────────
  function graphicBands(entry, values) {
    const bands = [];
    for (const k of (entry && entry.knobs) || []) {
      const f = bandFreq(k.name);
      if (f == null) continue;
      const kk = knob(entry, values, new RegExp('^' + k.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'));
      bands.push({ freq: f, gain: db(kk, 12) });
    }
    return bands;
  }

  // A studio EQ: bands named Bass/Low-Mid/Mid/High-Mid/Treble with their own
  // "... Freq." knob (Hz or kHz).
  function studioBands(entry, values) {
    const names = [['Bass', 100], ['Low-Mid', 400], ['Mid', 1000], ['High-Mid', 2500], ['Treble', 6000]];
    const out = [];
    for (const [name, dflt] of names) {
      const g = knob(entry, values, new RegExp('^' + name + '$', 'i'));
      if (!g) continue;
      const f = knob(entry, values, new RegExp('^' + name + ' Freq', 'i'));
      const freq = f ? (f.unit === 'khz' ? f.value * 1000 : f.value) : dflt;
      out.push({ freq, gain: db(g, 12), type: name === 'Bass' ? 'lowshelf' : name === 'Treble' ? 'highshelf' : 'peaking' });
    }
    return out;
  }

  // A plain tone stack (Bass/Mid/Treble, maybe Presence), 0-100 or dB knobs.
  function toneStack(entry, values, range = 10) {
    const out = [];
    const b = knob(entry, values, /^bass$|^low$|^deep$/i);
    const m = knob(entry, values, /^mid$|^mid-?range$|^midrange$|^middle$/i);
    const t = knob(entry, values, /^treble$|^high$|^tone$/i);
    const p = knob(entry, values, /^presence$|^bright$/i);
    if (b) out.push({ type: 'lowshelf', freq: 120, gain: db(b, range) });
    if (m) out.push({ type: 'peaking', freq: 650, gain: db(m, range * 0.8), q: 0.8 });
    if (t) out.push({ type: 'highshelf', freq: 3200, gain: db(t, range) });
    if (p) out.push({ type: 'peaking', freq: 5000, gain: db(p, range * 0.6), q: 0.9 });
    return out;
  }

  // How hard an amp's gain drives it: a high-gain amp reaches heavy distortion,
  // a vintage one a crunch at most, a DI/preamp stays almost clean. The amps
  // are read by name only (RockForge knows nothing of how the game models them).
  const HIGH_GAIN = /HG\d|JVM|DSL100|Rockerverb|OR100|TinyTerror|CS100|CS120|CA100|AT120|GB100|MarshallJCM800/i;
  const VINTAGE = /Plexi|JTM45|Bluesbreaker|Gibson|Epiphone|TW2|TW4|BT15|BT30|EN30|AD50|JimmyBean|CA38|GB38|AT20/i;

  function ampStage(entry, values, key) {
    const gain = knob(entry, values, /^(gain|pre-?amp|volume 1|vol 1|drive|loudness 1)$/i);
    const master = knob(entry, values, /^(volume|master|loudness|vol 2|volume 2|loudness 2)$/i);
    let reach = 0.75;
    if (/^DI_Amp/i.test(key)) reach = 0.15;
    else if (/^Bass_Amp/i.test(key)) reach = 0.45;
    else if (HIGH_GAIN.test(key)) reach = 1.0;
    else if (VINTAGE.test(key)) reach = 0.6;
    const g = norm(gain, 0.5);
    const bands = graphicBands(entry, values);
    return {
      kind: 'amp',
      drive: clamp(Math.pow(g, 1.3) * reach, 0, 1),
      level: master ? 0.6 + master.norm * 0.6 : 1,
      eq: bands.length ? bands.map(b => ({ type: 'peaking', freq: b.freq, gain: b.gain, q: 1 })) : toneStack(entry, values, 10),
      bass: /^Bass_/i.test(key),
    };
  }

  function pedalStage(entry, values, key) {
    const cat = (entry && entry.category) || '';
    const mix = norm(knob(entry, values, /^mix$|^blend$|^balance$/i), 0.5);
    switch (cat) {
      case 'Distortion': {
        const gain = norm(knob(entry, values, /^gain$/i), 0.5);
        const tone = knob(entry, values, /^tone$/i);
        return {
          kind: 'drive', fuzz: /fuzz|buzz/i.test(key), drive: clamp(0.15 + gain * 0.85, 0, 1),
          toneNorm: tone ? tone.norm : 0.5, eq: tone ? [] : toneStack(entry, values, 9),
          blend: /blend/i.test(JSON.stringify((entry.knobs || []).map(k => k.name))) ? mix : 1,
        };
      }
      case 'Filter': {
        if (/wah/i.test(key)) {
          const auto = knob(entry, values, /^auto-?mode$/i);
          const pedal = knob(entry, values, /^pedal/i);
          return { kind: 'wah', auto: auto ? auto.value >= 0.5 : false, position: norm(pedal, 0.5),
                   rate: hz(knob(entry, values, /^speed$/i), 0.3, 4) };
        }
        if (/AutoFilter|BobFilter|SynthFilter/i.test(key)) {
          return { kind: 'autofilter', sensitivity: norm(knob(entry, values, /^sensitivity$/i), 0.5), mix };
        }
        if (/BitCruncher/i.test(key)) {
          return { kind: 'bitcrush', bits: (knob(entry, values, /^bit depth$/i) || { value: 6 }).value, mix };
        }
        if (/LoFiFilter/i.test(key)) {
          const hi = norm(knob(entry, values, /^hi cut$/i), 0.5), lo = norm(knob(entry, values, /^lo cut$/i), 0.5);
          return { kind: 'eq', bands: [{ type: 'lowpass', freq: 1200 + (1 - hi) * 8000, gain: 0 },
                                         { type: 'highpass', freq: 40 + lo * 600, gain: 0 }] };
        }
        if (/RangeBooster/i.test(key)) {
          return { kind: 'eq', bands: [{ type: 'highshelf', freq: 1500, gain: 3 + norm(knob(entry, values, /boost/i), 0.5) * 9 }] };
        }
        const g = graphicBands(entry, values);
        const s = studioBands(entry, values);
        return { kind: 'eq', bands: g.length ? g.map(b => ({ type: 'peaking', freq: b.freq, gain: b.gain, q: 1.2 }))
                                     : s.length ? s : toneStack(entry, values, 9) };
      }
      case 'Modulation': {
        const rate = hz(knob(entry, values, /^rate$|^speed$/i), 0.1, 6);
        const depth = norm(knob(entry, values, /^depth$/i), 0.5);
        if (/flang/i.test(key)) {
          return { kind: 'flanger', rate, depth, mix, feedback: norm(knob(entry, values, /^regen/i), 0.4) * 0.7 };
        }
        if (/phase|vibe|rotat/i.test(key)) return { kind: 'phaser', rate, depth, mix };
        if (/ringmod/i.test(key)) return { kind: 'ringmod', freq: 30 + depth * 400, mix };
        return { kind: 'chorus', rate, depth, mix };
      }
      case 'Tremolo': {
        const rate = hz(knob(entry, values, /^speed$|^rate$/i), 1, 12);
        if (/vibe/i.test(key) && !/trem/i.test(key)) return { kind: 'chorus', rate, depth: 0.5, mix: Math.max(mix, 0.85) };
        return { kind: 'tremolo', rate, depth: Math.max(0.2, mix) };
      }
      case 'Delay': {
        const time = knob(entry, values, /^time( left)?$/i);
        return { kind: 'delay', time: seconds(time, 0.05, 1.0), feedback: norm(knob(entry, values, /^feedback$/i), 0.35) * 0.85, mix };
      }
      case 'Reverb': {
        const t = knob(entry, values, /^time$|^decay$|^depth$/i);
        return { kind: 'reverb', decay: 0.6 + norm(t, 0.4) * 4.4, mix };
      }
      case 'Dynamics': {
        if (/NoiseGate/i.test(key)) return { kind: 'through', why: 'gate' };
        const thr = knob(entry, values, /^threshold$/i);
        const amount = thr ? 1 - thr.norm : norm(knob(entry, values, /^compression$|^limit$|^smash!?$/i), 0.5);
        return { kind: 'compressor', threshold: -8 - amount * 36, ratio: /Limiter/i.test(key) ? 20 : 2 + amount * 8 };
      }
      case 'Pitch':
        return { kind: 'through', why: 'pitch' };
      default:
        return { kind: 'through', why: 'unknown' };
    }
  }

  // A cabinet by its catalogue category ("Dynamic Cone", "Ribbon Off Axis", "PA").
  function cabinetStage(entry, key) {
    const cat = (entry && entry.category) || '';
    const bass = /^Bass_/i.test(key || '');
    const mic = /condenser/i.test(cat) ? 1.15 : /ribbon/i.test(cat) ? 0.78 : /tube/i.test(cat) ? 0.9 : 1.0;
    const pos = /off axis/i.test(cat) ? 0.62 : /edge/i.test(cat) ? 0.78 : 1.0;
    const pa = /^PA$/i.test(cat);
    return {
      kind: 'cabinet', key: key || '', bass, pa,
      lowpass: pa ? 12000 : (bass ? 3600 : 5200) * mic * pos,
      highpass: bass ? 35 : 75,
      body: { freq: bass ? 80 : 110, gain: pa ? 0 : 4 },
      presence: { freq: bass ? 1800 : 2600, gain: pa ? 0 : (pos - 0.8) * 10 },
    };
  }

  function findEntry(list, key) { return (list || []).find(g => g.key === key) || null; }

  // ── the game's own chain of a gear (GET /gear-model, read from the player's
  // installed game by gear_banks.py): its Wwise effects with their parameter
  // values, each knob moving parameters along the game's own curves. Decoded:
  // Guitar Distortion, Parametric EQ, Flanger (flangers, choruses, vibes),
  // Tremolo, Compressor, Peak Limiter, Stereo Delay, iZotope Trash Delay,
  // Matrix Reverb, RoomVerb, the Envelope that sweeps the wahs and
  // auto-filters, the Expander (noise gate), Harmonizer and Pitch Shifter. A
  // speaker/lo-fi box (McDSP FutzBox) or a missing effect is left out; a gear
  // with any other effect keeps the approximation above.
  const GEAR_IGNORED = new Set(['mcdsp_futzbox', 'missing']);
  const GEAR_DECODED = new Set(['guitar_distortion', 'parametric_eq', 'flanger', 'tremolo',
    'compressor', 'peak_limiter', 'stereo_delay', 'izotope_trash_delay', 'matrix_reverb', 'roomverb',
    'envelope', 'expander', 'harmonizer', 'pitch_shifter']);
  // The plugin parameter number each knob curve moves, per effect: read off
  // which knob drives which number in the game's banks (a Delay knob moving
  // number 0 from 5 to 35 ms, a Rate knob number 9 in Hz, …).
  const PARAM_IDS = {
    flanger: { 0: 'delay', 1: 'mix', 7: 'fback', 8: 'waveform', 9: 'freq', 10: 'depth', 16: 'output', 18: 'smooth', 19: 'pwm', 22: 'phase_spread' },
    tremolo: { 1: 'depth', 2: 'freq', 3: 'waveform', 4: 'smooth', 5: 'pwm', 9: 'output' },
    compressor: { 0: 'threshold', 1: 'ratio', 2: 'attack', 3: 'release', 4: 'output' },
    peak_limiter: { 0: 'threshold', 1: 'ratio', 2: 'attack', 3: 'release', 4: 'output' },
    stereo_delay: { 2: 'dry', 3: 'wet', 7: 'filter_freq', 10: 'left_time', 11: 'left_feedback', 12: 'left_crossfeed',
      14: 'right_time', 15: 'right_feedback', 16: 'right_crossfeed' },
    izotope_trash_delay: { 0: 'dry', 1: 'wet', 2: 'low_cut', 3: 'low_q', 4: 'high_cut', 5: 'high_q', 6: 'time', 7: 'feedback' },
    matrix_reverb: { 10: 'decay', 11: 'hf_ratio', 15: 'diffusion', 60: 'dry', 61: 'early', 62: 'late' },
    roomverb: { 0: 'decay', 1: 'hf_damping', 3: 'dry', 4: 'level' },
    expander: { 0: 'threshold', 1: 'ratio', 2: 'attack', 3: 'release', 4: 'output' },
    envelope: { 0: 'attack', 1: 'release', 6: 'hold' },
    pitch_shifter: { 3: 'dry', 4: 'wet', 5: 'delay', 6: 'pitch', 7: 'filter_type', 8: 'filter_gain', 9: 'filter_freq', 10: 'filter_q' },
  };
  // The Harmonizer's numbers for its first voice (the knobs only ever move
  // that one): gain, filter gain, frequency and Q read off the Tone/Body
  // knobs; pitch and type by their place between them.
  const HARMONIZER_VOICE = { 7: 'pitch', 8: 'gain', 9: 'filter_type', 10: 'filter_gain', 11: 'filter_freq', 12: 'filter_q' };
  const ENUM_PARAMS = new Set(['waveform', 'filter_type']);
  function evalCurve(points, x) {
    if (!points || !points.length) return 0;
    if (x <= points[0][0]) return points[0][1];
    for (let i = 0; i < points.length - 1; i++) {
      const [x0, y0, interp] = points[i], [x1, y1] = points[i + 1];
      if (x < x1) {
        if (interp === 9 || x1 === x0) return y0;  // constant up to (not at) the next point
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0);  // linear (the other shapes approximated)
      }
    }
    return points[points.length - 1][1];
  }
  // A curve's value in the parameter's own unit: dB curves keep bels, log
  // curves log10 of the frequency.
  function curveValue(c, x) {
    const y = evalCurve(c.points, x);
    return c.scaling === 2 ? 20 * y : c.scaling === 3 ? Math.pow(10, y) : y;
  }
  function knobValueOf(entry, values, knobKey) {
    if (values && values[knobKey] != null && isFinite(+values[knobKey])) return +values[knobKey];
    const k = ((entry && entry.knobs) || []).find(x => x.key === knobKey);
    return k ? +k.default : 0;
  }
  const BAND_FIELDS = ['type', 'gain', 'freq', 'q', 'on'];
  function setParam(kind, p, id, v) {
    if (kind === 'guitar_distortion') {
      if (id < 60) {
        const b = p.bands[Math.floor(id / 10)], f = BAND_FIELDS[id % 10];
        if (b && f) b[f] = f === 'on' ? v >= 0.5 : f === 'type' ? Math.round(v) : v;
      } else {
        const f = ['distortion', 'drive', 'tone', 'rectification', 'output', 'mix'][id - 60];
        if (f) p[f] = f === 'distortion' ? Math.round(v) : v;
      }
    } else if (kind === 'parametric_eq') {
      if (id < 15) {
        const b = p.bands[Math.floor(id / 5)], f = BAND_FIELDS[id % 5];
        if (b && f) b[f] = f === 'on' ? v >= 0.5 : f === 'type' ? Math.round(v) : v;
      } else if (id === 15) p.output = v;
    } else if (kind === 'harmonizer') {
      if (id === 3) p.dry = v;
      else if (id === 4) p.wet = v;
      else if (HARMONIZER_VOICE[id] && p.voices && p.voices[0]) {
        const f = HARMONIZER_VOICE[id];
        p.voices[0][f] = ENUM_PARAMS.has(f) ? Math.round(v) : v;
      }
    } else if (PARAM_IDS[kind]) {
      const f = PARAM_IDS[kind][id];
      if (f) p[f] = ENUM_PARAMS.has(f) ? Math.round(v) : v;
    }
  }
  function gearStage(model, entry, values) {
    const used = ((model && model.effects) || []).filter(e => !GEAR_IGNORED.has(e.kind));
    if (!used.length || used.some(e => !GEAR_DECODED.has(e.kind) || !e.params)) return null;
    return {
      kind: 'wwise',
      effects: used.map(e => {
        const p = JSON.parse(JSON.stringify(e.params));
        const follow = [];
        for (const c of e.curves || []) {
          if (c.follow != null) {
            // driven by an envelope of this gear: its place among the effects kept
            const env = model.effects[c.follow];
            const at = used.indexOf(env);
            if (at >= 0) follow.push({ env: at, param: c.param, scaling: c.scaling, points: c.points });
          } else setParam(e.kind, p, c.param, curveValue(c, knobValueOf(entry, values, c.knob)));
        }
        return follow.length ? { kind: e.kind, params: p, follow } : { kind: e.kind, params: p };
      }),
    };
  }

  // The tone's chain, in the game's order. `catalogue` is /gear-catalogue's
  // answer; `gears` (optional) the game's own chains from /gear-model.
  function planTone(tone, catalogue, gears) {
    const cat = catalogue || {};
    const effects = [...(cat.pedals || []), ...(cat.racks || [])];
    const stages = [];
    const add = (slot, g, make) => {
      if (!g || !g.key) return;
      const entry = make === 'amp' ? findEntry(cat.amps, g.key) : findEntry(effects, g.key);
      if (!entry) { stages.push({ slot, key: g.key, kind: 'through', why: 'not in the catalogue' }); return; }
      const fromGame = gears && gears[g.key] ? gearStage(gears[g.key], entry, g.knobs || {}) : null;
      const st = fromGame
        ? Object.assign(fromGame, { bass: /^Bass_/i.test(g.key) })
        : make === 'amp' ? ampStage(entry, g.knobs || {}, g.key) : pedalStage(entry, g.knobs || {}, g.key);
      stages.push(Object.assign({ slot, key: g.key }, st));
    };
    for (const g of (tone && tone.pre) || []) add('pre', g, 'pedal');
    add('amp', tone && tone.amp, 'amp');
    for (const g of (tone && tone.post) || []) add('post', g, 'pedal');
    const cabKey = tone && tone.cabinet && tone.cabinet.key;
    const cabinet = cabinetStage(findEntry(cat.cabinets, cabKey), cabKey);
    const racks = [];
    for (const g of (tone && tone.racks) || []) {
      const before = stages.length;
      add('rack', g, 'pedal');
      racks.push(...stages.splice(before));
    }
    const volume = tone && tone.volume != null && isFinite(+tone.volume) ? +tone.volume : null;
    return { stages, cabinet, racks, volume, bass: !!(tone && tone.amp && /^Bass_/i.test(tone.amp.key || '')) };
  }

  // ── curves ─────────────────────────────────────────────────────────────────
  // Soft clipping for an amp/overdrive, harder and asymmetric for a fuzz.
  function driveCurve(drive, fuzz, n = 2048) {
    const c = new Float32Array(n);
    const k = 1 + drive * (fuzz ? 60 : 30);
    const norm = Math.tanh(k);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      let y = Math.tanh(k * x) / norm;
      if (fuzz) y = x > 0 ? y : y * (0.75 + 0.25 * Math.exp(4 * x));
      c[i] = y;
    }
    return c;
  }
  // Linear up to 0.7, then bending smoothly to ±1 (never beyond).
  let _soft = null;
  function softClip(n = 2048) {
    if (_soft) return _soft;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
      const y = a <= 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3);
      c[i] = Math.sign(x) * y;
    }
    return (_soft = c);
  }
  function crushCurve(bits, n = 1024) {
    const steps = Math.pow(2, clamp(Math.round(bits), 2, 12));
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.round(x * steps / 2) / (steps / 2); }
    return c;
  }
  // A plate-like decaying noise impulse response (our own, generated here),
  // scaled to unit energy: at "wet 0 dB" it gives back the energy it takes,
  // the same rule the cabinets play by.
  function reverbIR(ctx, decay) {
    const sr = ctx.sampleRate, len = Math.floor(sr * Math.min(6, decay));
    const buf = ctx.createBuffer(2, Math.max(1, len), sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let seed = 12345 + ch * 777;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const w = (seed / 0x7fffffff) * 2 - 1;
        d[i] = w * Math.pow(1 - i / len, 2.2) * Math.exp(-3 * i / len);
      }
      let e = 0;
      for (let i = 0; i < len; i++) e += d[i] * d[i];
      const k = e > 0 ? 1 / Math.sqrt(e) : 1;
      for (let i = 0; i < len; i++) d[i] *= k;
    }
    return buf;
  }

  // ── nodes ──────────────────────────────────────────────────────────────────
  function filters(ctx, from, bands) {
    let node = from;
    for (const b of bands || []) {
      const f = ctx.createBiquadFilter();
      f.type = b.type || 'peaking';
      f.frequency.value = clamp(b.freq, 20, 20000);
      if (f.type !== 'lowpass' && f.type !== 'highpass') f.gain.value = b.gain || 0;
      f.Q.value = b.q || 0.7;
      node.connect(f);
      node = f;
    }
    return node;
  }
  function lfo(ctx, rate, amount, target, lfos) {
    const o = ctx.createOscillator(); o.frequency.value = rate;
    const g = ctx.createGain(); g.gain.value = amount;
    o.connect(g); g.connect(target); o.start();
    lfos.push(o);
    return o;
  }
  // dry/wet around a block: returns the stage output
  function wetDry(ctx, input, mix, buildWet) {
    const out = ctx.createGain();
    const dry = ctx.createGain(); dry.gain.value = 1 - mix * 0.7;
    const wet = ctx.createGain(); wet.gain.value = mix;
    input.connect(dry); dry.connect(out);
    const w = buildWet(input);
    w.connect(wet); wet.connect(out);
    return out;
  }

  // Wwise Guitar Distortion's filter types, and Parametric EQ's (read off the
  // values in the game's banks: frequencies and gains each type is used with).
  const GD_FILTERS = ['lowshelf', 'peaking', 'highshelf', 'lowpass', 'highpass', 'bandpass'];
  const PEQ_FILTERS = ['lowpass', 'highpass', 'bandpass', 'notch', 'lowshelf', 'highshelf', 'peaking'];
  // `targets` (optional) learns which AudioParam each band's gain/frequency/Q
  // is, under the effect's parameter number: base + band·stride + 1/2/3.
  function bandNodes(ctx, node, bands, types, targets, base = 0, stride = 0) {
    (bands || []).forEach((b, i) => {
      if (!b || !b.on) return;
      const type = types[b.type];
      if (!type) return;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = clamp(b.freq, 20, 20000);
      f.gain.value = clamp(b.gain || 0, -30, 30);
      f.Q.value = clamp(b.q || 0.7, 0.05, 30);
      node.connect(f);
      node = f;
      if (targets) {
        const id = base + i * stride;
        targets.set(id + 1, [f.gain, v => clamp(v, -30, 30)]);
        targets.set(id + 2, [f.frequency, v => clamp(v, 20, 20000)]);
        targets.set(id + 3, [f.Q, v => clamp(v, 0.05, 30)]);
      }
    });
    return node;
  }
  const dbToGain = db => Math.pow(10, (db || 0) / 20);
  // Our distortion for each of Guitar Distortion's types (1 overdrive, 2
  // heavy, 3 fuzz, 4 clip), driven by its drive (0-100 %).
  const _gdCurves = {};
  // A WaveShaper cuts its input at ±1 before its curve, and the game drives
  // its distortions with up to +12 dB in front of them: fed as it is, every
  // type turned into a hard clip of whatever passed ±1 (the "metallic"
  // square). The shaper is fed GD_HEADROOM times lower and its curve shapes
  // the real value, up to ±GD_HEADROOM (+18 dB).
  const GD_HEADROOM = 8;
  function gdCurve(type, drive) {
    const key = type + ':' + Math.round(drive);
    if (_gdCurves[key]) return _gdCurves[key];
    const n = 4096, c = new Float32Array(n), d = clamp(drive, 0, 100) / 100;
    for (let i = 0; i < n; i++) {
      const x = ((i / (n - 1)) * 2 - 1) * GD_HEADROOM;
      let y;
      if (type === 4) y = clamp(x * (1 + d * 30), -1, 1) * 0.9;
      else if (type === 3) { const k = 2 + d * 60; y = Math.tanh(k * x) / Math.tanh(k); if (x < 0) y *= 0.7 + 0.3 * Math.exp(4 * x); }
      else { const k = (type === 2 ? 3 : 1) + d * (type === 2 ? 40 : 20); y = Math.tanh(k * x) / Math.tanh(k); }
      c[i] = y;
    }
    return (_gdCurves[key] = c);
  }
  function guitarDistortionNodes(ctx, input, p, targets) {
    let node = bandNodes(ctx, input, p.bands.slice(0, 3), GD_FILTERS, targets, 0, 10);
    if (p.distortion > 0) {
      const ws = ctx.createWaveShaper(); ws.curve = gdCurve(p.distortion, p.drive); ws.oversample = '4x';
      const into = ctx.createGain(); into.gain.value = 1 / GD_HEADROOM;
      node.connect(into); into.connect(ws);
      let shaped = ws;
      if (p.rectification > 0) {  // full-wave rectification blended in
        const rect = ctx.createWaveShaper();
        const rc = new Float32Array(1024);
        for (let i = 0; i < 1024; i++) rc[i] = Math.abs((i / 1023) * 2 - 1) * 2 - 1;
        rect.curve = rc;
        const sum = ctx.createGain(), a = ctx.createGain(), r = ctx.createGain();
        a.gain.value = 1 - p.rectification / 100; r.gain.value = p.rectification / 100;
        ws.connect(a); ws.connect(rect); rect.connect(r); a.connect(sum); r.connect(sum);
        shaped = sum;
      }
      const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.Q.value = 0.7;
      tone.frequency.value = 800 * Math.pow(2, clamp(p.tone, 0, 100) / 100 * 4.3);
      shaped.connect(tone);
      const lvl = ctx.createGain(); lvl.gain.value = 1 / (1 + p.drive / 100 * 3);
      tone.connect(lvl);
      node = lvl;
    }
    node = bandNodes(ctx, node, p.bands.slice(3, 6), GD_FILTERS, targets, 30, 10);
    const out = ctx.createGain(); out.gain.value = dbToGain(clamp(p.output, -40, 30));
    node.connect(out);
    if (targets) targets.set(64, [out.gain, v => dbToGain(clamp(v, -40, 30))]);
    const mix = clamp(p.mix == null ? 100 : p.mix, 0, 100) / 100;
    if (mix >= 0.999) return out;
    const sum = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
    dry.gain.value = 1 - mix; wet.gain.value = mix;
    input.connect(dry); out.connect(wet); dry.connect(sum); wet.connect(sum);
    return sum;
  }
  function parametricEqNodes(ctx, input, p, targets) {
    const node = bandNodes(ctx, input, p.bands, PEQ_FILTERS, targets, 0, 5);
    const out = ctx.createGain(); out.gain.value = dbToGain(clamp(p.output, -40, 30));
    node.connect(out);
    if (targets) targets.set(15, [out.gain, v => dbToGain(clamp(v, -40, 30))]);
    return out;
  }

  // ── the time and level effects, built from the game's values (our own DSP) ─
  const num = (v, d) => (v == null || !isFinite(+v) ? d : +v);
  // An LFO of the game's waveforms (0 sine, 1 triangle, 2 square, 3 saw up,
  // 4 saw down) into `target`, swinging ±amount.
  function wwiseLfo(ctx, rate, waveform, amount, target, lfos) {
    const o = ctx.createOscillator();
    o.type = ['sine', 'triangle', 'square', 'sawtooth', 'sawtooth'][waveform] || 'sine';
    o.frequency.value = clamp(num(rate, 1), 0.01, 40);
    const g = ctx.createGain(); g.gain.value = waveform === 4 ? -amount : amount;
    o.connect(g); g.connect(target); o.start();
    lfos.push(o);
    return o;
  }
  function mixNodes(ctx, input, wet, dryGain, wetGain) {
    const out = ctx.createGain();
    const d = ctx.createGain(); d.gain.value = dryGain;
    const w = ctx.createGain(); w.gain.value = wetGain;
    input.connect(d); d.connect(out); wet.connect(w); w.connect(out);
    return out;
  }
  // Flanger/chorus/vibe: a modulated delay line with feedback; the "wet" path
  // is dry·x + feed-forward·delayed, blended with the input by the wet/dry mix.
  const MAX_PITCH_SWING = 0.03;
  function flangerNodes(ctx, input, p, lfos, targets) {
    const delay = clamp(num(p.delay, 5), 0.1, 100) / 1000;
    const depth = clamp(num(p.depth, 50), 0, 100) / 100;
    // The game's depth is a share of the delay time: fine on a flanger's 1 ms
    // or a chorus's 12 ms, but on a modulated delay of 360 ms it swung ±133 ms,
    // the pitch wobbling by ±40 % (Mod Delay, a user's "não é natural").
    // A delay line swept by ±A at f Hz bends the pitch by up to 2πfA; that is
    // held to MAX_PITCH_SWING (±3 %, about half a semitone).
    const rate = clamp(num(p.freq, 1), 0.01, 40);
    const swing = Math.min(delay * depth, delay - 0.00005, MAX_PITCH_SWING / (2 * Math.PI * rate));
    const d = ctx.createDelay(0.25); d.delayTime.value = delay;
    const osc = wwiseLfo(ctx, p.freq, p.waveform, Math.max(0, swing), d.delayTime, lfos);
    if (targets) targets.set(9, [osc.frequency, v => clamp(v, 0.01, 40)]);
    input.connect(d);
    const fb = ctx.createGain(); fb.gain.value = clamp(num(p.fback, 0), -0.95, 0.95);
    d.connect(fb); fb.connect(d);
    const wet = ctx.createGain();
    const dry = ctx.createGain(); dry.gain.value = clamp(num(p.dry, 0), -1, 1);
    const ff = ctx.createGain(); ff.gain.value = clamp(num(p.ffwd, 1), -1, 1);
    input.connect(dry); dry.connect(wet); d.connect(ff); ff.connect(wet);
    const mix = clamp(num(p.mix, 100), 0, 100) / 100;
    const out = mixNodes(ctx, input, wet, 1 - mix, mix);
    const lvl = ctx.createGain(); lvl.gain.value = dbToGain(clamp(num(p.output, 0), -40, 24));
    out.connect(lvl);
    return lvl;
  }
  function tremoloNodes(ctx, input, p, lfos, targets) {
    const depth = clamp(num(p.depth, 100), 0, 100) / 100;
    const g = ctx.createGain(); g.gain.value = 1 - depth / 2;
    const osc = wwiseLfo(ctx, p.freq, p.waveform, depth / 2, g.gain, lfos);
    if (targets) targets.set(2, [osc.frequency, v => clamp(v, 0.01, 40)]);
    input.connect(g);
    const lvl = ctx.createGain(); lvl.gain.value = dbToGain(clamp(num(p.output, 0), -40, 24));
    g.connect(lvl);
    return lvl;
  }
  function compressorNodes(ctx, input, p) {
    const c = ctx.createDynamicsCompressor();
    c.threshold.value = clamp(num(p.threshold, -20), -100, 0);
    c.ratio.value = clamp(num(p.ratio, 4), 1, 20);
    c.attack.value = clamp(num(p.attack, 0.01), 0, 1);
    c.release.value = clamp(num(p.release, 0.2), 0, 1);
    if (c.knee) c.knee.value = 0;  // Wwise's compressor and limiter have no soft knee
    input.connect(c);
    // Web Audio's compressor adds a makeup gain of its own (the spec: 0.6 of
    // what the curve takes off a full-scale signal); Wwise's has none — its
    // output gain, from the game, is the makeup. Take it back out.
    const makeup = 0.6 * -c.threshold.value * (1 - 1 / c.ratio.value);
    const lvl = ctx.createGain(); lvl.gain.value = dbToGain(clamp(num(p.output, 0), -40, 30) - makeup);
    c.connect(lvl);
    return lvl;
  }
  // Two delay lines (left, right) fed by the same signal, each feeding back
  // into itself and across into the other; heard summed, since the preview
  // is mono. The filter's types are read as Guitar Distortion's with 0 =
  // none (an assumption: only 0 and 2 occur, 2 with a cut in dB).
  const SD_FILTERS = [null, 'lowshelf', 'peaking', 'highshelf', 'lowpass', 'highpass', 'bandpass'];
  function stereoDelayNodes(ctx, input, p) {
    const side = (t) => { const d = ctx.createDelay(2.1); d.delayTime.value = clamp(num(t, 0.25), 0.001, 2); return d; };
    const L = side(p.left_time), R = side(p.right_time);
    input.connect(L); input.connect(R);
    const loop = (from, to, dbv) => { const g = ctx.createGain(); g.gain.value = Math.min(0.95, dbToGain(num(dbv, -96))); from.connect(g); g.connect(to); };
    loop(L, L, p.left_feedback); loop(R, R, p.right_feedback);
    loop(L, R, p.left_crossfeed); loop(R, L, p.right_crossfeed);
    const sum = ctx.createGain(); sum.gain.value = 0.5;
    L.connect(sum); R.connect(sum);
    let wet = sum;
    const type = SD_FILTERS[p.filter_type];
    if (type) wet = bandNodes(ctx, sum, [{ on: true, type: 0, gain: num(p.filter_gain, 0), freq: num(p.filter_freq, 1000), q: num(p.filter_q, 0.7) }], [type]);
    return mixNodes(ctx, input, wet, dbToGain(clamp(num(p.dry, 0), -96, 12)), dbToGain(clamp(num(p.wet, 0), -96, 12)));
  }
  // A tape-style delay: the repeats pass a low cut and a high cut on every
  // trip round the loop; dry and wet in %.
  function trashDelayNodes(ctx, input, p) {
    const d = ctx.createDelay(2.1); d.delayTime.value = clamp(num(p.time, 300), 1, 2000) / 1000;
    const lo = ctx.createBiquadFilter(); lo.type = 'highpass';
    lo.frequency.value = clamp(num(p.low_cut, 80), 20, 20000); lo.Q.value = clamp(num(p.low_q, 0.7), 0.1, 10);
    const hi = ctx.createBiquadFilter(); hi.type = 'lowpass';
    hi.frequency.value = clamp(num(p.high_cut, 8000), 20, 20000); hi.Q.value = clamp(num(p.high_q, 0.7), 0.1, 10);
    const fb = ctx.createGain(); fb.gain.value = clamp(num(p.feedback, 30) / 100, 0, 0.95);
    input.connect(d); d.connect(lo); lo.connect(hi); hi.connect(fb); fb.connect(d);
    return mixNodes(ctx, input, hi, clamp(num(p.dry, 100), 0, 200) / 100, clamp(num(p.wet, 50), 0, 200) / 100);
  }
  // A reverb of our own (a decaying noise tail) at the game's decay time,
  // darkened by its high-frequency ratio/damping, at the game's levels.
  function reverbNodes(ctx, input, decay, darken, dryDb, wetDb) {
    const c = ctx.createConvolver(); c.normalize = false; c.buffer = reverbIR(ctx, clamp(num(decay, 2), 0.1, 6));
    input.connect(c);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = clamp(14000 / Math.max(0.5, num(darken, 1)), 800, 16000); lp.Q.value = 0.5;
    c.connect(lp);
    return mixNodes(ctx, input, lp, dbToGain(clamp(dryDb, -96, 12)), dbToGain(clamp(wetDb, -96, 12)));
  }
  const dbSum = (...dbs) => 10 * Math.log10(dbs.reduce((a, v) => a + Math.pow(10, v / 10), 0) || 1e-10);
  function matrixReverbNodes(ctx, input, p) {
    return reverbNodes(ctx, input, p.decay, p.hf_ratio, num(p.dry, 0), dbSum(num(p.early, -20), num(p.late, -20)));
  }
  function roomverbNodes(ctx, input, p) {
    return reverbNodes(ctx, input, p.decay, p.hf_damping, num(p.dry, 0), num(p.level, -18));
  }
  // ── following the level (the game's Envelope), and what it drives ───────────
  // The input's level: rectified, then smoothed over the release time.
  let _absCurve = null;
  function follower(ctx, input, p) {
    if (!_absCurve) {
      _absCurve = new Float32Array(1025);
      for (let i = 0; i < 1025; i++) _absCurve[i] = Math.abs(i / 512 - 1);
    }
    const rect = ctx.createWaveShaper(); rect.curve = _absCurve;
    const tau = Math.max(0.005, num(p && p.release, 0.1));
    const lp1 = ctx.createBiquadFilter(); lp1.type = 'lowpass'; lp1.Q.value = 0.5;
    lp1.frequency.value = clamp(1 / (2 * Math.PI * tau), 0.5, 200);
    const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.Q.value = 0.5;
    lp2.frequency.value = lp1.frequency.value;
    input.connect(rect); rect.connect(lp1); lp1.connect(lp2);
    return lp2;
  }
  // A level (0…1, from `follower`) turned into a parameter's value by
  // `valueAt(dB)`, written into `param` (whose own value is then 0).
  function levelMap(ctx, level, param, valueAt) {
    const n = 2049, c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.abs(i / ((n - 1) / 2) - 1);
      c[i] = valueAt(20 * Math.log10(Math.max(a, 1e-5)));
    }
    const ws = ctx.createWaveShaper(); ws.curve = c;
    param.value = 0;
    level.connect(ws); ws.connect(param);
    return ws;
  }
  // The noise gate (Wwise Expander): below the threshold the level is pushed
  // down `ratio` times further, as the game's knob curves set it.
  function expanderNodes(ctx, input, p) {
    const th = clamp(num(p.threshold, -40), -96, 0), ratio = clamp(num(p.ratio, 4), 1, 100);
    const g = ctx.createGain();
    levelMap(ctx, follower(ctx, input, p), g.gain, db => (db >= th ? 1 : dbToGain(Math.max(-96, (db - th) * (ratio - 1)))));
    input.connect(g);
    const lvl = ctx.createGain(); lvl.gain.value = dbToGain(clamp(num(p.output, 0), -40, 24));
    g.connect(lvl);
    return lvl;
  }
  // A pitch shifter of our own: two delay lines swept by a ramp (a delay that
  // grows or shrinks at a steady rate plays the sound lower or higher), each
  // faded in and out by a window so the jump back is never heard. The ramps
  // and windows are looped buffers written sample by sample — a ramp built
  // from harmonics wobbles in slope, and the slope IS the pitch (an octave up
  // came out at 455 Hz instead of 440) — one period long, the window `window`
  // seconds adjusted so a period is a whole number of samples; every source
  // starts at the same instant, so they stay in step.
  function pitchShift(ctx, input, cents, window, lfos) {
    const r = Math.pow(2, clamp(num(cents, 0), -2400, 2400) / 1200);
    if (Math.abs(r - 1) < 1e-3) return input;
    const sr = ctx.sampleRate;
    const n = Math.max(16, Math.round(sr * clamp(num(window, 0.05), 0.02, 0.2) / Math.abs(r - 1)));
    const W = Math.abs(r - 1) * n / sr;   // the delay's whole sweep, in seconds
    const out = ctx.createGain();
    const t0 = ctx.currentTime;
    for (let k = 0; k < 2; k++) {
      const ramp = ctx.createBuffer(1, n, sr), win = ctx.createBuffer(1, n, sr);
      const rd = ramp.getChannelData(0), wd = win.getChannelData(0);
      for (let i = 0; i < n; i++) {
        const ph = (i / n + k / 2) % 1;           // the second line half a period on
        rd[i] = W * (r > 1 ? 1 - ph : ph);        // shrinking: higher; growing: lower
        wd[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * ph);  // zero where the ramp jumps back
      }
      const d = ctx.createDelay(0.25); d.delayTime.value = 0;
      const g = ctx.createGain(); g.gain.value = 0;
      for (const [buf, param] of [[ramp, d.delayTime], [win, g.gain]]) {
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        src.connect(param); src.start(t0);
        lfos.push(src);
      }
      input.connect(d); d.connect(g); g.connect(out);
    }
    return out;
  }
  // The filter of a pitch voice, with the types read off the game's values
  // (0 none, 1 low shelf, 2 peaking, 3 high shelf, 4 low-pass, 5 high-pass,
  // 6 band-pass — the Stereo Delay's list).
  function voiceFilter(ctx, node, v) {
    const type = SD_FILTERS[v.filter_type];
    if (!type) return node;
    return bandNodes(ctx, node, [{ on: true, type: 0, gain: num(v.filter_gain, 0), freq: num(v.filter_freq, 1000), q: num(v.filter_q, 0.7) }], [type]);
  }
  function harmonizerNodes(ctx, input, p, lfos) {
    const wet = ctx.createGain();
    const window = num(p.window, 2048) / 48000;
    for (const v of p.voices || []) {
      if (!v || !v.on) continue;
      const g = ctx.createGain(); g.gain.value = dbToGain(clamp(num(v.gain, 0), -96, 24));
      voiceFilter(ctx, pitchShift(ctx, input, v.pitch, window, lfos), v).connect(g);
      g.connect(wet);
    }
    return mixNodes(ctx, input, wet, dbToGain(clamp(num(p.dry, 0), -96, 12)), dbToGain(clamp(num(p.wet, 0), -96, 12)));
  }
  function pitchShifterNodes(ctx, input, p, lfos) {
    const voice = voiceFilter(ctx, pitchShift(ctx, input, p.pitch, num(p.delay, 50) / 1000, lfos), p);
    return mixNodes(ctx, input, voice, dbToGain(clamp(num(p.dry, 0), -96, 12)), dbToGain(clamp(num(p.wet, 0), -96, 12)));
  }

  const WWISE_NODES = {
    guitar_distortion: (ctx, n, p, lfos, targets) => guitarDistortionNodes(ctx, n, p, targets),
    parametric_eq: (ctx, n, p, lfos, targets) => parametricEqNodes(ctx, n, p, targets),
    flanger: flangerNodes,
    tremolo: tremoloNodes,
    compressor: compressorNodes,
    peak_limiter: compressorNodes,
    stereo_delay: stereoDelayNodes,
    izotope_trash_delay: trashDelayNodes,
    matrix_reverb: matrixReverbNodes,
    roomverb: roomverbNodes,
    expander: expanderNodes,
    harmonizer: harmonizerNodes,
    pitch_shifter: pitchShifterNodes,
  };

  function stageNodes(ctx, input, st, lfos) {
    switch (st.kind) {
      case 'wwise': {
        let node = input;
        const levels = [];
        st.effects.forEach((e, i) => {
          // an envelope only listens: the sound goes on unchanged
          if (e.kind === 'envelope') { levels[i] = { level: follower(ctx, node, e.params), p: e.params }; return; }
          const make = WWISE_NODES[e.kind];
          if (!make) return;
          const targets = new Map();
          node = make(ctx, node, e.params, lfos, targets);
          for (const f of e.follow || []) {
            const target = targets.get(f.param), env = levels[f.env];
            if (target && env) levelMap(ctx, env.level, target[0], db => target[1](curveValue(f, db)));
          }
        });
        return node;
      }
      case 'amp':
      case 'drive': {
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = st.bass ? 30 : 70;
        input.connect(hp);
        const pre = ctx.createGain(); pre.gain.value = 1 + st.drive * (st.kind === 'amp' ? 14 : 20);
        hp.connect(pre);
        const ws = ctx.createWaveShaper(); ws.curve = driveCurve(st.drive, !!st.fuzz); ws.oversample = '4x';
        pre.connect(ws);
        let node = ws;
        if (st.kind === 'drive') {
          const tone = ctx.createBiquadFilter(); tone.type = 'lowpass';
          tone.frequency.value = 1200 + (st.toneNorm == null ? 0.5 : st.toneNorm) * 6800; tone.Q.value = 0.7;
          node.connect(tone); node = tone;
        }
        node = filters(ctx, node, st.eq);
        const lvl = ctx.createGain();
        // distortion squashes the peaks up to full scale: bring it back down so
        // a clean and a high-gain tone play about as loud (measured in a browser)
        lvl.gain.value = (st.level || 1) / (1 + st.drive * 4);
        node.connect(lvl);
        if (st.blend != null && st.blend < 1) {
          const out = ctx.createGain();
          const dry = ctx.createGain(); dry.gain.value = 1 - st.blend;
          input.connect(dry); dry.connect(out);
          const wet = ctx.createGain(); wet.gain.value = st.blend;
          lvl.connect(wet); wet.connect(out);
          return out;
        }
        return lvl;
      }
      case 'eq':
        return filters(ctx, input, st.bands);
      case 'wah': {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 4;
        bp.frequency.value = 400 + st.position * 1800;
        if (st.auto) lfo(ctx, st.rate, 700, bp.frequency, lfos);
        input.connect(bp);
        const g = ctx.createGain(); g.gain.value = 2.2;
        bp.connect(g);
        return wetDry(ctx, input, 0.85, () => g);
      }
      case 'autofilter':
        return wetDry(ctx, input, st.mix, inp => {
          const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
          f.frequency.value = 500 + st.sensitivity * 1500;
          lfo(ctx, 2, 400 + st.sensitivity * 900, f.frequency, lfos);
          inp.connect(f); return f;
        });
      case 'bitcrush':
        return wetDry(ctx, input, st.mix, inp => {
          const ws = ctx.createWaveShaper(); ws.curve = crushCurve(st.bits); inp.connect(ws); return ws;
        });
      case 'chorus':
      case 'flanger':
        return wetDry(ctx, input, st.mix, inp => {
          const d = ctx.createDelay(0.05);
          const base = st.kind === 'flanger' ? 0.002 : 0.016;
          d.delayTime.value = base;
          lfo(ctx, st.rate, (st.kind === 'flanger' ? 0.0018 : 0.006) * (0.2 + st.depth), d.delayTime, lfos);
          inp.connect(d);
          if (st.feedback) { const fb = ctx.createGain(); fb.gain.value = st.feedback; d.connect(fb); fb.connect(d); }
          return d;
        });
      case 'phaser':
        return wetDry(ctx, input, Math.max(0.5, st.mix), inp => {
          let node = inp;
          for (let i = 0; i < 4; i++) {
            const ap = ctx.createBiquadFilter(); ap.type = 'allpass'; ap.frequency.value = 600 + i * 300; ap.Q.value = 0.6;
            lfo(ctx, st.rate, 300 + st.depth * 500, ap.frequency, lfos);
            node.connect(ap); node = ap;
          }
          return node;
        });
      case 'ringmod':
        return wetDry(ctx, input, st.mix, inp => {
          const g = ctx.createGain(); g.gain.value = 0;
          lfo(ctx, st.freq, 1, g.gain, lfos);
          inp.connect(g); return g;
        });
      case 'tremolo': {
        const g = ctx.createGain(); g.gain.value = 1 - st.depth / 2;
        lfo(ctx, st.rate, st.depth / 2, g.gain, lfos);
        input.connect(g);
        return g;
      }
      case 'delay':
        return wetDry(ctx, input, st.mix, inp => {
          const d = ctx.createDelay(2.1); d.delayTime.value = st.time;
          const fb = ctx.createGain(); fb.gain.value = st.feedback;
          const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 4500;
          inp.connect(d); d.connect(tone); tone.connect(fb); fb.connect(d);
          return tone;
        });
      case 'reverb':
        return wetDry(ctx, input, st.mix, inp => {
          const c = ctx.createConvolver(); c.buffer = reverbIR(ctx, st.decay); inp.connect(c); return c;
        });
      case 'compressor': {
        const c = ctx.createDynamicsCompressor();
        c.threshold.value = st.threshold; c.ratio.value = st.ratio; c.attack.value = 0.005; c.release.value = 0.15;
        input.connect(c);
        const g = ctx.createGain(); g.gain.value = 1 + (st.ratio - 1) * 0.05;
        c.connect(g);
        return g;
      }
      default:
        return input;  // through: not modelled (pitch shifters, a noise gate)
    }
  }

  function cabinetNodes(ctx, input, cab, ir) {
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = cab.highpass;
    input.connect(hp);
    if (ir) {
      // Our own level, not the API's normalisation (which left a cabinet ~20 dB
      // down): unit energy keeps a broadband guitar about as loud as before.
      const c = ctx.createConvolver(); c.normalize = false; c.buffer = ir;
      let energy = 0;
      for (let ch = 0; ch < (ir.numberOfChannels || 0); ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < d.length; i++) energy += d[i] * d[i];
      }
      const g = ctx.createGain();
      // a cabinet of the game: its microphone's level against the others (±a few dB)
      const level = isFinite(ir.rfLevelDb) ? dbToGain(clamp(ir.rfLevelDb, -12, 12)) : 1;
      g.gain.value = (energy > 0 ? 1 / Math.sqrt(energy / Math.max(1, ir.numberOfChannels || 1)) : 1) * level;
      hp.connect(c); c.connect(g);
      return g;
    }
    return filters(ctx, hp, [
      { type: 'peaking', freq: cab.body.freq, gain: cab.body.gain, q: 0.7 },
      { type: 'peaking', freq: cab.presence.freq, gain: cab.presence.gain, q: 1 },
      { type: 'lowpass', freq: cab.lowpass, q: 0.7 },
      { type: 'lowpass', freq: cab.lowpass * 1.4, q: 0.5 },
    ]);
  }

  // The plan as connected nodes: {input, output, stop()}. `ir` is an AudioBuffer
  // (the user's impulse response for this cabinet) or null. The output passes a
  // gentle limiter so a loud tone cannot clip the speakers.
  // A chain read from the game is played the way the game plays it: a guitar
  // through the game's cable arrives far quieter than the preview's notes, and
  // the game's gear is set for that level (an amp's +12 dB before its
  // distortion, +9 dB after) with the tone's Volume (about −18 dB) taking it
  // back down at the end. Fed our notes as they are, every amp clipped them
  // square and the output limiter worked on every sample. So: the notes go in
  // GUITAR_LEVEL_DB lower, and the level comes back only after all the
  // distortion. How loud the result is: `plan.levelDb` when the caller
  // measured the tone (`toneLevelDb`: every tone brought to one loudness, then
  // its Volume's difference from the usual 18 on top — the game's own clean
  // and distorted gear differ by 20-25 dB on our notes, and how a guitar
  // through the game's cable sits between them is not known here); before
  // that, a fixed estimate. The tone's Volume is DLC Builder's scale, stored
  // negated: −18 shows as 18 and "higher is louder" (−16.4 plays quieter than
  // −18.6).
  const GUITAR_LEVEL_DB = -12;
  const PREVIEW_MAKEUP_DB = -6;
  const TONE_VOLUME_DEFAULT_DB = -18;
  // How much louder than a tone at the usual Volume (18) a tone plays, in dB.
  function volumeStepDb(volume) {
    return volume == null || !isFinite(+volume) ? 0 : -clamp(+volume, -40, 0) + TONE_VOLUME_DEFAULT_DB;
  }
  // The level (dB, before the output limiter) that brings a tone to
  // PREVIEW_LOUDNESS_DB RMS plus its Volume's step, from `measuredDb`: its RMS
  // on the standard phrase when built with `plan.levelDb = MEASURE_LEVEL_DB`
  // (low enough that the limiter never acts, so the rest is a plain gain).
  const PREVIEW_LOUDNESS_DB = -21;
  const MEASURE_LEVEL_DB = -40;
  function toneLevelDb(measuredDb, volume) {
    if (!isFinite(measuredDb)) return null;
    return clamp(PREVIEW_LOUDNESS_DB + volumeStepDb(volume) - (measuredDb - MEASURE_LEVEL_DB), -60, 40);
  }
  function buildToneChain(ctx, plan, ir = null) {
    const lfos = [];
    const input = ctx.createGain();
    let node = input;
    const fromGame = [...plan.stages, ...plan.racks].some(st => st.kind === 'wwise');
    if (fromGame) {
      const trim = ctx.createGain(); trim.gain.value = dbToGain(GUITAR_LEVEL_DB);
      node.connect(trim); node = trim;
    }
    for (const st of plan.stages) node = stageNodes(ctx, node, st, lfos);
    node = cabinetNodes(ctx, node, plan.cabinet, ir);
    for (const st of plan.racks) node = stageNodes(ctx, node, st, lfos);
    if (!fromGame && plan.levelDb != null) {
      const lvl = ctx.createGain(); lvl.gain.value = dbToGain(plan.levelDb);
      node.connect(lvl); node = lvl;
    }
    if (fromGame) {
      const vol = plan.volume;
      const back = ctx.createGain();
      back.gain.value = dbToGain(plan.levelDb != null ? plan.levelDb
        : volumeStepDb(vol) + TONE_VOLUME_DEFAULT_DB - GUITAR_LEVEL_DB + PREVIEW_MAKEUP_DB);
      node.connect(back); node = back;
    }
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.ratio.value = 12; limiter.attack.value = 0.001; limiter.release.value = 0.12;
    node.connect(limiter);
    // the compressor lets a transient through: a soft clip after it keeps the
    // output within ±1 whatever the tone
    const safety = ctx.createWaveShaper(); safety.curve = softClip(); safety.oversample = '4x';
    limiter.connect(safety);
    const output = ctx.createGain(); output.gain.value = 0.9;
    safety.connect(output);
    return {
      input, output,
      stop() { for (const o of lfos) { try { o.stop(); } catch (e) { /* already stopped */ } } },
    };
  }

  // A tone's overall character, for the cards' Limpo/Crunch/Distorção label:
  // the strongest drive in the chain.
  function planDrive(plan) {
    let d = 0;
    for (const st of plan.stages) {
      if (st.kind === 'amp' || st.kind === 'drive') d = Math.max(d, st.drive);
      if (st.kind === 'wwise') for (const e of st.effects) if (e.params.distortion > 0) d = Math.max(d, e.params.drive / 100);
    }
    return d;
  }

  const api = { planTone, buildToneChain, planDrive, driveCurve, bandFreq, knob, evalCurve, curveValue,
    toneLevelDb, volumeStepDb, MEASURE_LEVEL_DB };
  root.ToneChain = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

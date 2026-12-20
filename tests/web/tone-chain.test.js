// The tone chain (web/tone-chain.js): a Rocksmith tone planned from its gear's
// knobs, with the real gear catalogue, and built on a fake AudioContext.
// Run with `npm test`.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const C = require('../../web/tone-chain.js');

// The catalogue as GET /gear-catalogue answers it (gear_catalogue.catalogue_for_ui).
function catalogue() {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/rockforge/infrastructure/packaging/gear/tone_gear_data.json'), 'utf8'));
  const out = { amps: [], cabinets: [], pedals: [], racks: [] };
  const slot = { Amps: 'amps', Cabinets: 'cabinets', Pedals: 'pedals', Racks: 'racks' };
  for (const g of raw) {
    out[slot[g.Type]].push({
      key: g.Key, name: g.Name, category: g.Category,
      knobs: (g.Knobs || []).map(k => ({ key: k.Key, name: k.Name, unit: k.UnitType || 'number',
        min: k.MinValue ?? 0, max: k.MaxValue ?? 100, step: k.ValueStep ?? 1, default: k.DefaultValue ?? 0 })),
    });
  }
  return out;
}
const CAT = catalogue();
const tone = (o) => Object.assign({ amp: { key: 'Amp_MarshallJCM800', knobs: {} }, cabinet: { key: 'Cab_Marshall1960a_57_Cone', knobs: {} }, pre: [], post: [], racks: [] }, o);

test('the chain follows the game\'s order: pre pedals, amp, post pedals, cabinet, racks', () => {
  const p = C.planTone(tone({
    pre: [{ key: 'Pedal_Distortion', knobs: {} }, null],
    post: [{ key: 'Pedal_AnalogueDelay', knobs: {} }],
    racks: [{ key: 'Rack_StudioVerb', knobs: {} }],
  }), CAT);
  assert.deepEqual(p.stages.map(s => [s.slot, s.kind]), [['pre', 'drive'], ['amp', 'amp'], ['post', 'delay']]);
  assert.deepEqual(p.racks.map(s => [s.slot, s.kind]), [['rack', 'reverb']]);
  assert.equal(p.cabinet.kind, 'cabinet');
});

test('an amp\'s own gain knob sets how hard it drives, and a high-gain amp goes further than a vintage one', () => {
  const at = (key, gain) => C.planTone(tone({ amp: { key, knobs: { [`${key}_Gain`]: gain } } }), CAT).stages[0].drive;
  assert.ok(at('Amp_MarshallJCM800', 90) > at('Amp_MarshallJCM800', 20));
  const vintage = CAT.amps.find(a => a.key === 'Amp_MarshallPlexi');
  const gainKey = vintage.knobs.find(k => /gain|pre/i.test(k.name));
  if (gainKey) {
    const plexi = C.planTone(tone({ amp: { key: 'Amp_MarshallPlexi', knobs: { [gainKey.key]: gainKey.max } } }), CAT).stages[0].drive;
    assert.ok(at('Amp_MarshallJCM800', 100) > plexi);
  }
  // a knob the tone does not set takes the catalogue's default
  const jcm = CAT.amps.find(a => a.key === 'Amp_MarshallJCM800');
  const dflt = jcm.knobs.find(k => k.key === 'Amp_MarshallJCM800_Gain').default;
  assert.equal(at('Amp_MarshallJCM800', dflt), C.planTone(tone(), CAT).stages[0].drive);
});

test('each pedal reads its own knobs in their units', () => {
  const one = (key, knobs) => C.planTone(tone({ post: [{ key, knobs }] }), CAT).stages[1];
  const delay = one('Pedal_AnalogueDelay', { Pedal_AnalogueDelay_Time: 375 });
  assert.equal(delay.kind, 'delay');
  assert.ok(Math.abs(delay.time - 0.375) < 1e-9);
  const chorus = one('Pedal_Chorus', { Pedal_Chorus_Rate: 2.5 });
  assert.equal(chorus.kind, 'chorus');
  assert.equal(chorus.rate, 2.5);
  const eq = one('Pedal_EQ5', { Pedal_EQ5_63hz: 6 });
  assert.equal(eq.kind, 'eq');
  assert.deepEqual(eq.bands.map(b => b.freq), [63, 250, 750, 2200, 5700]);
  const wah = one('Pedal_USWah', {});
  assert.equal(wah.kind, 'wah');
  const verbShort = one('Pedal_SpringReverb', {}).decay;
  assert.ok(verbShort > 0.5 && verbShort < 5.1);
  assert.equal(one('Pedal_Phaser', {}).kind, 'phaser');
  assert.equal(one('Pedal_Tremolo', {}).kind, 'tremolo');
  assert.equal(one('Pedal_Compression', {}).kind, 'compressor');
  assert.equal(one('Pedal_OctaveUp', {}).kind, 'through');  // not modelled, said so
  assert.ok(C.planTone(tone({ pre: [{ key: 'Pedal_FuzzWasHe', knobs: {} }] }), CAT).stages[0].fuzz);
});

test('a cabinet is darker off axis than on the cone, and a bass cabinet darker still', () => {
  const cab = key => C.planTone(tone({ cabinet: { key, knobs: {} } }), CAT).cabinet;
  const cone = CAT.cabinets.find(c => c.category === 'Dynamic Cone' && !/^Bass_/.test(c.key)).key;
  const off = CAT.cabinets.find(c => c.category === 'Dynamic Off Axis' && !/^Bass_/.test(c.key)).key;
  const bass = CAT.cabinets.find(c => c.category === 'Dynamic Cone' && /^Bass_/.test(c.key)).key;
  assert.ok(cab(off).lowpass < cab(cone).lowpass);
  assert.ok(cab(bass).lowpass < cab(cone).lowpass);
});

test('every catalogue gear plans without throwing', () => {
  for (const g of [...CAT.pedals, ...CAT.racks]) C.planTone(tone({ post: [{ key: g.key, knobs: {} }] }), CAT);
  for (const a of CAT.amps) C.planTone(tone({ amp: { key: a.key, knobs: {} } }), CAT);
});

// A minimal AudioContext: nodes that record their connections.
function fakeCtx() {
  const edges = [];
  const param = (v = 0) => ({ value: v, setValueAtTime() {}, linearRampToValueAtTime() {} });
  let n = 0;
  const node = (type, extra = {}) => {
    const self = Object.assign({ type, id: ++n, connect(to) { edges.push([self, to]); return to; } }, extra);
    return self;
  };
  return {
    edges, sampleRate: 48000,
    createGain: () => node('gain', { gain: param(1) }),
    createBiquadFilter: () => node('biquad', { frequency: param(350), gain: param(0), Q: param(1) }),
    createWaveShaper: () => node('shaper', { curve: null, oversample: 'none' }),
    createDelay: () => node('delay', { delayTime: param(0) }),
    createConvolver: () => node('convolver', { buffer: null, normalize: true }),
    createDynamicsCompressor: () => node('compressor', { threshold: param(), ratio: param(), attack: param(), release: param(), knee: param(30) }),
    createOscillator: () => node('osc', { frequency: param(), start() {}, stop() {} }),
    createBufferSource: () => node('source', { buffer: null, loop: false, started: false, start() { this.started = true; }, stop() {} }),
    createBuffer: (ch, len, sr) => {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: c => data[c] };
    },
  };
}

test('the chain is connected from input to output, with the user\'s impulse response in the cabinet when there is one', () => {
  const plan = C.planTone(tone({
    pre: [{ key: 'Pedal_Distortion', knobs: {} }],
    post: [{ key: 'Pedal_Chorus', knobs: {} }, { key: 'Pedal_AnalogueDelay', knobs: {} }],
    racks: [{ key: 'Rack_StudioVerb', knobs: {} }],
  }), CAT);
  for (const ir of [null, { fake: 'ir' }]) {
    const ctx = fakeCtx();
    const chain = C.buildToneChain(ctx, plan, ir);
    // walk from the input: the output must be reachable
    const seen = new Set([chain.input]);
    const queue = [chain.input];
    while (queue.length) {
      const a = queue.shift();
      for (const [x, y] of ctx.edges) if (x === a && !seen.has(y)) { seen.add(y); queue.push(y); }
    }
    assert.ok(seen.has(chain.output));
    const convolvers = ctx.edges.map(e => e[1]).filter(x => x.type === 'convolver');
    assert.equal(convolvers.some(c => c.buffer === ir), !!ir);
    chain.stop();
  }
});

test('drive curves are odd-ish and bounded, a fuzz clips harder than an overdrive', () => {
  const od = C.driveCurve(0.5, false), fz = C.driveCurve(0.5, true);
  for (const c of [od, fz]) for (const v of c) assert.ok(v >= -1.0001 && v <= 1.0001);
  const mid = Math.floor(od.length * 0.6);
  assert.ok(fz[mid] >= od[mid]);
});

// ── the game's own chains (/gear-model) ──
const GAME = {
  Amp_MarshallJCM800: { effects: [
    { kind: 'guitar_distortion', params: { bands: [
        { type: 1, gain: 0, freq: 400, q: 0.8, on: true }, { type: 0, gain: 0, freq: 1000, q: 1, on: false }, { type: 0, gain: 0, freq: 1000, q: 1, on: false },
        { type: 0, gain: 0, freq: 1000, q: 1, on: false }, { type: 0, gain: 0, freq: 1000, q: 1, on: false }, { type: 0, gain: 0, freq: 1000, q: 1, on: false }],
      distortion: 4, drive: 50, tone: 60, rectification: 0, output: 0, mix: 100 },
      curves: [
        { knob: 'Amp_MarshallJCM800_Gain', param: 61, scaling: 0, points: [[0, 0, 8], [100, 70, 4]] },
        { knob: 'Amp_MarshallJCM800_Bass', param: 1, scaling: 2, points: [[0, -0.75, 4], [100, 0, 4]] },
        { knob: 'Amp_MarshallJCM800_Mid', param: 2, scaling: 3, points: [[0, 2.3, 4], [100, 3.0, 4]] },
      ] },
    { kind: 'mcdsp_futzbox', params: null, curves: [] },
  ] },
  Pedal_Chorus: { effects: [{ kind: 'flanger', params: null, curves: [] }] },
};

test('a gear the game describes is built from its own effects, each knob moving them along the game\'s curves', () => {
  const at = (gain, bass) => C.planTone(tone({ amp: { key: 'Amp_MarshallJCM800', knobs: {
    Amp_MarshallJCM800_Gain: gain, Amp_MarshallJCM800_Bass: bass } } }), CAT, GAME).stages[0];
  const st = at(100, 0);
  assert.equal(st.kind, 'wwise');
  assert.deepEqual(st.effects.map(e => e.kind), ['guitar_distortion']);  // the speaker box is left out
  const p = st.effects[0].params;
  assert.equal(p.drive, 70);
  assert.ok(Math.abs(p.bands[0].gain - (-15)) < 1e-9);  // bels → dB
  assert.equal(at(50, 100).effects[0].params.drive, 35);
  assert.equal(at(50, 100).effects[0].params.bands[0].gain, 0);
  // a log-frequency curve: log10 Hz; the Mid knob's default from the catalogue
  const mid = CAT.amps.find(a => a.key === 'Amp_MarshallJCM800').knobs.find(k => k.key === 'Amp_MarshallJCM800_Mid').default;
  assert.ok(Math.abs(p.bands[0].freq - Math.pow(10, 2.3 + 0.7 * mid / 100)) < 1e-6);
  // the curve the game gave is not changed in the model
  assert.equal(GAME.Amp_MarshallJCM800.effects[0].params.drive, 50);
  // a pedal with an effect RockForge does not decode keeps the approximation
  assert.equal(C.planTone(tone({ post: [{ key: 'Pedal_Chorus', knobs: {} }] }), CAT, GAME).stages[1].kind, 'chorus');
});

test('a constant curve point holds its value up to the next point', () => {
  assert.equal(C.evalCurve([[0, 1, 9], [0.5, 0, 9], [2, 0, 9]], 0.3), 1);
  // a switch or a waveform knob ON a point takes that point's value (Auto = 1
  // turned a wah's sweeping band on; Waveform = 1 picked the triangle)
  assert.equal(C.evalCurve([[0, 0, 9], [1, 1, 9]], 1), 1);
  assert.equal(C.evalCurve([[0, 0, 9], [1, 1, 9], [2, 2, 9]], 1), 1);
  assert.equal(C.evalCurve([[0, 1, 9], [1, 0, 9]], 0.999), 1);
  assert.equal(C.evalCurve([[0, 0, 4], [10, 5, 4]], 4), 2);
  assert.equal(C.evalCurve([[0, 0, 4], [10, 5, 4]], 20), 5);
});

test('the game\'s stage connects from input to output', () => {
  const plan = C.planTone(tone({ amp: { key: 'Amp_MarshallJCM800', knobs: {} } }), CAT, GAME);
  const ctx = fakeCtx();
  const chain = C.buildToneChain(ctx, plan, null);
  const seen = new Set([chain.input]), queue = [chain.input];
  while (queue.length) {
    const a = queue.shift();
    for (const [x, y] of ctx.edges) if (x === a && !seen.has(y)) { seen.add(y); queue.push(y); }
  }
  assert.ok(seen.has(chain.output));
  assert.ok(ctx.edges.some(e => e[1].type === 'shaper'));
});

// ── the time and level effects the game describes ──
const reach = (ctx, from) => {
  const seen = new Set([from]), queue = [from];
  while (queue.length) {
    const a = queue.shift();
    for (const [x, y] of ctx.edges) if (x === a && !seen.has(y)) { seen.add(y); queue.push(y); }
  }
  return seen;
};
const FX = {
  Pedal_Chorus: { effects: [{ kind: 'flanger',
    params: { delay: 12, dry: 0, ffwd: -1, fback: 0, depth: 4.5, freq: 1, waveform: 0, smooth: 0, pwm: 0, phase_spread: 0, output: 0, mix: 100 },
    curves: [
      { knob: 'Pedal_Chorus_Rate', param: 9, scaling: 0, points: [[0.1, 0.1, 8], [10, 10, 4]] },
      { knob: 'Pedal_Chorus_Mix', param: 1, scaling: 0, points: [[0, 1, 7], [100, 55, 4]] },
      { knob: 'Pedal_Chorus_Mix', param: 16, scaling: 2, points: [[0, 0, 1], [100, 0.17, 4]] },
    ] }] },
  Pedal_Tremolo: { effects: [{ kind: 'tremolo',
    params: { depth: 100, freq: 12.44, waveform: 2, smooth: 0, pwm: 0, output: 0 },
    curves: [{ knob: 'Pedal_Tremolo_Speed', param: 2, scaling: 0, points: [[0, 1, 7], [100, 15, 4]] }] }] },
  Pedal_AnalogueDelay: { effects: [{ kind: 'izotope_trash_delay',
    params: { dry: 100, wet: 0, low_cut: 120, low_q: 0.2, high_cut: 10000, high_q: 0.2, time: 200, feedback: 20 },
    curves: [
      { knob: 'Pedal_AnalogueDelay_Time', param: 6, scaling: 0, points: [[10, 10, 4], [1000, 1000, 4]] },
      { knob: 'Pedal_AnalogueDelay_Feedback', param: 7, scaling: 0, points: [[0, 0, 4], [100, 161, 4]] },
      { knob: 'Pedal_AnalogueDelay_Mix', param: 1, scaling: 0, points: [[0, 0, 1], [100, 100, 4]] },
    ] }] },
  Rack_StudioDelay: { effects: [{ kind: 'stereo_delay',
    params: { left_time: 0.1, left_feedback: -12, left_crossfeed: -12, right_time: 0.1, right_feedback: -12, right_crossfeed: -12,
      filter_type: 2, filter_gain: -15, filter_freq: 1000, filter_q: 0.4, dry: 0, wet: 0 },
    curves: [{ knob: 'Rack_StudioDelay_TimeL', param: 10, scaling: 0, points: [[10, 0.1, 4], [1000, 1, 4]] }] }] },
  Rack_StudioVerb: { effects: [{ kind: 'matrix_reverb', params: { decay: 5.2, hf_ratio: 3.05 },
    curves: [{ knob: 'Rack_StudioVerb_Time', param: 10, scaling: 0, points: [[0, 0.573, 7], [100, 10, 4]] },
      { knob: 'Rack_StudioVerb_Mix', param: 60, scaling: 2, points: [[0, -0.206, 7], [100, -0.747, 4]] }] }] },
  Pedal_Compression: { effects: [{ kind: 'compressor', params: { threshold: -35, ratio: 16.5, attack: 0.075, release: 0.3, output: 0 },
    curves: [{ knob: 'Pedal_Compression_Attack', param: 2, scaling: 0, points: [[1, 0.001, 4], [100, 0.1, 4]] }] }] },
  Pedal_SpringReverb: { effects: [{ kind: 'roomverb', params: { decay: 2.8, hf_damping: 3.3, level: -17 }, curves: [] }] },
};
const knobKey = (gear, re) => CAT[gear.startsWith('Rack_') ? 'racks' : 'pedals'].find(g => g.key === gear).knobs.find(k => re.test(k.key)).key;

test('the game\'s flangers, tremolos, delays, reverbs and compressors are built from their own values and knob curves', () => {
  const one = (key, knobs) => C.planTone(tone({ post: [{ key, knobs }] }), CAT, FX).stages[1];
  const ch = one('Pedal_Chorus', { [knobKey('Pedal_Chorus', /Rate/)]: 2.5, [knobKey('Pedal_Chorus', /Mix/)]: 100 });
  assert.equal(ch.kind, 'wwise');
  const cp = ch.effects[0].params;
  assert.equal(cp.freq, 2.5);  // Rate → parameter 9, in Hz
  assert.equal(cp.mix, 55);  // Mix → parameter 1, the wet/dry %
  assert.ok(Math.abs(cp.output - 3.4) < 1e-9);  // … and parameter 16, bels → dB
  assert.equal(cp.delay, 12);  // no knob: the game's value
  const tr = one('Pedal_Tremolo', { [knobKey('Pedal_Tremolo', /Speed|Rate/)]: 50 }).effects[0].params;
  assert.equal(tr.freq, 8);
  assert.equal(tr.waveform, 2);
  const dl = one('Pedal_AnalogueDelay', { [knobKey('Pedal_AnalogueDelay', /Time/)]: 375, [knobKey('Pedal_AnalogueDelay', /Feedback/)]: 50 }).effects[0].params;
  assert.equal(dl.time, 375);
  assert.equal(dl.feedback, 80.5);
  assert.equal(dl.low_cut, 120);
  const sd = C.planTone(tone({ racks: [{ key: 'Rack_StudioDelay', knobs: { [knobKey('Rack_StudioDelay', /TimeL$/)]: 505 } }] }), CAT, FX).racks[0].effects[0].params;
  assert.ok(Math.abs(sd.left_time - 0.55) < 1e-9);
  assert.equal(sd.right_time, 0.1);
  const mv = C.planTone(tone({ racks: [{ key: 'Rack_StudioVerb', knobs: { [knobKey('Rack_StudioVerb', /_Time$/)]: 100 } }] }), CAT, FX).racks[0].effects[0].params;
  assert.equal(mv.decay, 10);
  assert.equal(mv.hf_ratio, 3.05);
  assert.equal(one('Pedal_Compression', { [knobKey('Pedal_Compression', /Attack/)]: 100 }).effects[0].params.attack, 0.1);
});

test('the game\'s time and level effects connect from input to output, with the nodes they need', () => {
  const plan = C.planTone(tone({
    pre: [{ key: 'Pedal_Compression', knobs: {} }],
    post: [{ key: 'Pedal_Chorus', knobs: {} }, { key: 'Pedal_Tremolo', knobs: {} }, { key: 'Pedal_AnalogueDelay', knobs: { Pedal_AnalogueDelay_Feedback: 100 } }, { key: 'Pedal_SpringReverb', knobs: {} }],
    racks: [{ key: 'Rack_StudioDelay', knobs: {} }, { key: 'Rack_StudioVerb', knobs: {} }],
  }), CAT, FX);
  assert.ok([...plan.stages, ...plan.racks].filter(s => s.slot !== 'amp').every(s => s.kind === 'wwise'));
  const ctx = fakeCtx();
  const chain = C.buildToneChain(ctx, plan, null);
  assert.ok(reach(ctx, chain.input).has(chain.output));
  const to = t => ctx.edges.filter(e => e[1].type === t).map(e => e[1]);
  // every delay line has a loop back into itself (feedback) and the chorus's is modulated
  const delays = [...new Set(to('delay'))];
  assert.equal(delays.length, 1 + 1 + 2);  // chorus, tape delay, the stereo delay's two sides
  const feeds = (a, b) => ctx.edges.some(([x, y]) => x === a && y.type === 'gain' && ctx.edges.some(([u, v]) => u === y && v === b));
  const chorus = delays[0], [left, right] = delays.slice(2);
  assert.ok(feeds(chorus, chorus));  // the flanger's feedback
  assert.ok(feeds(left, left) && feeds(right, right) && feeds(left, right) && feeds(right, left));  // feedback and crossfeed
  assert.equal(to('convolver').length, 2);  // two reverbs
  assert.equal(new Set(to('compressor')).size, 2);  // the pedal and the output limiter
  // the tape delay's feedback never runs away, whatever the game's % says
  const fb = ctx.edges.find(([x, y]) => x.type === 'lowpass' && x.frequency.value === 10000 && y.type === 'gain');
  assert.ok(fb && fb[1].gain.value === 0.95);  // 161 % → held at 0.95
  chain.stop();
});

// ── what follows the level (a wah), the noise gate and the octave pedals ──
const wahKey = k => CAT.pedals.find(g => g.key === 'Pedal_USWah').knobs.find(x => x.key.endsWith(k)).key;
const LEVEL = {
  Pedal_USWah: { effects: [
    { kind: 'mcdsp_futzbox', params: null, curves: [] },
    { kind: 'envelope', params: { attack: 0, release: 0.1, min_db: -36, max_db: -12, hold: 0, output_rtpc: 1 }, curves: [] },
    { kind: 'guitar_distortion', params: { bands: [
        { type: 5, gain: 0, freq: 1000, q: 7, on: false }, { type: 0, gain: 0, freq: 1000, q: 1, on: false }, { type: 0, gain: 0, freq: 1000, q: 1, on: false },
        { type: 0, gain: 0, freq: 1000, q: 1, on: false }, { type: 0, gain: 0, freq: 1000, q: 1, on: false }, { type: 0, gain: 0, freq: 1000, q: 1, on: false }],
      distortion: 0, drive: 0, tone: 50, rectification: 0, output: 0, mix: 100 },
      curves: [
        { follow: 1, param: 2, scaling: 3, points: [[-36, 2.633, 1], [-12, 3.352, 4]] },
        { knob: wahKey('_Auto'), param: 4, scaling: 0, points: [[0, 0, 9], [1, 1, 9]] },
      ] },
  ] },
  Pedal_Octavius: { effects: [{ kind: 'harmonizer', params: {
    voices: [{ on: true, pitch: -1200, gain: 0, filter_type: 4, filter_gain: 0, filter_freq: 1000, filter_q: 1 },
      { on: false, pitch: 1200, gain: 0, filter_type: 0, filter_gain: 0, filter_freq: 1000, filter_q: 1 }],
    dry: -96, wet: 0, window: 2560 },
    curves: [
      { knob: 'Pedal_Octavius_Mix', param: 3, scaling: 2, points: [[0, -0.159, 7], [100, -1, 4]] },
      { knob: 'Pedal_Octavius_Tone', param: 11, scaling: 3, points: [[0, 2.398, 6], [100, 4.301, 4]] },
      { knob: 'Pedal_Octavius_Tone', param: 8, scaling: 2, points: [[0, 0.292, 2], [100, 0, 4]] },
    ] }] },
  Pedal_NoiseGate: { effects: [{ kind: 'expander', params: { threshold: -40, ratio: 9, attack: 0, release: 0.25, output: 0 },
    curves: [{ knob: 'Pedal_NoiseGate_Thresh', param: 0, scaling: 0, points: [[-90, -90, 4], [-40, -10, 4]] }] }] },
};

test('a wah\'s band follows the level the gear\'s envelope measures, along the game\'s curve', () => {
  const plan = C.planTone(tone({ post: [{ key: 'Pedal_USWah', knobs: { [wahKey('_Auto')]: 1 } }] }), CAT, LEVEL);
  const st = plan.stages[1];
  assert.deepEqual(st.effects.map(e => e.kind), ['envelope', 'guitar_distortion']);
  const gd = st.effects[1];
  assert.equal(gd.params.bands[0].on, true);  // Auto = 1, on the curve's point: the sweeping band on
  assert.deepEqual(gd.follow.map(f => [f.env, f.param]), [[0, 2]]);  // its place among what is kept
  const ctx = fakeCtx();
  const chain = C.buildToneChain(ctx, plan, null);
  assert.ok(reach(ctx, chain.input).has(chain.output));
  // the band's frequency is written by a level → Hz shaper (its own value 0)
  const freq = ctx.edges.find(([x, y]) => x.type === 'shaper' && y.value === 0 && ctx.edges.some(([u, v]) => v === y));
  assert.ok(freq);
  const band = ctx.edges.map(e => e[1]).find(n => n.type === 'bandpass');
  assert.equal(freq[1], band.frequency);
  const hz = freq[0].curve;
  assert.ok(Math.abs(hz[hz.length - 1] - Math.pow(10, 3.352)) < 1);  // full level → the curve's top
  assert.ok(Math.abs(hz[Math.floor(hz.length / 2) + 5] - Math.pow(10, 2.633)) < 1);  // silence → its bottom
  chain.stop();
});

test('the octave pedals take their voice from the game and the noise gate its threshold from the knob', () => {
  const plan = C.planTone(tone({ pre: [{ key: 'Pedal_NoiseGate', knobs: { Pedal_NoiseGate_Thresh: -65 } }],
    post: [{ key: 'Pedal_Octavius', knobs: { Pedal_Octavius_Mix: 100, Pedal_Octavius_Tone: 0 } }] }), CAT, LEVEL);
  const gate = plan.stages[0].effects[0].params, oct = plan.stages[2].effects[0].params;
  assert.equal(gate.threshold, -50);
  assert.ok(Math.abs(oct.dry - (-20)) < 1e-9);
  assert.ok(Math.abs(oct.voices[0].filter_freq - Math.pow(10, 2.398)) < 1e-6);
  assert.ok(Math.abs(oct.voices[0].gain - 0.292 * 20) < 1e-9);
  assert.equal(oct.voices[0].pitch, -1200);
  const ctx = fakeCtx();
  const chain = C.buildToneChain(ctx, plan, null);
  assert.ok(reach(ctx, chain.input).has(chain.output));
  // the pitch shifter: two delay lines, each swept by a looped ramp and faded by a looped window
  const sources = [...new Set(ctx.edges.map(e => e[0]).filter(n => n.type === 'source'))];
  assert.equal(sources.length, 4);
  assert.ok(sources.every(x => x.loop && x.started));
  const ramps = sources.filter(x => ctx.edges.some(([a, b]) => a === x && b.value === 0 && ctx.edges.some(([, d]) => d.type === 'delay' && d.delayTime === b)));
  assert.equal(ramps.length, 2);  // (the second voice is off: no lines for it)
  // the second line runs half a period behind the first, and the two windows
  // always add up to one
  const [r1, r2] = ramps.map(x => x.buffer.getChannelData(0));
  const n = r1.length;
  assert.ok(Math.abs(r1[0] - r2[n / 2]) < 1e-6 && Math.abs(r1[0] - r2[0]) > 1e-3);
  const wins = sources.filter(x => !ramps.includes(x)).map(x => x.buffer.getChannelData(0));
  for (let i = 0; i < n; i += 97) assert.ok(Math.abs(wins[0][i] + wins[1][i] - 1) < 1e-6);
  chain.stop();
});

test('a game cabinet plays at its microphone\'s level, and the game\'s reverbs return the energy they take', () => {
  const plan = C.planTone(tone({ racks: [{ key: 'Rack_StudioVerb', knobs: {} }] }), CAT, FX);
  const irOf = level => {
    const d = new Float32Array([0.5, 0.5, 0.5, 0.5]);  // energy 1
    return Object.assign({ numberOfChannels: 1, length: 4, getChannelData: () => d }, level == null ? {} : { rfLevelDb: level });
  };
  const cabGain = ir => {
    const ctx = fakeCtx();
    C.buildToneChain(ctx, plan, ir);
    const conv = ctx.edges.map(e => e[1]).find(n => n.type === 'convolver' && n.buffer === ir);
    return ctx.edges.find(([x, y]) => x === conv && y.type === 'gain')[1].gain.value;
  };
  assert.ok(Math.abs(cabGain(irOf(null)) - 1) < 1e-9);  // the user's own IR: unit energy
  assert.ok(Math.abs(cabGain(irOf(6)) - Math.pow(10, 6 / 20)) < 1e-9);  // +6 dB, as the game plays it
  assert.ok(Math.abs(cabGain(irOf(40)) - Math.pow(10, 12 / 20)) < 1e-9);  // never more than ±12 dB
  // the Matrix Reverb's convolver keeps our tail as made: unit energy, not the API's normalisation
  const ctx = fakeCtx();
  C.buildToneChain(ctx, plan, null);
  const verb = ctx.edges.map(e => e[1]).find(n => n.type === 'convolver');
  assert.equal(verb.normalize, false);
  let e = 0;
  for (const v of verb.buffer.getChannelData(0)) e += v * v;
  assert.ok(Math.abs(e - 1) < 1e-6);
});

test('the game\'s compressor plays at its own output gain, without the browser\'s automatic makeup', () => {
  const plan = C.planTone(tone({ pre: [{ key: 'Pedal_Compression', knobs: {} }] }), CAT, FX);
  const p = plan.stages[0].effects[0].params;
  const ctx = fakeCtx();
  C.buildToneChain(ctx, plan, null);
  const comp = ctx.edges.map(e => e[1]).find(n => n.type === 'compressor' && n.threshold.value === p.threshold);
  const out = ctx.edges.find(([x, y]) => x === comp && y.type === 'gain')[1];
  const makeup = 0.6 * -p.threshold * (1 - 1 / p.ratio);
  assert.ok(Math.abs(20 * Math.log10(out.gain.value) - (p.output - makeup)) < 1e-6);
  assert.equal(comp.knee.value, 0);
});

test('a tone from the game is played at a guitar\'s level, its Volume taken off at the end, and the distortion never clips at the shaper\'s edge', () => {
  const lead = Object.assign(tone({ amp: { key: 'Amp_MarshallJCM800', knobs: {} } }), { volume: -19.5 });
  const plan = C.planTone(lead, CAT, GAME);
  assert.equal(plan.volume, -19.5);
  const ctx = fakeCtx();
  const chain = C.buildToneChain(ctx, plan, null);
  // right after the input: the guitar's level, 12 dB under the preview's notes
  const first = ctx.edges.find(([x]) => x === chain.input)[1];
  assert.ok(Math.abs(20 * Math.log10(first.gain.value) - (-12)) < 1e-9);
  // before the output limiter, unmeasured: the Volume's step from the usual 18 (19.5 is 1.5 dB
  // LOUDER — DLC Builder's scale, stored negated), the usual −18, the 12 dB given back, −6
  const limiter = ctx.edges.map(e => e[1]).find(n => n.type === 'compressor' && n.threshold.value === -10);
  const back = ctx.edges.find(([, y]) => y === limiter)[0];
  assert.ok(Math.abs(20 * Math.log10(back.gain.value) - (1.5 - 18 + 12 - 6)) < 1e-9);
  // the distortion's shaper is fed 1/8 of the signal and its curve shapes up to ±8: +12 dB
  // in front of it no longer hits the WaveShaper's own ±1 cut
  const shaper = ctx.edges.map(e => e[1]).find(n => n.type === 'shaper' && n.curve && n.curve.length === 4096);
  const into = ctx.edges.find(([, y]) => y === shaper)[0];
  assert.equal(into.gain.value, 1 / 8);
  const c = shaper.curve, mid = (c.length - 1) / 2;
  // the curve at a real value of 0.02 is the clip type's straight part for that value
  const drive = plan.stages[0].effects[0].params.drive / 100;
  const at = Math.round(mid + mid / 8 * 0.02), real = ((at / (c.length - 1)) * 2 - 1) * 8;
  assert.ok(Math.abs(c[at] - real * (1 + drive * 30) * 0.9) < 1e-6 && c[at] < 0.9);
  // the output's safety clip is oversampled (it used to alias: the "metallic" edge)
  const safety = ctx.edges.find(([x]) => x === limiter)[1];
  assert.equal(safety.oversample, '4x');
  // a tone with no gear from the game keeps its old level: no trim, no Volume
  const ctx2 = fakeCtx();
  C.buildToneChain(ctx2, C.planTone(Object.assign(tone(), { volume: -19.5 }), CAT), null);
  const gains = ctx2.edges.flat().filter(n => n.type === 'gain').map(n => 20 * Math.log10(n.gain.value));
  assert.ok(!gains.some(db => Math.abs(db + 12) < 1e-9 || Math.abs(db - (1.5 - 18 + 12 - 6)) < 1e-9));
});

test('a modulated delay never bends the pitch by more than ±3 %, whatever the game\'s depth', () => {
  const gear = d => ({ Pedal_ModDelay: { effects: [{ kind: 'flanger', params: { delay: d.delay, dry: 0, ffwd: -1, fback: 0, depth: d.depth, freq: d.rate, waveform: 0, smooth: 0, pwm: 50, phase_spread: 0, output: 0, mix: 50 }, curves: [] }] } });
  const swingOf = d => {
    const ctx = fakeCtx();
    C.buildToneChain(ctx, C.planTone(tone({ post: [{ key: 'Pedal_ModDelay', knobs: {} }] }), CAT, gear(d)), null);
    const delayLine = ctx.edges.map(e => e[1]).find(n => n.type === 'delay');
    const lfoGain = ctx.edges.find(([x, y]) => x.type === 'gain' && y === delayLine.delayTime)[0];
    return lfoGain.gain.value;
  };
  // the user's Mod Delay: 360 ms (held at 100 ms), 37 %, 0.5 Hz — ±3 % of pitch, not ±12 %
  const a = swingOf({ delay: 360, depth: 37, rate: 0.5 });
  assert.ok(Math.abs(2 * Math.PI * 0.5 * a - 0.03) < 1e-9);
  // a chorus well inside the limit keeps the game's own depth
  const b = swingOf({ delay: 12, depth: 4.5, rate: 1 });
  assert.ok(Math.abs(b - 0.012 * 0.045) < 1e-9);
});

test('every tone is brought to one loudness, its Volume\'s step on top; higher Volume is louder', () => {
  assert.equal(C.volumeStepDb(-18), 0);
  assert.ok(Math.abs(C.volumeStepDb(-16.4) - (-1.6)) < 1e-9);  // shown 16.4: quieter than 18
  assert.ok(Math.abs(C.volumeStepDb(-18.6) - 0.6) < 1e-9);
  assert.equal(C.volumeStepDb(null), 0);
  // measured at MEASURE_LEVEL_DB: the level that lands on −21 dB RMS plus the step
  const measured = -45;  // RMS when built at −40
  assert.ok(Math.abs(C.toneLevelDb(measured, -18) - (-21 - (measured - C.MEASURE_LEVEL_DB))) < 1e-9);
  assert.ok(Math.abs(C.toneLevelDb(measured, -16.4) - C.toneLevelDb(measured, -18) - (-1.6)) < 1e-9);
  assert.equal(C.toneLevelDb(-Infinity, -18), null);
  // a measured level replaces the estimate, from the game or not
  for (const gears of [GAME, null]) {
    const plan = C.planTone(Object.assign(tone({ amp: { key: 'Amp_MarshallJCM800', knobs: {} } }), { volume: -19.5 }), CAT, gears);
    plan.levelDb = -7.5;
    const ctx = fakeCtx();
    C.buildToneChain(ctx, plan, null);
    const limiter = ctx.edges.map(e => e[1]).find(n => n.type === 'compressor' && n.threshold.value === -10);
    const before = ctx.edges.find(([, y]) => y === limiter)[0];
    assert.ok(Math.abs(20 * Math.log10(before.gain.value) - (-7.5)) < 1e-9);
  }
});

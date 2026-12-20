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
    createDynamicsCompressor: () => node('compressor', { threshold: param(), ratio: param(), attack: param(), release: param() }),
    createOscillator: () => node('osc', { frequency: param(), start() {}, stop() {} }),
    createBuffer: (ch, len, sr) => ({ numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: () => new Float32Array(len) }),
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

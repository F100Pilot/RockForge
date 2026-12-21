// The sums over samples of the Wwise render (web/audio-worker.js), driven as the
// page drives them: messages in, replies out. Run with `npm test`.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function worker() {
  const self = {};
  let reply = null;
  self.postMessage = r => { reply = r; };
  const code = fs.readFileSync(path.join(__dirname, '../../web/audio-worker.js'), 'utf8');
  vm.runInNewContext(code, { self, Float32Array, ArrayBuffer, DataView, Map, Math, String });
  return msg => {
    self.onmessage({ data: msg });
    assert.equal(reply.error, undefined);
    return reply;
  };
}
const f32 = (...x) => Float32Array.from(x);

test('parts are joined end to end and cut back out, sample for sample', () => {
  const ask = worker();
  ask({ op: 'put', key: 'a', data: f32(1, 2, 3) });
  ask({ op: 'put', key: 'b', data: f32(4, 5) });
  ask({ op: 'join', key: 'all', keys: ['a', 'b'] });
  assert.equal(ask({ op: 'cut', key: 'b2', src: 'all', from: 3, n: 2 }).length, 2);
  assert.deepEqual([...ask({ op: 'mix', len: 3, parts: [{ key: 'b2', from: 0, at: 1, gain: 2 }] }).out], [0, 8, 10]);
  // past the end (a render shorter than what went in): what there is
  assert.equal(ask({ op: 'cut', key: 'end', src: 'all', from: 4, n: 9 }).length, 1);
});

test('a cut of a stereo render keeps its two channels', () => {
  const ask = worker();
  ask({ op: 'put', key: 's', data: f32(1, -1, 2, -2, 3, -3), ch: 2 });
  assert.equal(ask({ op: 'cut', key: 'c', src: 's', from: 1, n: 2 }).length, 2);
  const r = ask({ op: 'mix', len: 2, parts: [{ key: 'c', from: 0, at: 0, gain: 1 }] });
  assert.deepEqual([[...r.out], [...r.out2]], [[2, 3], [-2, -3]]);
});

test('the level of a cut is that stretch alone', () => {
  const ask = worker();
  ask({ op: 'put', key: 'x', data: f32(1, 1, 0.1, 0.1) });
  ask({ op: 'cut', key: 'quiet', src: 'x', from: 2, n: 2 });
  assert.ok(Math.abs(ask({ op: 'rms', key: 'quiet' }).db + 20) < 1e-4);
});

// RockForge's audio worker: the sums over millions of samples that the score's
// render through the game's Wwise needs (a 3-minute song at 48 kHz is ~10 million
// of them), kept OFF the page's thread — on it each step froze the score for
// 20-100 ms while the music played. Only code of ours; app.js talks to it with
// messages {id, op, ...} and Transferable buffers, and does the same work on the
// page itself when this worker cannot start (SampleBank in app.js). The three
// algorithms (wav16, the lag, the RMS) are those of app.js's wav16Bytes,
// renderLagSamples and rmsDbOf, to the byte.
'use strict';

const store = new Map();  // key -> Float32Array (the samples the page handed over, or made here)
const chans = new Map();  // key -> 2 when the array holds a stereo render, L R interleaved (absent: mono)

// 16-bit mono WAV of `samples` (floats, -1..1) at `rate`.
function wav16(samples, rate) {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(samples[i] * 32767))), true);
  return buf;
}

// The samples of a 32-bit float WAV of 1 or 2 channels at `rate` (what the server's render is;
// two channels stay interleaved, L R L R…) as {data, ch}, or null for any other format: the page
// then decodes it with the browser. A view of the bytes it was handed (they are ours: transferred),
// not a copy, when the samples sit on a 4-byte boundary.
function parseWavF32(buf, rate) {
  const v = new DataView(buf);
  if (buf.byteLength < 44 || v.getUint32(0, false) !== 0x52494646 || v.getUint32(8, false) !== 0x57415645) return null;
  let fmt = null, off = 12;
  while (off + 8 <= buf.byteLength) {
    const id = v.getUint32(off, false), size = v.getUint32(off + 4, true), body = off + 8;
    if (id === 0x666d7420) {  // "fmt "
      fmt = { tag: v.getUint16(body, true), ch: v.getUint16(body + 2, true), rate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    } else if (id === 0x64617461) {  // "data"
      if (!fmt || fmt.tag !== 3 || fmt.bits !== 32 || (fmt.ch !== 1 && fmt.ch !== 2) || fmt.rate !== rate) return null;
      const bytes = Math.min(size, buf.byteLength - body) & ~(4 * fmt.ch - 1);
      const data = body % 4 === 0 ? new Float32Array(buf, body, bytes / 4) : new Float32Array(buf.slice(body, body + bytes));
      return { data, ch: fmt.ch };
    }
    off = body + size + (size & 1);
  }
  return null;
}

// How late `wet` comes out of the effects (samples): the lag, 0-80 ms, that best
// lines up the attacks (positive changes of a 1 ms peak envelope) of `wet` with
// those of `dry`, over their first 30 s. See renderLagSamples in app.js.
const WWISE_LAG_MAX_MS = 80;
// `ch` channels interleaved in `x`; the peak of a bin is over all of them
function attackEnvelope(x, bins, per, ch = 1) {
  const out = new Float32Array(bins), frames = x.length / ch;
  let prev = 0;
  for (let k = 0; k < bins; k++) {
    let m = 0;
    for (let i = k * per * ch, e = Math.min(frames, k * per + per) * ch; i < e; i++) { const v = Math.abs(x[i]); if (v > m) m = v; }
    out[k] = Math.max(0, m - prev); prev = m;
  }
  return out;
}
function lagSamples(dry, wet, sr, wetCh = 1) {
  const per = Math.round(sr / 1000);
  const bins = Math.floor(Math.min(dry.length, wet.length / wetCh, 30 * sr) / per) - WWISE_LAG_MAX_MS;
  if (bins < 100) return 0;
  const ed = attackEnvelope(dry, bins + WWISE_LAG_MAX_MS, per), ew = attackEnvelope(wet, bins + WWISE_LAG_MAX_MS, per, wetCh);
  let best = 0, lag = 0;
  for (let L = 0; L <= WWISE_LAG_MAX_MS; L++) {
    let acc = 0;
    for (let k = 0; k < bins; k++) acc += ed[k] * ew[k + L];
    if (acc > best) { best = acc; lag = L; }
  }
  return lag * per;
}
function rmsDb(d) {
  let e = 0;
  for (let i = 0; i < d.length; i++) e += d[i] * d[i];
  return 10 * Math.log10(e / Math.max(1, d.length) + 1e-20);
}

self.onmessage = e => {
  const m = e.data, reply = { id: m.id }, transfer = [];
  try {
    switch (m.op) {
      case 'put': store.set(m.key, m.data); if (m.ch === 2) chans.set(m.key, 2); break;
      case 'alloc': store.set(m.key, new Float32Array(m.length)); break;
      case 'fill': store.get(m.key).set(m.data, m.at); break;  // one chunk of a long array, sent in pieces
      case 'wav16': reply.wav = wav16(store.get(m.key), m.rate); transfer.push(reply.wav); break;
      case 'wet': {
        const s = parseWavF32(m.wav, m.rate);
        reply.ok = !!s;
        if (s) { store.set(m.key, s.data); if (s.ch === 2) chans.set(m.key, 2); reply.length = s.data.length / s.ch; reply.channels = s.ch; }
        else { reply.wav = m.wav; transfer.push(m.wav); }  // not ours to read: handed back untouched
        break;
      }
      case 'piece': {  // a copy of src[from, to) followed by `tail` samples of silence
        const src = store.get(m.src), piece = new Float32Array(m.to - m.from + m.tail);
        piece.set(src.subarray(m.from, m.to));
        store.set(m.key, piece);
        break;
      }
      case 'join': {  // the arrays of m.keys one after the other
        const parts = m.keys.map(k => store.get(k)), all = new Float32Array(parts.reduce((n, x) => n + x.length, 0));
        let at = 0;
        for (const x of parts) { all.set(x, at); at += x.length; }
        store.set(m.key, all);
        break;
      }
      case 'cut': {  // frames [from, from + n) of src as an array of its own: a view, not a copy
        const src = store.get(m.src), ch = chans.get(m.src) || 1;
        const cut = src.subarray(m.from * ch, (m.from + m.n) * ch);
        store.set(m.key, cut);
        if (ch === 2) chans.set(m.key, 2);
        reply.length = cut.length / ch;
        break;
      }
      case 'lag': reply.lag = lagSamples(store.get(m.dry), store.get(m.wet), m.rate, chans.get(m.wet) || 1); break;
      case 'rms': reply.db = rmsDb(store.get(m.key)); break;
      case 'mix': {  // each part: frames [from, end) of `key`, times `gain`, added at `at`
        // One output array, or two (L = out, R = out2) when any part is stereo: a mono part goes
        // into both equally. Handed over, not copied.
        const stereo = m.parts.some(p => chans.get(p.key) === 2);
        const out = new Float32Array(m.len), out2 = stereo ? new Float32Array(m.len) : null;
        for (const p of m.parts) {
          const x = store.get(p.key);
          if (chans.get(p.key) === 2) {
            const n = x.length / 2 - p.from;
            for (let i = 0, j = 2 * p.from; i < n; i++, j += 2) { out[p.at + i] += x[j] * p.gain; out2[p.at + i] += x[j + 1] * p.gain; }
          } else {
            const n = x.length - p.from;
            for (let i = 0; i < n; i++) { const v = x[p.from + i] * p.gain; out[p.at + i] += v; if (out2) out2[p.at + i] += v; }
          }
        }
        reply.out = out; transfer.push(out.buffer);
        if (out2) { reply.out2 = out2; transfer.push(out2.buffer); }
        break;
      }
      case 'drop': for (const k of m.keys) { store.delete(k); chans.delete(k); } break;
      default: reply.error = 'unknown op';
    }
  } catch (err) { reply.error = String((err && err.message) || err); }
  self.postMessage(reply, transfer);
};

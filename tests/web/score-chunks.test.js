// The score is drawn a chunk at a time (web/score-chunks.js). Run with `npm test`.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../web/score-chunks.js');

// Enough of an svg for the view: elements that keep their children and their markup.
class El {
  constructor() { this.kids = []; this.html = ''; this.dataset = {}; this.parent = null; this.writes = 0; }
  set innerHTML(v) { this.html = v; this.kids = []; this.writes++; }
  get innerHTML() { return this.html; }
  appendChild(k) { return this.insertBefore(k, null); }
  insertBefore(k, next) {
    k.remove(); k.parent = this;
    if (next) this.kids.splice(this.kids.indexOf(next), 0, k); else this.kids.push(k);
    return k;
  }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter(x => x !== this); this.parent = null; }
  replaceChildren(f) { for (const k of [...this.kids]) k.remove(); if (f) for (const k of [...f.kids]) this.appendChild(k); }
  insertAdjacentHTML(_, v) { this.html += v; }
  get text() { return this.html + this.kids.map(k => k.text).join(''); }
}
global.document = { createElementNS: () => new El(), createDocumentFragment: () => new El() };

function song() {  // a "note" every 100 px over 10 000 px, chunks of 500
  const d = S.createLayers(500);
  d.fixed('staff', '[staff]');
  for (let x = 0; x < 10000; x += 100) d.put('notes', x, x, `<${x}>`);
  d.put('marks', 4200, 4200, '(m)');
  return d;
}
const view = (d, a, b) => { const svg = new El(), v = S.createView(svg); v.set(d, a, b); return { svg, v }; };
const drawn = svg => [...svg.text.matchAll(/<(\d+)>/g)].map(m => +m[1]);

test('only the view and a view on each side are on the page, in order', () => {
  const { svg } = view(song(), 4000, 5000);
  const xs = drawn(svg);
  assert.equal(xs[0], 3000);       // one view (1000 px) before, by whole chunks
  assert.equal(xs.at(-1), 6400);   // and one after
  assert.deepEqual(xs, [...xs].sort((p, q) => p - q));
  assert.ok(svg.text.startsWith('[staff]'));
});

test('the layers keep the order they were named in, whatever chunk comes in later', () => {
  const d = S.createLayers(500);
  d.put('back', 9000, 9000, 'b9 ');
  d.put('front', 0, 0, 'f0 '); d.put('front', 9000, 9000, 'f9 ');
  d.put('back', 0, 0, 'b0 ');
  const { svg, v } = view(d, 0, 1000);
  assert.equal(svg.text, 'b0 f0 ');
  v.show(8500, 9500);
  assert.equal(svg.text, 'b9 f9 ');
});

test('scrolling back puts a chunk before the ones after it', () => {
  const { svg, v } = view(song(), 8000, 9000);
  for (let a = 7900; a >= 0; a -= 130) {
    v.show(a, a + 1000);
    const xs = drawn(svg);
    assert.deepEqual(xs, [...xs].sort((p, q) => p - q));
    for (let x = Math.ceil(a / 100) * 100; x <= a + 1000; x += 100) assert.ok(xs.includes(x), `${x} at ${a}`);
  }
});

test('something long stays while any of it can be seen', () => {
  const d = song();
  d.put('notes', 1010, 7000, '<1010>');
  const { svg, v } = view(d, 1000, 2000);
  v.show(5500, 6500);
  assert.ok(drawn(svg).includes(1010));
  v.show(8900, 9900);
  assert.ok(!drawn(svg).includes(1010));
});

test('while a drag holds the score nothing leaves, and what comes in does', () => {
  const { svg, v } = view(song(), 0, 1000);
  v.hold(true);
  v.show(6000, 7000);
  assert.ok(drawn(svg).includes(0) && drawn(svg).includes(6500));
  v.hold(false);
  assert.ok(!drawn(svg).includes(0) && drawn(svg).includes(6500));
});

test('show says which layers gained something, and nothing when nothing did', () => {
  const { v } = view(song(), 0, 1000);
  assert.deepEqual(v.show(20, 1020), []);
  assert.deepEqual(v.show(3000, 4000), ['notes', 'marks']);
});

test('a mark added later is there at once, and again when its chunk comes back', () => {
  const d = song();
  d.layer('practice');
  const { svg, v } = view(d, 0, 1000);
  v.append('practice', 100, 100, '{ok}');
  v.append('practice', 120, 120, '{ok2}');
  assert.ok(svg.text.endsWith('{ok}{ok2}'));
  v.append('practice', 9000, 9000, '{far}');
  assert.ok(!svg.text.includes('{far}'));
  v.show(9000, 10000);
  assert.ok(svg.text.includes('{far}') && !svg.text.includes('{ok}'));
  v.show(0, 1000);
  assert.ok(svg.text.endsWith('{ok}{ok2}'));
});

test('a range is drawn in one piece around the view and only again near its end', () => {
  const d = S.createLayers(500), asked = [];
  d.range('wave', (a, b) => { asked.push([a, b]); return `~${a}..${b}~`; });
  const { svg, v } = view(d, 2000, 3000);
  assert.deepEqual(asked, [[1000, 4000]]);
  v.show(2300, 3300);
  assert.equal(asked.length, 1);
  v.show(2700, 3700);
  assert.equal(asked.length, 2);
  assert.equal(svg.text, '~1500..5000~');
});

test('a place that is not a number does not lose the rest', () => {
  const d = S.createLayers(500);
  d.put('n', NaN, NaN, 'a'); d.put('n', 10, undefined, 'b');
  assert.equal(view(d, 0, 500).svg.text, 'ab');
});

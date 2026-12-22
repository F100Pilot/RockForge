// Only the part of the score on screen is in the page. A song is tens of
// thousands of px wide, and the browser paints an svg that wide on every frame
// the score scrolls; here what is drawn is kept as text, cut into chunks along x,
// and only the chunks near the view are elements.
//
// A drawing (createLayers) is a list of LAYERS, painted in the order they were
// first named — so what covers what does not depend on the chunks. A layer holds:
//   put(layer, x0, x1, html)  something at x0, reaching x1; it belongs to the chunk
//                             it starts in, and that chunk stays while any of it
//                             may show (a long note does not vanish halfway);
//   fixed(layer, html)        always there (the staff lines, a label, defs);
//   range(layer, fn)          fn(a, b) draws a…b as one piece, again when the view
//                             nears an end (the waveform: cut, it would show seams).
// createView(svg) shows one drawing. Pure but for the view: tests/web/score-chunks.test.js.
(function (root) {
  'use strict';

  const CHUNK_PX = 512;

  function createLayers(chunkPx = CHUNK_PX) {
    const layers = [], byName = new Map();
    const layer = name => {
      let l = byName.get(name);
      if (!l) { l = { name, fixed: '', chunks: new Map(), range: null }; byName.set(name, l); layers.push(l); }
      return l;
    };
    return {
      chunkPx,
      layers,
      put(name, x0, x1, html) {
        const from = Number.isFinite(x0) ? x0 : 0, to = Number.isFinite(x1) ? Math.max(from, x1) : from;
        const k = Math.floor(from / chunkPx), l = layer(name);
        let c = l.chunks.get(k);
        if (!c) { c = { k, from, to, html: '' }; l.chunks.set(k, c); }
        c.from = Math.min(c.from, from); c.to = Math.max(c.to, to);
        c.html += html;
        return c;
      },
      fixed(name, html) { layer(name).fixed += html; },
      range(name, fn) { layer(name).range = fn; },
      layer,
    };
  }

  // The chunks of a layer that reach into [a, b], in order.
  function chunksIn(layer, a, b) {
    const out = [];
    for (const c of layer.chunks.values()) if (c.to >= a && c.from <= b) out.push(c);
    return out.sort((x, y) => x.k - y.k);
  }

  function createView(svg) {
    const NS = 'http://www.w3.org/2000/svg';
    let drawing = null, live = [], from = NaN, to = NaN, keep = false;
    const make = html => { const g = document.createElementNS(NS, 'g'); g.innerHTML = html; return g; };

    // One view's width of margin on each side; a chunk leaves a little later than it
    // enters, so scrolling back and forth over an edge does no work.
    function update() {
      const names = [];
      if (!drawing || !Number.isFinite(from)) return names;
      const m = Math.max(drawing.chunkPx, to - from), slack = drawing.chunkPx;
      for (const L of live) {
        let changed = false;
        if (L.layer.range && !(L.a <= from - m / 2 && L.b >= to + m / 2)) {
          const c = drawing.chunkPx;
          L.a = Math.floor((from - m) / c) * c; L.b = Math.ceil((to + m) / c) * c;
          L.rangeEl.innerHTML = L.layer.range(L.a, L.b);
        }
        if (!keep) {
          for (const [k, el] of L.els) {
            const c = L.layer.chunks.get(k);
            if (c.to < from - m - slack || c.from > to + m + slack) { el.remove(); L.els.delete(k); }
          }
        }
        for (const c of chunksIn(L.layer, from - m, to + m)) {
          if (L.els.has(c.k)) continue;
          const el = make(c.html);
          let next = null, nextK = Infinity;  // before the first chunk after it
          for (const [k, e] of L.els) if (k > c.k && k < nextK) { nextK = k; next = e; }
          L.g.insertBefore(el, next);
          L.els.set(c.k, el);
          changed = true;
        }
        if (changed) names.push(L.layer.name);
      }
      return names;
    }

    return {
      // Replaces what is drawn. a…b is what the view shows of it.
      set(next, a, b) {
        drawing = next; live = []; from = a; to = b;
        const all = document.createDocumentFragment();
        for (const layer of next.layers) {
          const g = document.createElementNS(NS, 'g');
          g.dataset.layer = layer.name;
          const L = { layer, g, els: new Map(), rangeEl: null, a: NaN, b: NaN };
          if (layer.range) { L.rangeEl = document.createElementNS(NS, 'g'); g.appendChild(L.rangeEl); }
          if (layer.fixed) g.appendChild(make(layer.fixed));
          live.push(L);
          all.appendChild(g);
        }
        update();
        svg.replaceChildren(all);
      },
      // The view moved. Answers the layers that gained elements.
      show(a, b) {
        if (a === from && b === to) return [];
        from = a; to = b;
        return update();
      },
      // While something is being dragged nothing leaves the page: the element held by
      // the pointer would take the drag with it.
      hold(on) { if (keep !== on) { keep = on; if (!on) update(); } },
      // Something more on a layer already drawn (a mark that appears while playing).
      append(name, x0, x1, html) {
        if (!drawing) return;
        const c = drawing.put(name, x0, x1, html);
        const L = live.find(l => l.layer.name === name);
        const el = L && L.els.get(c.k);
        if (el) el.insertAdjacentHTML('beforeend', html);
        else if (L) update();
      },
      clear() { drawing = null; live = []; svg.replaceChildren(); },
    };
  }

  const api = { createLayers, chunksIn, createView, CHUNK_PX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScoreChunks = api;
})(typeof self !== 'undefined' ? self : this);

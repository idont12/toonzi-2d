/* Effect settings that are better seen than slid: Photoshop-like Curves and Levels, a center pad, and an angle dial.
   An effect parameter with ui: 'curves' | 'levels' | 'pad' | 'angle' is drawn by SB.fxWidgets[ui](o, e, k, p, d) in the
   inspector's effect card (js/ui/inspector.js). Values go through SB.tracks (TR.set), so Auto key and keyframes work the
   same as with the sliders (Curves keeps its points on the effect: they don't animate). */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, TR = SB.tracks, h = U.h, W = SB.w;
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  const key = (e, k) => `fx:${e.id}:${k}`;
  const val = (o, e, k, p) => { const v = TR.now(o, key(e, k)); return v == null ? (e[k] ?? p.def) : v; };
  const setv = (o, e, k, v) => { TR.set(o, key(e, k), v); SB.bump(); };
  /** A canvas sized for the screen; draw(c, w, h) paints it in CSS pixels. */
  function canvas(cls, wCss, hCss, draw) {
    const cv = h('canvas.' + cls); const paint = () => { const r = dpr(), w = cv.clientWidth || wCss, hh = cv.clientHeight || hCss; cv.width = Math.round(w * r); cv.height = Math.round(hh * r); const c = cv.getContext('2d'); c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, hh); draw(c, w, hh); };
    cv.style.width = '100%'; cv.style.height = hCss + 'px'; cv._paint = paint; requestAnimationFrame(paint); return cv;
  }
  const at = (cv, ev) => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) / Math.max(1, r.width), (ev.clientY - r.top) / Math.max(1, r.height), r]; };
  /** Drag on a canvas: down(x, y) → move(x, y, outside) → up(). */
  function drag(cv, down, move, up) {
    cv.addEventListener('pointerdown', ev => { if (ev.button > 0) return; ev.preventDefault(); const [x, y] = at(cv, ev); if (down(x, y, ev) === false) return; cv.setPointerCapture(ev.pointerId);
      const mv = e2 => { const [x2, y2, r] = at(cv, e2); move(x2, y2, e2.clientX < r.left - 30 || e2.clientX > r.right + 30 || e2.clientY < r.top - 30 || e2.clientY > r.bottom + 30); };
      const fin = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', fin); cv.removeEventListener('pointercancel', fin); up(); };
      cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin); });
  }
  // ---------- the picture's histogram (without this effect), for the Curves and Levels backgrounds
  let hcache = { k: '', v: null };
  function histogram(e) {
    const k = `${e.id}:${SB.stamp >> 3}:${S.time}`; if (hcache.k === k) return hcache.v;
    const p = S.project, cv = document.createElement('canvas'), w = 192, hh = Math.max(1, Math.round(192 * p.h / p.w)); cv.width = w; cv.height = hh; const c = cv.getContext('2d', { willReadFrequently: true });
    const was = e.on; e.on = false; try { SB.scene.render(c, S.time, w / p.w); } catch (er) { /* no picture */ } finally { e.on = was; }
    const d = c.getImageData(0, 0, w, hh).data, H = { all: new Float32Array(256), r: new Float32Array(256), g: new Float32Array(256), b: new Float32Array(256) };
    for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; H.r[d[i]]++; H.g[d[i + 1]]++; H.b[d[i + 2]]++; H.all[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++; }
    for (const ch in H) { const a = H[ch]; let m = 0; for (let i = 1; i < 255; i++) m = Math.max(m, a[i]); m = m || 1; for (let i = 0; i < 256; i++) a[i] = Math.min(1, Math.sqrt(a[i] / m)); }
    hcache = { k, v: H }; return H;
  }
  const CHC = { all: '#24213F', r: '#E0453A', g: '#2FA84F', b: '#3A6FE0' };
  /** The panel's text color (light in dark mode): the RGB curve and the outlines use it. */
  const inkOf = el => { const c = el && el.isConnected ? getComputedStyle(el).color : ''; return c || '#24213F'; };
  function drawHist(c, w, hh, H, col) { c.fillStyle = col; c.beginPath(); c.moveTo(0, hh); for (let i = 0; i < 256; i++) c.lineTo(i / 255 * w, hh - H[i] * hh * 0.92); c.lineTo(w, hh); c.closePath(); c.fill(); }

  // ---------- Curves: a box with the curve; click to add a point, drag to move, drag it out (or double-click) to remove
  const chOf = {}; // the channel shown, per effect (kept while the panel is redrawn)
  function curves(o, e) {
    const PF = SB.pxFilters, data = () => { const c = PF.curveOf(e); return { all: c.all.map(q => q.slice()), r: c.r.map(q => q.slice()), g: c.g.map(q => q.slice()), b: c.b.map(q => q.slice()) }; };
    let cur = data(), ch = chOf[e.id] || 'all', dragI = -1, gone = false; const read = h('span.fxw-read', null, 'Click the curve to add a point · drag a point off to remove it');
    const save = () => { e.curve = cur; delete e.c0; SB.bump(); };
    const cv = canvas('fxw-curves', 220, 220, (c, w, hh) => {
      c.fillStyle = 'rgba(127,127,127,.06)'; c.fillRect(0, 0, w, hh); try { drawHist(c, w, hh, histogram(e)[ch], ch === 'all' ? 'rgba(120,120,140,.22)' : CHC[ch] + '30'); } catch (er) { /* none */ }
      c.strokeStyle = 'rgba(127,127,127,.28)'; c.lineWidth = 1; c.beginPath(); for (let i = 1; i < 4; i++) { c.moveTo(i * w / 4, 0); c.lineTo(i * w / 4, hh); c.moveTo(0, i * hh / 4); c.lineTo(w, i * hh / 4); } c.stroke();
      c.setLineDash([3, 3]); c.beginPath(); c.moveTo(0, hh); c.lineTo(w, 0); c.stroke(); c.setLineDash([]);
      const line = (pts, col, wd) => { const f = PF.curveFn(pts); c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); for (let i = 0; i <= 96; i++) { const x = i / 96, y = U.clamp(f(x), 0, 1); i ? c.lineTo(x * w, (1 - y) * hh) : c.moveTo(x * w, (1 - y) * hh); } c.stroke(); };
      for (const k of ['all', 'r', 'g', 'b']) if (k !== ch && (cur[k].length > 2 || cur[k].some(([x, y]) => Math.abs(x - y) > 1e-3))) { c.globalAlpha = 0.45; line(cur[k], k === 'all' ? inkOf(cv) : CHC[k], 1.2); c.globalAlpha = 1; }
      const ink = ch === 'all' ? inkOf(cv) : CHC[ch]; line(cur[ch], ink, 2);
      cur[ch].forEach(([x, y], i) => { c.fillStyle = i === dragI ? ink : '#fff'; c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.rect(x * w - 4, (1 - y) * hh - 4, 8, 8); c.fill(); c.stroke(); });
    });
    cv.style.aspectRatio = '1'; cv.style.height = 'auto'; cv.style.maxWidth = '240px';
    const paint = () => cv._paint(), show = (x, y) => read.textContent = `Input ${Math.round(x * 255)} → Output ${Math.round(y * 255)}`;
    drag(cv, (x, y) => {
      const P = cur[ch], r = cv.getBoundingClientRect(), near = P.findIndex(([px, py]) => Math.hypot((px - x) * r.width, (1 - py - y) * r.height) < 9);
      if (near >= 0) dragI = near; else { P.push([U.clamp(x, 0, 1), U.clamp(1 - y, 0, 1)]); P.sort((a, b) => a[0] - b[0]); dragI = P.findIndex(q => q[0] === U.clamp(x, 0, 1)); }
      gone = false; save(); paint(); show(P[dragI][0], P[dragI][1]);
    }, (x, y, out) => {
      const P = cur[ch], i = dragI; if (i < 0) return; const end = i === 0 || i === P.length - 1;
      gone = out && !end && P.length > 2; const lo = i > 0 ? P[i - 1][0] + 0.01 : 0, hi = i < P.length - 1 ? P[i + 1][0] - 0.01 : 1;
      P[i] = [U.r3(U.clamp(x, lo, hi)), U.r3(U.clamp(1 - y, 0, 1))]; cv.style.opacity = gone ? 0.55 : 1; save(); paint(); show(P[i][0], P[i][1]);
    }, () => { if (gone && dragI >= 0) { cur[ch].splice(dragI, 1); save(); } dragI = -1; gone = false; cv.style.opacity = 1; paint(); SB.commit(); });
    cv.addEventListener('dblclick', ev => { const [x, y] = at(cv, ev), P = cur[ch], r = cv.getBoundingClientRect(), i = P.findIndex(([px, py]) => Math.hypot((px - x) * r.width, (1 - py - y) * r.height) < 9); if (i > 0 && i < P.length - 1) { P.splice(i, 1); save(); paint(); SB.commit(); } });
    const tabs = W.seg(ch, [['all', 'RGB'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']], v => { ch = chOf[e.id] = v; tabs.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', ['all', 'r', 'g', 'b'][i] === v)); paint(); });
    return h('div.fxw.fxw-curvebox', null, h('div.fxw-top', null, tabs, W.btn('Reset', () => { cur[ch] = [[0, 0], [1, 1]]; save(); paint(); SB.commit(); }, { cls: 'sm ghost', title: 'This channel back to a straight line' })), cv, read);
  }

  // ---------- Levels: input black, midtones and white under the histogram; output black and white under a gradient
  function levels(o, e, k, p, d) {
    const P = d.params, g = n => +val(o, e, n, P[n]), ch = e.ch || 'all';
    const gx = () => { const a = g('inB'), b = g('inW'); return a + (b - a) * Math.pow(0.5, g('gamma')); }; // where the gray triangle sits
    const tri = (c, x, y, fill) => { c.fillStyle = fill; c.strokeStyle = fill === '#111' ? inkOf(inCv) : '#555'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 6, y + 9); c.lineTo(x + 6, y + 9); c.closePath(); c.fill(); c.stroke(); };
    const IN = 7, X = (w, v) => IN + v / 255 * (w - 2 * IN), V = (cv, x) => U.clamp(((x * (cv.clientWidth || 240)) - IN) / Math.max(1, (cv.clientWidth || 240) - 2 * IN), 0, 1) * 255; // the bars sit a little in, so the end triangles show whole
    const inCv = canvas('fxw-levels', 240, 86, (c, w, hh) => { const top = hh - 14; c.fillStyle = 'rgba(127,127,127,.07)'; c.fillRect(IN, 0, w - 2 * IN, top);
      try { c.save(); c.translate(IN, 0); drawHist(c, w - 2 * IN, top, histogram(e)[ch], ch === 'all' ? 'rgba(90,90,110,.5)' : CHC[ch] + '99'); c.restore(); } catch (er) { /* none */ }
      tri(c, X(w, g('inB')), top + 2, '#111'); tri(c, X(w, gx()), top + 2, '#888'); tri(c, X(w, g('inW')), top + 2, '#fff'); });
    const outCv = canvas('fxw-levels-out', 240, 30, (c, w, hh) => { const gr = c.createLinearGradient(IN, 0, w - IN, 0); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#fff'); c.fillStyle = gr; c.fillRect(IN, 0, w - 2 * IN, 12);
      tri(c, X(w, g('outB')), 15, '#111'); tri(c, X(w, g('outW')), 15, '#fff'); });
    const num = (n, opt) => W.num(Math.round(g(n) * (n === 'gamma' ? 100 : 1)) / (n === 'gamma' ? 100 : 1), Object.assign({ change: v => { setv(o, e, n, +v); SB.commit(); } }, opt));
    let which = null;
    drag(inCv, x => { const v = V(inCv, x), c = [['inB', g('inB')], ['gray', gx()], ['inW', g('inW')]].sort((a, b) => Math.abs(a[1] - v) - Math.abs(b[1] - v)); which = c[0][0]; }, x => {
      const v = V(inCv, x), a = g('inB'), b = g('inW');
      if (which === 'inB') setv(o, e, 'inB', Math.round(U.clamp(v, 0, b - 2))); else if (which === 'inW') setv(o, e, 'inW', Math.round(U.clamp(v, a + 2, 255)));
      else { const u = U.clamp((v - a) / Math.max(1, b - a), 0.01, 0.99); setv(o, e, 'gamma', U.r2(U.clamp(Math.log(u) / Math.log(0.5), 0.1, 4))); }
      inCv._paint(); }, () => SB.commit());
    drag(outCv, x => { const v = V(outCv, x); which = Math.abs(v - g('outB')) <= Math.abs(v - g('outW')) ? 'outB' : 'outW'; }, x => { setv(o, e, which, Math.round(V(outCv, x))); outCv._paint(); }, () => SB.commit());
    const chSel = W.select(ch, [['all', 'RGB'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']], v => { e.ch = v; SB.commit(); }, 'Channel');
    return h('div.fxw.fxw-levelbox', null, h('div.fxw-top', null, h('span.fxw-lab', null, 'Channel'), chSel, W.btn('Reset', () => { ['inB', 'gamma', 'inW', 'outB', 'outW'].forEach(n => setv(o, e, n, P[n].def)); SB.commit(); }, { cls: 'sm ghost' })),
      h('div.fxw-lab', null, 'Input'), inCv, h('div.fxw-nums', null, num('inB', { min: 0, max: 253, step: 1, label: 'Input black' }), num('gamma', { min: 0.1, max: 4, step: 0.01, label: 'Midtones' }), num('inW', { min: 2, max: 255, step: 1, label: 'Input white' })),
      h('div.fxw-lab', null, 'Output'), outCv, h('div.fxw-nums.two', null, num('outB', { min: 0, max: 255, step: 1, label: 'Output black' }), num('outW', { min: 0, max: 255, step: 1, label: 'Output white' })));
  }

  // ---------- a pad for a center (X and Y in % of the screen)
  function pad(o, e, k, p, d) {
    const k2 = p.pair, P2 = d.params[k2], get = () => [+val(o, e, k, p), +val(o, e, k2, P2)], pr = S.project;
    const cv = canvas('fxw-pad', 160, Math.round(160 * pr.h / pr.w), (c, w, hh) => { const [x, y] = get(), m = 0.25; // the screen in the middle, room around it (the center can be off screen)
      const X = v => (m + (v / 100) * (1 - 2 * m)) * w, Y = v => (m + (v / 100) * (1 - 2 * m)) * hh;
      c.fillStyle = 'rgba(127,127,127,.08)'; c.fillRect(0, 0, w, hh); c.fillStyle = 'rgba(127,127,127,.18)'; c.fillRect(X(0), Y(0), X(100) - X(0), Y(100) - Y(0));
      c.strokeStyle = 'rgba(127,127,127,.5)'; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(X(x), 0); c.lineTo(X(x), hh); c.moveTo(0, Y(y)); c.lineTo(w, Y(y)); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#fff'; c.strokeStyle = '#6E56CF'; c.lineWidth = 2; c.beginPath(); c.arc(X(x), Y(y), 6, 0, Math.PI * 2); c.fill(); c.stroke(); });
    const to = (x, y) => { const m = 0.25; return [Math.round(U.clamp((x - m) / (1 - 2 * m) * 100, -50, 150)), Math.round(U.clamp((y - m) / (1 - 2 * m) * 100, -50, 150))]; };
    drag(cv, (x, y) => { const [a, b] = to(x, y); setv(o, e, k, a); setv(o, e, k2, b); cv._paint(); }, (x, y) => { const [a, b] = to(x, y); setv(o, e, k, a); setv(o, e, k2, b); cv._paint(); }, () => SB.commit());
    cv.addEventListener('dblclick', () => { setv(o, e, k, 50); setv(o, e, k2, 50); SB.commit(); });
    const [x, y] = get();
    return h('div.fxw.fxw-padbox', null, h('div.fxw-top', null, h('span.fxw-lab', null, p.label), h('span.fxw-read', null, `X ${Math.round(x)}% · Y ${Math.round(y)}% (double-click: middle)`)), cv);
  }

  // ---------- an angle: a small dial beside the slider row r (drag it round)
  function angle(o, e, k, p, r) {
    const sz = 30, cv = h('canvas.fxw-dial', { width: sz * 2, height: sz * 2, title: 'Drag round to set the angle' }); cv.style.width = cv.style.height = sz + 'px';
    const paint = () => { const c = cv.getContext('2d'), a = (+val(o, e, k, p) || 0) * Math.PI / 180; c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, sz, sz);
      c.strokeStyle = 'rgba(127,127,127,.6)'; c.lineWidth = 1.5; c.beginPath(); c.arc(sz / 2, sz / 2, sz / 2 - 2, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = '#6E56CF'; c.lineWidth = 2; c.lineCap = 'round'; c.beginPath(); c.moveTo(sz / 2, sz / 2); c.lineTo(sz / 2 + Math.cos(a) * (sz / 2 - 4), sz / 2 + Math.sin(a) * (sz / 2 - 4)); c.stroke(); };
    paint();
    drag(cv, () => {}, (x, y) => { let a = Math.atan2(y - 0.5, x - 0.5) * 180 / Math.PI; while (a < p.min) a += 360; while (a > p.max) a -= 360; a = U.clamp(Math.round(a), p.min, p.max); setv(o, e, k, a); paint(); }, () => SB.commit());
    const slot = r.querySelector('input[type=range]'); (slot && slot.parentElement ? slot.parentElement : r).appendChild(cv);
  }
  SB.fxWidgets = { curves, levels, pad, angle, histogram };
})(window.SB);

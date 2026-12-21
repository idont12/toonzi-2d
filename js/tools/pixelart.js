/* Pixel art.
   A screen can be pixel art (the Project / This screen panel › Pixel art; S.project.pixel = { on, w, hard }):
   it is drawn at w pixels across (and as many down as its shape needs), then shown big with no smoothing, so every
   layer (shapes, text, images, vector drawings, particles) turns into pixels on the same grid, on the stage and in
   every export. hard: each pixel is fully on or off (no soft, half-see-through edges).
   The Pixel brush (tool 'pixel', Shift+B) paints the squares of a Pixel art layer (type 'pixels'):
     frames[i].px = { 'x,y': color }   one entry per painted square, frame by frame like a drawing
     o.cs                              the size of a square in the layer's own units (the screen's pixel size when made)
   Modes: Draw, Erase, Fill. Shift (or the Straight switch on touch screens) keeps a stroke level or upright.
   Fill (and the Fill tool, G, and the Gradient tool) fills the joined squares of one color of the selected layer, up to the
   edges of the screen: on an empty layer that is the whole screen. "All layers" fills what the screen shows instead
   (every layer: lines drawn with any tool hold it in).
   On a pixel art screen the Shape tool draws its shapes square by square on a Pixel art layer (Filled or Outline):
   PX.shapeCells(kind, a, b, { even, outline }).
   Alt-click picks a color. The Eraser tool erases squares too.
   The Gradient tool fills pixel art with an editable gradient (Normal, Dithering or Halftone; see below). */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, tree = SB.tree, W = SB.w, h = U.h, X = SB.xf, scene = SB.scene;
  const SIZES = [8, 16, 24, 32, 48, 64, 96, 128, 160, 192, 256, 320, 480, 640];

  const PX = SB.pixel = {
    SIZES,
    on: () => !!(S.project.pixel && S.project.pixel.on),
    /** The screen's pixel grid: w × h pixels, each cs screen units wide. */
    size(p = S.project) { const w = U.clamp(Math.round((p.pixel && p.pixel.w) || 160), 1, Math.max(1, Math.min(1024, Math.round(p.w)))); return { w, h: Math.max(1, Math.round(w * p.h / p.w)), cs: p.w / w }; }, // never finer than the screen itself
    /** The size of one square for the pixel brush: a pixel of the pixel art grid, or with pixel art off, one real pixel of the screen. */
    cell(p = S.project) { if (p.pixel && p.pixel.on) return PX.size(p).cs; const own = p === S.project && PX.ownerOf && PX.ownerOf(tree.sel()); return own ? p.w / PX.layerGrid(own).w : U.clamp(Math.round(S.pxCell || 1), 1, 256); }, // a Pixel layer (Look): its own grid's squares; else the brush's Pixel size (S.pxCell)
    set(v) { S.project.pixel = Object.assign({ on: false, w: 160, hard: true }, S.project.pixel, v); SB.commit(); SB.invalidate('inspector', 'ctxbar'); SB.dirty(); },
  };

  // ---------- the screen filter: draw small, show big
  const R0 = scene.render, buf = document.createElement('canvas'), bgBuf = document.createElement('canvas'); let busy = false;
  const fit = (cv, w, h) => { if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const c = cv.getContext('2d', { willReadFrequently: true }); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h); return c; };
  /** A layer drawn smooth (not turned into the screen's pixels) on a pixel art screen: a reference picture or video
      (o.pxSmooth), or a perspective grid (a crisp drawing guide). */
  const isSm = x => !!x.pxSmooth || x.type === 'persp';
  /** Layers drawn smooth on a pixel art screen, back to front, split into runs:
      [{ smooth, set }]. One pixel run, no smooth layers: null. */
  function runs() {
    const leaves = []; (function walk(list) { for (let i = list.length - 1; i >= 0; i--) { const x = list[i]; if (x.hidden) continue; if (x.type === 'group') walk(x.children || []); else if (!x.isMask) leaves.push(x); } })(S.objects);
    if (!leaves.some(isSm)) return null; const out = [];
    for (const x of leaves) { const sm = isSm(x), last = out[out.length - 1]; if (last && last.smooth === sm) last.set.add(x); else out.push({ smooth: sm, set: new Set([x]) }); }
    return out;
  }
  /** Draw some layers small on a z.w × z.h grid (each pixel fully on or off when hard), then show them big with no smoothing. */
  let sharpNow = false;
  function pixelRun(self, ctx, t, sc, opt, leaf, z, hard) {
    const o = opt.origin || [0, 0], k = z.w / S.project.w, lc = fit(buf, z.w, z.h);
    busy = true; sharpNow = hard; try { R0.call(self, lc, t, k, Object.assign({}, opt, { origin: [0, 0], noBg: true, leaf })); } finally { busy = false; sharpNow = false; }
    if (hard) { const id = lc.getImageData(0, 0, z.w, z.h), d = id.data; for (let i = 3; i < d.length; i += 4) d[i] = d[i] < 110 ? 0 : 255; lc.putImageData(id, 0, 0); }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, o[0], o[1], S.project.w * sc, S.project.h * sc); ctx.restore();
  }
  /** True while layers are being drawn small with sharp edges: layer styles (the inner shadow) then cut their soft edges too. */
  PX.sharp = () => busy && sharpNow;
  /** A Pixel layer on a smooth screen (Look › Pixel layer: o.pxLayer, o.pxW pixels across the screen): its grid. */
  PX.layerGrid = x => { const p = S.project, w = U.clamp(Math.round((x && x.pxW) || 160), 1, Math.max(1, Math.min(1024, Math.round(p.w)))); return { w, h: Math.max(1, Math.round(w * p.h / p.w)) }; };
  /** Is o drawn as a Pixel layer (it, or a group it is in, has Pixel layer on)? Always false on a pixel art screen (everything is pixels there). */
  PX.isLayer = o => !PX.on() && !!o && (!!o.pxLayer || tree.ancestors(o).some(a => a.pxLayer));
  /** The layer whose Pixel layer setting o follows (o itself, or a group it is in), or null. */
  PX.ownerOf = o => PX.on() || !o ? null : o.pxLayer ? o : tree.ancestors(o).find(a => a.pxLayer) || null;
  /** On a smooth screen: the visible layers, back to front, in runs of plain layers and of Pixel layers (one grid each). null: no Pixel layer. */
  function layerRuns() {
    const leaves = []; let any = false;
    (function walk(list, px) { for (let i = list.length - 1; i >= 0; i--) { const x = list[i]; if (x.hidden) continue; const p = px || (x.pxLayer ? x : null); if (x.type === 'group') walk(x.children || [], p); else if (!x.isMask) { leaves.push([x, p]); if (p) any = true; } } })(S.objects, null);
    if (!any) return null; const out = [];
    for (const [x, p] of leaves) { const g = p ? PX.layerGrid(p) : null, key = g ? g.w + 'x' + g.h : '', last = out[out.length - 1]; if (last && last.key === key) last.set.add(x); else out.push({ key, grid: g, set: new Set([x]) }); }
    return out;
  }
  scene.render = function (ctx, t, sc, opt = {}) {
    if (busy || opt.noPixel) return R0.call(this, ctx, t, sc, opt);
    if (!PX.on()) { // a smooth screen: only layers with Pixel layer on are drawn in pixels, each on its own grid
      const rs = layerRuns(); if (!rs) return R0.call(this, ctx, t, sc, opt);
      if (!opt.noBg) { SB.stamp++; scene.drawBackground(ctx, t, sc, opt.origin || [0, 0]); }
      for (const r of rs) {
        const leaf = x => r.set.has(x) && (!opt.leaf || opt.leaf(x));
        if (r.grid) pixelRun(this, ctx, t, sc, opt, leaf, r.grid, true); else { ctx.save(); R0.call(this, ctx, t, sc, Object.assign({}, opt, { noBg: true, leaf })); ctx.restore(); }
      }
      return;
    }
    const z = PX.size(), o = opt.origin || [0, 0], k = z.w / S.project.w, rs = runs(), hard = S.project.pixel.hard !== false;
    if (!opt.noBg) { SB.stamp++; const bc = fit(bgBuf, z.w, z.h); scene.drawBackground(bc, t, k, [0, 0]); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(bgBuf, o[0], o[1], S.project.w * sc, S.project.h * sc); ctx.restore(); } // the background, in pixels too
    if (!rs) return pixelRun(this, ctx, t, sc, opt, opt.leaf, z, hard);
    for (const r of rs) { // in order, back to front: smooth layers drawn as they are, the rest in pixels
      const leaf = x => r.set.has(x) && (!opt.leaf || opt.leaf(x));
      if (r.smooth) { ctx.save(); R0.call(this, ctx, t, sc, Object.assign({}, opt, { noBg: true, leaf })); ctx.restore(); } else pixelRun(this, ctx, t, sc, opt, leaf, z, hard);
    }
  };

  // ---------- the Pixel art layer
  const cellsOf = k => { const n = k.indexOf(','); return [+k.slice(0, n), +k.slice(n + 1)]; };
  SB.types.add({
    id: 'pixels', label: 'Pixel art', icon: 'pixel', color: '--c-draw', visual: true, frames: true, fx: true,
    defaults: () => ({ play: 'library', cs: PX.cell() }),
    bounds(o) { const b = U.emptyBox(), cs = o.cs || 1; for (const f of o.frames || []) for (const k in f.px || {}) { const [i, j] = cellsOf(k); U.growBox(b, i * cs, j * cs); U.growBox(b, (i + 1) * cs, (j + 1) * cs); } return U.boxOk(b) ? b : null; },
    draw(c, v, fr) {
      const px = fr && fr.px; if (!px) return; const cs = v.cs || 1, by = new Map();
      for (const k in px) { const col = px[k]; if (!by.has(col)) by.set(col, []); by.get(col).push(k); }
      for (const [col, ks] of by) { c.fillStyle = col; c.beginPath(); for (const k of ks) { const [i, j] = cellsOf(k); c.rect(i * cs, j * cs, cs + 0.05, cs + 0.05); } c.fill(); } // a hair over, so no seams show between squares
    },
    hit(o, l, fi) { const f = o.frames && o.frames[fi], cs = o.cs || 1; return !!(f && f.px && f.px[Math.floor(l.x / cs) + ',' + Math.floor(l.y / cs)]); },
  });

  // ---------- morphing between two frames of a Pixel art layer (a Frame keyframe with Morph on, like a drawing's)
  // Each color's squares become a distance field (how far inside or outside each square is). Part-way, the two frames'
  // fields blend, slid and stretched along the way the color's middle and size change, and a square takes the color it is deepest inside. So
  // shapes grow, shrink, split and travel, and the in-betweens stay crisp squares. A color found in only one frame is
  // paired with the nearest such color of the other (their squares swap through an ordered dither); else it shrinks or grows.
  const BIG = 1e20;
  function edt1(f, n, d, v, z) {
    let k = 0; v[0] = 0; z[0] = -BIG; z[1] = BIG;
    for (let q = 1; q < n; q++) { let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); while (s <= z[k] && k > 0) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); } k++; v[k] = q; z[k] = s; z[k + 1] = BIG; }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  }
  /** Squared distance from every square of a w×h grid to the nearest square where feat is 1. */
  function edt(feat, w, h) {
    const n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), out = new Float64Array(w * h);
    for (let i = 0; i < w * h; i++) out[i] = feat[i] ? 0 : BIG;
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = out[y * w + x]; edt1(f, h, d, v, z); for (let y = 0; y < h; y++) out[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = out[y * w + x]; edt1(f, w, d, v, z); for (let x = 0; x < w; x++) out[y * w + x] = d[x]; }
    return out;
  }
  const fieldMemo = new WeakMap();
  const sigOf = px => { let t = 0, n = 0; for (const k in px) { n++; const c = px[k] || ''; let q = 7; for (let i = 0; i < k.length; i++) q = (q * 33 + k.charCodeAt(i)) | 0; for (let i = 0; i < c.length; i++) q = (q * 33 + c.charCodeAt(i)) | 0; t = (t + q * 2654435761) | 0; } return n + ':' + t; };
  /** The distance fields of one frame, by color: { sig, box: [i0, j0, i1, j1], by: Map(color → { F, x0, y0, w, h, cx, cy, n }) }. */
  function fieldsOf(fr) {
    const px = fr.px || {}, sig = sigOf(px), m = fieldMemo.get(fr); if (m && m.sig === sig) return m;
    const groups = new Map(); let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (const k in px) { const c = px[k]; if (!c) continue; const [i, j] = cellsOf(k); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(i, j); if (i < i0) i0 = i; if (j < j0) j0 = j; if (i > i1) i1 = i; if (j > j1) j1 = j; }
    const by = new Map();
    for (const [c, L] of groups) {
      let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity, sx = 0, sy = 0; const n = L.length / 2;
      for (let q = 0; q < L.length; q += 2) { const i = L[q], j = L[q + 1]; sx += i; sy += j; if (i < a0) a0 = i; if (j < b0) b0 = j; if (i > a1) a1 = i; if (j > b1) b1 = j; }
      const x0 = a0 - 2, y0 = b0 - 2, w = a1 - a0 + 5, hh = b1 - b0 + 5, inside = new Uint8Array(w * hh), outside = new Uint8Array(w * hh).fill(1);
      for (let q = 0; q < L.length; q += 2) { const p = (L[q + 1] - y0) * w + (L[q] - x0); inside[p] = 1; outside[p] = 0; }
      const dIn = edt(outside, w, hh), dOut = edt(inside, w, hh), F = new Float32Array(w * hh);
      for (let p = 0; p < w * hh; p++) F[p] = inside[p] ? -(Math.sqrt(dIn[p]) - 0.5) : Math.sqrt(dOut[p]) - 0.5;
      by.set(c, { F, x0, y0, w, h: hh, cx: sx / n, cy: sy / n, n, bw: a1 - a0 + 1, bh: b1 - b0 + 1 });
    }
    const r = { sig, box: isFinite(i0) ? [i0, j0, i1, j1] : null, by }; fieldMemo.set(fr, r); return r;
  }
  /** A field's value at (x, y) in squares: inside < 0. Off its grid: the nearest edge value plus the distance to it. */
  function sample(G, x, y) {
    const lx = x - G.x0, ly = y - G.y0, cx = U.clamp(lx, 0, G.w - 1), cy = U.clamp(ly, 0, G.h - 1), ex = Math.hypot(lx - cx, ly - cy);
    const xa = Math.floor(cx), ya = Math.floor(cy), xb = Math.min(G.w - 1, xa + 1), yb = Math.min(G.h - 1, ya + 1), fx = cx - xa, fy = cy - ya, F = G.F;
    const top = F[ya * G.w + xa] * (1 - fx) + F[ya * G.w + xb] * fx, bot = F[yb * G.w + xa] * (1 - fx) + F[yb * G.w + xb] * fx; return top * (1 - fy) + bot * fy + ex;
  }
  const morphMemo = new Map();
  /** The squares of o part-way (u) from frame a to frame b: { 'i,j': color }. */
  PX.morph = (o, a, b, u) => {
    const fa = o.frames[a] || { px: {} }, fb = o.frames[b] || { px: {} }, A = fieldsOf(fa), B = fieldsOf(fb), key = o.id + ':' + a + ':' + b + ':' + Math.round(u * 240) + ':' + A.sig + ':' + B.sig;
    if (morphMemo.has(key)) return morphMemo.get(key);
    const items = [], ua = [], ub = [];
    for (const [c, G] of A.by) if (B.by.has(c)) items.push({ ga: G, gb: B.by.get(c), ca: c, cb: c }); else ua.push([c, G]);
    for (const [c, G] of B.by) if (!A.by.has(c)) ub.push([c, G]);
    const pairs = []; ua.forEach(([c, G], x) => ub.forEach(([d, H], y) => pairs.push([Math.hypot(G.cx - H.cx, G.cy - H.cy) + Math.abs(G.n - H.n) * 0.01, x, y]))); pairs.sort((p, q) => p[0] - q[0]);
    const usedA = new Set(), usedB = new Set(); for (const [, x, y] of pairs) { if (usedA.has(x) || usedB.has(y)) continue; usedA.add(x); usedB.add(y); items.push({ ga: ua[x][1], gb: ub[y][1], ca: ua[x][0], cb: ub[y][0] }); }
    ua.forEach(([c, G], x) => { if (!usedA.has(x)) items.push({ ga: G, gb: null, ca: c, cb: c }); }); ub.forEach(([c, G], y) => { if (!usedB.has(y)) items.push({ ga: null, gb: G, ca: c, cb: c }); });
    const out = {}, bx = A.box && B.box ? [Math.min(A.box[0], B.box[0]), Math.min(A.box[1], B.box[1]), Math.max(A.box[2], B.box[2]), Math.max(A.box[3], B.box[3])] : A.box || B.box;
    if (bx) {
      const ABSENT = 4;
      items.forEach(it => { // where the color's middle is and how big it is part-way; each frame's field is read stretched to that size
        const g = it.ga && it.gb; it.Cx = g ? U.lerp(it.ga.cx, it.gb.cx, u) : 0; it.Cy = g ? U.lerp(it.ga.cy, it.gb.cy, u) : 0;
        if (g) { const W = U.lerp(it.ga.bw, it.gb.bw, u), H = U.lerp(it.ga.bh, it.gb.bh, u); it.ax = it.ga.bw / W; it.ay = it.ga.bh / H; it.bx = it.gb.bw / W; it.by = it.gb.bh / H; it.ka = Math.sqrt(1 / (it.ax * it.ay)); it.kb = Math.sqrt(1 / (it.bx * it.by)); }
      });
      for (let j = bx[1]; j <= bx[3]; j++) for (let i = bx[0]; i <= bx[2]; i++) {
        let best = 0, pick = null;
        for (const it of items) {
          let va = ABSENT, vb = ABSENT;
          if (it.ga && it.gb) { va = sample(it.ga, it.ga.cx + (i - it.Cx) * it.ax, it.ga.cy + (j - it.Cy) * it.ay) * it.ka; vb = sample(it.gb, it.gb.cx + (i - it.Cx) * it.bx, it.gb.cy + (j - it.Cy) * it.by) * it.kb; }
          else if (it.ga) va = sample(it.ga, i, j); else vb = sample(it.gb, i, j);
          const val = va * (1 - u) + vb * u;
          if (val < best) { best = val; pick = it; }
        }
        if (pick) out[i + ',' + j] = pick.ca === pick.cb ? pick.ca : (BAYER[((j & 3) << 2) | (i & 3)] + 0.5) / 16 < u ? pick.cb : pick.ca;
      }
    }
    if (morphMemo.size > 96) morphMemo.delete(morphMemo.keys().next().value); morphMemo.set(key, out); return out;
  };

  // ---------- painting
  const ok = o => o && o.type === 'pixels' && !tree.locked(o) && !tree.hidden(o) && !(SB.rigLib && SB.rigLib.isInstance(o)); // not a Library instance (its master is edited)
  /** The Pixel art layer to paint on: the selected one, the one under the pointer, or a new one (at the screen's corner, so its squares sit on the screen's grid). */
  function target(P, create) {
    let o = tree.sel(); if (ok(o) || vecOk(o)) return o; // a Pixel art layer: its squares; a vector drawing: squares that become shapes
    if (P) { const hit = scene.hit(P); if (ok(hit)) { tree.select([hit.id]); return hit; } }
    if (!create) return null;
    o = tree.make('draw'); o._fresh = true; tree.add(o); tree.select([o.id]); return o; // a normal vector drawing (no Pixel art layer made for you)
  }
  /** A vector drawing the Pixel brush can paint squares on (they become filled shapes, one per stroke). */
  const vecOk = o => o && o.type === 'draw' && !tree.locked(o) && !tree.hidden(o) && !(SB.rigLib && SB.rigLib.isInstance(o));
  /** The brush's square on a vector drawing, in its own units (Pixel size is in screen pixels). */
  const vecCell = o => { const M = X.world(o); return PX.cell() / (Math.hypot(M.a, M.b) || 1); };
  /** Painting squares on a vector drawing: collected while you drag (d.fr.px), made into shapes when you let go. */
  function vecDown(o, P, e, mode) {
    if (mode === 'fill') { const f = SB.tools.get('fill'); return (f._vecDown || f.down).call(f, P, e); } // the vector Fill tool
    if (mode !== 'erase') SB.frames.autoFrame(o); const tg = SB.frames.current(o); if (!tg) return;
    const cs = vecCell(o), tmp = { px: {} }, mx = mirrorOf(o), [i, j] = cellAt(o, P, cs);
    MX = mx; MO = cs; stamp(tmp, i, j, false, S.brush.color); MX = null;
    SB.tool.drag = { kind: 'pixel', vec: true, o, fr: tmp, target: tg, erase: mode === 'erase', cs, col: S.brush.color, last: [i, j], start: [i, j], mx }; SB.dirty();
  }
  /** The squares of a vector stroke as areas (polygon-clipping), in the drawing's own units. */
  const cellsArea = (keys, cs) => keys.map(k => { const [i, j] = cellsOf(k), x = i * cs, y = j * cs; return [[[x, y], [x + cs, y], [x + cs, y + cs], [x, y + cs], [x, y]]]; }); // square by square (a ring of squares keeps its middle)
  /** Let go on a vector drawing: the squares become one filled shape, or (Erase) are cut out of its filled shapes. */
  function vecUp(d) {
    const keys = Object.keys(d.fr.px), fr = d.target, cs = d.cs; if (!keys.length || !fr) return SB.dirty();
    if (!d.erase) {
      const subs = outlineOf(keys).map(L => SB.paths.poly(L.map(v => U.r2(v * cs)), true)); if (!subs.length) return SB.dirty();
      (fr.strokes || (fr.strokes = [])).push({ b: 1, subs, c: '#24213F', s: 0, fc: d.col, fr: 'evenodd', pxs: U.r2(cs) }); SB.commit(); return;
    }
    const PC = window.polygonClipping; if (!PC || !SB.bool) return SB.toast('Erasing squares from shapes needs the shape maths, which did not load.');
    let E = null; try { const sq = cellsArea(keys, cs), parts = []; for (let k = 0; k < sq.length; k += 400) parts.push(PC.union(...sq.slice(k, k + 400))); E = parts.length > 1 ? PC.union(...parts) : parts[0]; } catch (err) { E = null; } if (!E || !E.length) return SB.dirty();
    let n = 0; const keep = [];
    for (const st of fr.strokes || []) {
      if (st.er || !((st.b && st.fc && !(st.s > 0)) || st.f)) { keep.push(st); continue; } // filled shapes only: lines keep (use the Eraser for them)
      let A = null, R = null; try { A = SB.bool.areaOf(st); R = A && A.length ? PC.difference(A, E) : null; } catch (err) { R = null; }
      if (!R) { keep.push(st); continue; }
      const same = JSON.stringify(R) === JSON.stringify(A); if (same) { keep.push(st); continue; }
      n++; if (!R.length) continue; // all of it erased
      const rings = R.flat(), subs = rings.map(r => SB.paths.poly(r.slice(0, -1).flat().map(U.r2), true));
      if (st.f) { st.loops = rings.map(r => r.slice(0, -1).flat().map(U.r2)); } else { st.subs = subs; st.fr = 'evenodd'; }
      keep.push(st);
    }
    if (!n) return SB.dirty(); fr.strokes = keep; SB.commit();
  }
  /** Pixel art is a drawing with Pixel layer on (Look): an older Pixel art layer (type 'pixels') becomes one when a project
      opens. Its squares become filled shapes, one per color and frame, on a grid as fine as its squares were. */
  PX.fromOld = o => {
    if (!o || o.type !== 'pixels') return false; const cs = o.cs || 1;
    o.frames = (o.frames && o.frames.length ? o.frames : [{ px: {} }]).map(fr => {
      const by = new Map(); for (const k in fr.px || {}) { const c = fr.px[k]; if (!c) continue; if (!by.has(c)) by.set(c, []); by.get(c).push(k); }
      const strokes = [...by].map(([c, ks]) => ({ b: 1, subs: outlineOf(ks).map(L => SB.paths.poly(L.map(v => U.r2(v * cs)), true)), c: '#24213F', s: 0, fc: c, fr: 'evenodd', pxs: U.r2(cs) })).filter(st => st.subs.length);
      const f = Object.assign({}, fr, { strokes: (fr.strokes || []).concat(strokes) }); delete f.px; delete f.pg; return f;
    });
    o.type = 'draw'; delete o.cs; if (!PX.on()) { o.pxLayer = true; o.pxW = U.clamp(Math.round(S.project.w / (cs * Math.abs(o.scale || 1))), 1, 1024); }
    return true;
  };
  /** Every older Pixel art layer in the project (all screens, the Library) becomes a drawing with Pixel layer on. */
  PX.migrateAll = () => {
    let n = 0; const walk = l => { for (const o of l || []) { if (PX.fromOld(o)) n++; if (o.children) walk(o.children); } };
    SB.screens.sync(); SB.screens.list().forEach(sc => walk(sc.id === S.scr ? S.objects : sc.objects)); (S.doc.rigs || []).forEach(e => walk(e.objects));
    if (n) tree.reindex(); return n;
  };
  /** Older code asked for a new Pixel art layer: a new drawing with Pixel layer on. */
  PX.addLayer = () => {
    const o = tree.make('draw', { name: 'Pixel drawing ' + (tree.all().filter(x => x.pxLayer).length + 1) }); if (!PX.on()) { o.pxLayer = true; o.pxW = PX.layerGrid(null).w; }
    tree.add(o); tree.select([o.id]); return o;
  };
  PX.addLayerOld = () => {
    const q = tree.ctx(), c = q ? X.world(q).inverse().transformPoint(U.pt(0, 0)) : { x: 0, y: 0 }, n = tree.all().filter(x => x.type === 'pixels').length + 1;
    const o = tree.make('pixels', { name: 'Pixel art ' + n, x: U.r1(c.x), y: U.r1(c.y), ax: 0, ay: 0, cs: PX.cell(), frames: [{ strokes: [], px: {} }] });
    tree.rootList().unshift(o); tree.reindex(); tree.select([o.id]); return o;
  };
  /** Square under stage point P in o's grid. */
  const cellAt = (o, P, cs = o.cs || 1) => { const l = o.warp ? SB.tool.space(o).toLocal(P) : X.world(o).inverse().transformPoint(U.pt(P.x, P.y)); return [Math.floor(l.x / cs), Math.floor(l.y / cs)]; };
  const brush = () => U.clamp(Math.round(S.pxSize || 1), 1, 32);
  /** Mirror: the matrix that takes a point of o's own space to its mirror image (null when the mirror is off). */
  const mirrorOf = o => { if (!SB.mirror || !SB.mirror.active()) return null; const Wm = X.world(o); return Wm.inverse().multiply(SB.mirror.stageMatrix()).multiply(Wm); };
  let MX = null, MO = null; // while painting: the mirror matrix and the layer's square size
  /** The square that mirrors square (x, y): its middle, mirrored. */
  const twin = (x, y) => { const cs = MO || 1, q = MX.transformPoint(U.pt((x + 0.5) * cs, (y + 0.5) * cs)); return [Math.floor(q.x / cs), Math.floor(q.y / cs)]; };
  function stamp(fr, i, j, erase, col) {
    const n = brush(), a = Math.floor((n - 1) / 2), px = fr.px || (fr.px = {});
    const put = (x, y) => { const k = x + ',' + y; if (erase) delete px[k]; else px[k] = col; };
    for (let y = j - a; y < j - a + n; y++) for (let x = i - a; x < i - a + n; x++) { put(x, y); if (MX) put(...twin(x, y)); }
  }
  /** With the mirror on, a line on the pixel grid stays symmetric: snap the mirror line to the edges and middles of the squares. */
  function snapMirror(o) { const m = SB.mirror.state, cs = (o && o.cs) || PX.cell(), half = cs / 2; m.x = Math.round(m.x / half) * half; m.y = Math.round(m.y / half) * half; }
  /** Every square from (i0, j0) to (i1, j1), so a quick stroke has no gaps. */
  function line(fr, i0, j0, i1, j1, erase, col) {
    let dx = Math.abs(i1 - i0), dy = -Math.abs(j1 - j0), sx = i0 < i1 ? 1 : -1, sy = j0 < j1 ? 1 : -1, err = dx + dy, n = 0;
    for (;;) { stamp(fr, i0, j0, erase, col); if ((i0 === i1 && j0 === j1) || ++n > 4000) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; i0 += sx; } if (e2 <= dx) { err += dx; j0 += sy; } }
  }
  /** Fill: the joined squares of the clicked color (or the empty ones), up to the edges of the screen. */
  function flood(o, fr, i, j, col, keys) {
    const px = fr.px || (fr.px = {}), from = px[i + ',' + j] || null; if (from === col) return; // (col may be a function of the square: a gradient; keys collects the squares filled)
    const M = X.world(o).inverse(), cs = o.cs || 1, a = M.transformPoint(U.pt(0, 0)), b = M.transformPoint(U.pt(S.project.w, S.project.h));
    const x0 = Math.floor(Math.min(a.x, b.x) / cs), x1 = Math.ceil(Math.max(a.x, b.x) / cs) - 1, y0 = Math.floor(Math.min(a.y, b.y) / cs), y1 = Math.ceil(Math.max(a.y, b.y) / cs) - 1;
    const st = [[i, j]], seen = new Set(); let n = 0;
    const colAt = typeof col === 'function' ? col : null;
    while (st.length && n < 400000) { const [x, y] = st.pop(), k = x + ',' + y; if (seen.has(k) || x < x0 || x > x1 || y < y0 || y > y1 || (px[k] || null) !== from) continue; seen.add(k); px[k] = colAt ? colAt(x, y) : col; if (keys) keys.push(k); n++; st.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
  }
  /** Fill on a pixel art screen: the joined pixels of one color, as the screen shows them (every layer: lines drawn
      with the brush, shapes, text…), become squares of the Pixel art layer o. Returns how many. */
  function screenFill(o, fr, P, col, keys) {
    const z = PX.size(), sx = Math.floor(P.x / z.cs), sy = Math.floor(P.y / z.cs); if (sx < 0 || sy < 0 || sx >= z.w || sy >= z.h) return 0;
    const cv = document.createElement('canvas'); cv.width = z.w; cv.height = z.h; const c = cv.getContext('2d', { willReadFrequently: true });
    busy = true; try { R0.call(scene, c, S.time, z.w / S.project.w, { noBg: true }); } finally { busy = false; }
    const d = c.getImageData(0, 0, z.w, z.h).data, cut = S.project.pixel.hard !== false ? 110 : 8;
    const at = i => d[i * 4 + 3] < cut ? 0 : ((d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2]) + 1; // 0: empty
    const from = at(sy * z.w + sx), seen = new Uint8Array(z.w * z.h), st = [sy * z.w + sx], M = X.world(o).inverse(), cs = o.cs || 1, px = fr.px || (fr.px = {}); let n = 0;
    while (st.length) {
      const i = st.pop(); if (seen[i]) continue; seen[i] = 1; if (at(i) !== from) continue;
      const x = i % z.w, y = (i - x) / z.w, sx2 = (x + 0.5) * z.cs, sy2 = (y + 0.5) * z.cs, l = M.transformPoint(U.pt(sx2, sy2)), ci = Math.floor(l.x / cs), cj = Math.floor(l.y / cs), k = ci + ',' + cj; px[k] = typeof col === 'function' ? col(ci, cj) : col; if (keys) keys.push(k); n++;
      if (x > 0) st.push(i - 1); if (x < z.w - 1) st.push(i + 1); if (y > 0) st.push(i - z.w); if (y < z.h - 1) st.push(i + z.w);
    }
    return n;
  }
  /** Fill at stage point P on layer o: its own joined squares (the default), or what the screen shows (All layers). */
  const fillHere = (o, fr, P, col, keys) => PX.on() && S.pxFillAll ? screenFill(o, fr, P, col, keys) : (flood(o, fr, ...cellAt(o, P), col, keys), keys ? keys.length : 1);
  PX.fillAllCheck = () => W.check(!!S.pxFillAll, 'All layers', v => { S.pxFillAll = v; SB.invalidate('ctxbar'); }, { title: 'Fill what the screen shows (every layer holds it in), not only the selected layer\'s own squares' });
  function down(P, e, eraseTool) {
    const mode = eraseTool ? 'erase' : S.pxMode || 'draw', o = target(P, mode !== 'erase'); if (!o) return SB.toast('Select a drawing (or a Pixel art layer) to erase squares on.');
    if (!ok(o)) return vecDown(o, P, e, mode);
    if (Math.abs((o.cs || 1) - PX.cell()) > 1e-6 && !(o.frames || []).some(f => f.px && Object.keys(f.px).length)) o.cs = PX.cell(); // an empty layer takes the screen's squares (1 px brush = 1 screen pixel)
    const [i, j] = cellAt(o, P);
    if (e && e.altKey && !eraseTool) { const fr = SB.frames.current(o), c = fr && fr.px && fr.px[i + ',' + j]; if (c) { S.brush.color = c; SB.invalidate('ctxbar'); SB.toast('Color picked.'); } return; }
    if (mode !== 'erase') SB.frames.autoFrame(o); const fr = SB.frames.current(o); if (!fr) return;
    const mx = mirrorOf(o);
    if (mode === 'fill') { // a pixel art screen: fill what the screen shows; else this layer's own squares (with the mirror: its mirror image too)
      const fillAt = Q => fillHere(o, fr, Q, S.brush.color);
      fillAt(P); if (mx) { const sm = SB.mirror.stageMatrix().transformPoint(U.pt(P.x, P.y)); fillAt({ x: sm.x, y: sm.y }); } SB.commit(); return;
    }
    MX = mx; MO = o.cs || 1; stamp(fr, i, j, mode === 'erase', S.brush.color); MX = null;
    SB.tool.drag = { kind: 'pixel', o, fr, erase: mode === 'erase', last: [i, j], start: [i, j], mx }; SB.bump();
  }
  function move(P, e) {
    const d = SB.tool.drag; if (d && d.kind === 'mirror') { SB.mirror.move(P, e); return snapMirror(tree.sel()); }
    if (!d || d.kind !== 'pixel') return; let [i, j] = cellAt(d.o, P, d.cs || d.o.cs || 1);
    if ((e && e.shiftKey) || S.straightLock) { const dx = i - d.start[0], dy = j - d.start[1]; if (Math.abs(dx) >= Math.abs(dy)) j = d.start[1]; else i = d.start[0]; } // Shift: level or upright, from where the stroke began
    if (i === d.last[0] && j === d.last[1]) return;
    MX = d.mx; MO = d.cs || d.o.cs || 1; line(d.fr, d.last[0], d.last[1], i, j, d.vec ? false : d.erase, S.brush.color); MX = null; d.last = [i, j]; if (d.vec) SB.dirty(); else SB.bump();
  }
  function up() { const d = SB.tool.drag; if (d && d.kind === 'mirror') return SB.mirror.up(); if (d && d.kind === 'pixel') { if (d.vec) return vecUp(d); SB.commit(); } }

  // ---------- shapes on a pixel art screen: the Shape tool draws them square by square, so they are crisp pixel art
  // (a rectangle with straight edges, a circle with an even stair-step) instead of a smooth shape the screen blurs into pixels.
  /** The squares of a shape from square a to square b (inclusive). even: a square box (a line: level, upright or 45°);
      outline: only its edge, one square thick. */
  PX.shapeCells = (kind, a, b, opt = {}) => {
    const out = new Set();
    if (kind === 'line') {
      let [x0, y0] = a, [x1, y1] = b; const n = Math.max(1, opt.size || 1), h0 = Math.floor((n - 1) / 2);
      if (opt.even) { const dx = x1 - x0, dy = y1 - y0, ax = Math.abs(dx), ay = Math.abs(dy); if (ax > 2 * ay) y1 = y0; else if (ay > 2 * ax) x1 = x0; else { const m = Math.max(ax, ay); x1 = x0 + Math.sign(dx || 1) * m; y1 = y0 + Math.sign(dy || 1) * m; } }
      let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy, k = 0;
      for (;;) { for (let y = y0 - h0; y < y0 - h0 + n; y++) for (let x = x0 - h0; x < x0 - h0 + n; x++) out.add(x + ',' + y); if ((x0 === x1 && y0 === y1) || ++k > 4000) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
      return [...out];
    }
    let [i0, j0] = a, [i1, j1] = b;
    if (opt.even) { const m = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0)); i1 = i0 + Math.sign(i1 - i0 || 1) * m; j1 = j0 + Math.sign(j1 - j0 || 1) * m; }
    const x0 = Math.min(i0, i1), y0 = Math.min(j0, j1), Wd = Math.abs(i1 - i0) + 1, Ht = Math.abs(j1 - j0) + 1;
    if (Wd * Ht > 250000) return []; // too many squares (a layer scaled far down): nothing, rather than a frozen page
    const pth = new Path2D(); SB.paths.trace(pth, SB.paths.shape(kind, Wd, Ht, Math.max(1, Math.min(Wd, Ht) * 0.22), kind === 'star' ? 5 : 3));
    const c = U.measureCtx; c.setTransform(1, 0, 0, 1, 0, 0); const cx = x0 + Wd / 2, cy = y0 + Ht / 2;
    for (let y = y0; y < y0 + Ht; y++) for (let x = x0; x < x0 + Wd; x++) if (kind === 'rect' || c.isPointInPath(pth, x + 0.5 - cx, y + 0.5 - cy)) out.add(x + ',' + y);
    if (!opt.outline) return [...out];
    const rest = new Set(out), edge = []; // the edge, opt.outline squares thick (true = 1), peeled from the outside in
    for (let i = 0, n = Math.max(1, Math.round(+opt.outline || 1)); i < n && rest.size; i++) { const ring = [...rest].filter(k => { const [x, y] = cellsOf(k); return !(rest.has((x + 1) + ',' + y) && rest.has((x - 1) + ',' + y) && rest.has(x + ',' + (y + 1)) && rest.has(x + ',' + (y - 1))); }); ring.forEach(k => rest.delete(k)); edge.push(...ring); }
    return edge;
  };
  /** The layer a shape goes on: the selected Pixel art layer, else the screen's, else none yet (it is made on release).
      Making shape layers (the default): none, the screen's own grid. */
  const toPixels = () => false; // shapes on a pixel art screen are shape layers (there is no Pixel art layer to paint them on)
  const outW = () => U.clamp(Math.round(S.pxOutline || 1), 1, 32); // the outline's width in pixels (the Shape tool's bar)
  const shapeLayer = () => { if (!toPixels()) return null; const s = tree.sel(); return ok(s) ? s : tree.all(tree.rootList()).find(x => ok(x) && tree.inRange(x)) || null; };
  const gridOf = o => o ? { M: X.world(o), cs: o.cs || 1 } : { M: new DOMMatrix(), cs: PX.cell() };
  const cellIn = (g, P) => { const l = g.M.inverse().transformPoint(U.pt(P.x, P.y)); return [Math.floor(l.x / g.cs), Math.floor(l.y / g.cs)]; };
  PX.shapes = {
    /** Shapes draw as pixels on a pixel art screen (the switch in the Shape tool's bar turns it off). */
    on: () => PX.on() && S.pxShapes !== false,
    keys(kind, A, B, e, o) {
      const g = gridOf(o); let a = cellIn(g, A), b = cellIn(g, B);
      if (a[0] === b[0] && a[1] === b[1]) { const n = kind === 'line' ? 12 : 6; b = kind === 'line' ? [a[0] + n, a[1]] : [a[0] + n - 1, a[1] + n - 1]; a = kind === 'line' ? a : [a[0] - n, a[1] - n]; } // a click: the usual size
      return PX.shapeCells(kind, a, b, { even: !!(e && e.shiftKey) || !!S.straightLock, outline: S.pxShapeMode === 'outline' && kind !== 'line' ? outW() : false, size: brush() });
    },
    preview(O, kind, A, B, e) {
      const o = shapeLayer(), g = gridOf(o), ks = PX.shapes.keys(kind, A, B, e, o), c = O.c, cs = g.cs; c.save(); c.beginPath();
      for (const k of ks) { const [i, j] = cellsOf(k); [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].forEach(([x, y], n) => { const q = g.M.transformPoint(U.pt(x * cs, y * cs)), [px, py] = O.P(q.x, q.y); n ? c.lineTo(px, py) : c.moveTo(px, py); }); c.closePath(); }
      c.globalAlpha = 0.75; c.fillStyle = S.brush.color; c.fill(); c.restore();
    },
    /** Draw it: a Shape layer drawn square by square (you can still change its colors, outline and size), or, with
        "Pixels" picked, squares painted on the Pixel art layer. Returns the layer. */
    put(kind, A, B, e) {
      if (!toPixels()) return PX.shapes.make(kind, A, B, e);
      const o = shapeLayer() || PX.addLayer(); SB.frames.autoFrame(o); const fr = SB.frames.current(o); if (!fr) return o; const px = fr.px || (fr.px = {});
      for (const k of PX.shapes.keys(kind, A, B, e, o)) px[k] = S.brush.color; SB.commit(); return o;
    },
    /** A Shape layer covering squares a to b, drawn square by square (o.pxArt). */
    make(kind, A, B, e) {
      const g = gridOf(null); let a = cellIn(g, A), b = cellIn(g, B), cs = g.cs;
      if (a[0] === b[0] && a[1] === b[1]) { const n = kind === 'line' ? 12 : 6; b = kind === 'line' ? [a[0] + n, a[1]] : [a[0] + n - 1, a[1] + n - 1]; a = kind === 'line' ? a : [a[0] - n, a[1] - n]; }
      const even = !!(e && e.shiftKey) || !!S.straightLock, col = S.brush.color, out = S.pxShapeMode === 'outline';
      const o = tree.make('shape', { name: SB.SHAPES[kind] || 'Shape', shape: kind, pxArt: true, fill: col, stroke: col });
      if (kind === 'line') {
        let [x0, y0] = a, [x1, y1] = b; if (even) { const dx = x1 - x0, dy = y1 - y0, ax = Math.abs(dx), ay = Math.abs(dy); if (ax > 2 * ay) y1 = y0; else if (ay > 2 * ax) x1 = x0; else { const m = Math.max(ax, ay); x1 = x0 + Math.sign(dx || 1) * m; y1 = y0 + Math.sign(dy || 1) * m; } }
        const ax0 = (x0 + 0.5) * cs, ay0 = (y0 + 0.5) * cs, ax1 = (x1 + 0.5) * cs, ay1 = (y1 + 0.5) * cs;
        Object.assign(o, { w: U.r2(Math.max(cs, Math.hypot(ax1 - ax0, ay1 - ay0))), h: cs, rot: U.r2(Math.atan2(ay1 - ay0, ax1 - ax0) * 180 / Math.PI), x: U.r2((ax0 + ax1) / 2), y: U.r2((ay0 + ay1) / 2), strokeW: U.r2(brush() * cs), fillOn: false });
      } else {
        let [i0, j0] = a, [i1, j1] = b; if (even) { const m = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0)); i1 = i0 + Math.sign(i1 - i0 || 1) * m; j1 = j0 + Math.sign(j1 - j0 || 1) * m; }
        const x0 = Math.min(i0, i1) * cs, y0 = Math.min(j0, j1) * cs, w = (Math.abs(i1 - i0) + 1) * cs, h2 = (Math.abs(j1 - j0) + 1) * cs;
        Object.assign(o, { w: U.r2(w), h: U.r2(h2), x: U.r2(x0 + w / 2), y: U.r2(y0 + h2 / 2), fillOn: !out, strokeW: out ? U.r2(cs * outW()) : 0 });
        if (kind === 'round') o.radius = 30;
      }
      const q = tree.ctx(); if (q) { const m = X.world(q).inverse().transformPoint(U.pt(o.x, o.y)); o.x = U.r2(m.x); o.y = U.r2(m.y); } // inside an open shot: its space
      tree.add(o); SB.commit(); return o;
    },
    bar: () => [
      W.colorBtn(S.brush.color, { label: 'Color', paint: true, input: c => { S.brush.color = c; } }),
      W.seg(S.pxShapeMode || 'fill', [['fill', 'Filled', 'A solid shape'], ['outline', 'Outline', 'Only its edge, as many pixels thick as the number next to it']], v => { S.pxShapeMode = v; SB.invalidate('ctxbar'); }),
      S.pxShapeMode === 'outline' ? h('label.lbl.pxw', { title: 'How many pixels thick the outline is' }, 'Width', W.num(outW(), { min: 1, max: 32, step: 1, label: 'Outline width in pixels', input: v => { S.pxOutline = U.clamp(Math.round(v) || 1, 1, 32); SB.dirty(); } }), 'px') : null],
  };

  /** A Shape layer with pxArt on a pixel art screen: drawn square by square on the screen's own pixels (any size, turn
      or position), the fill inside and the outline (its width in pixels) along the inside of the edge. Only while the
      screen is drawn small (the pixel filter); otherwise false, and the shape draws smooth. */
  PX.drawShape = (c, v) => {
    if (!busy || !PX.on()) return false;
    const M = c.getTransform(), k = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) || 1, line = v.shape === 'line';
    const t = Math.round((v.strokeW || 0) * k), cells = new Set(), mc = U.measureCtx;
    if (line) {
      const p0 = M.transformPoint(U.pt(-v.w / 2, 0)), p1 = M.transformPoint(U.pt(v.w / 2, 0));
      PX.shapeCells('line', [Math.floor(p0.x), Math.floor(p0.y)], [Math.floor(p1.x), Math.floor(p1.y)], { size: Math.max(1, t || 1) }).forEach(q => cells.add(q));
    } else {
      const pth = new Path2D(); SB.paths.trace(pth, SB.paths.shape(v.shape, v.w, v.h, v.radius, v.sides));
      const b = U.emptyBox(); [[-v.w / 2, -v.h / 2], [v.w / 2, -v.h / 2], [v.w / 2, v.h / 2], [-v.w / 2, v.h / 2]].forEach(([x, y]) => { const q = M.transformPoint(U.pt(x, y)); U.growBox(b, q.x, q.y); });
      const x0 = Math.floor(b.x0), y0 = Math.floor(b.y0), x1 = Math.ceil(b.x1), y1 = Math.ceil(b.y1); if ((x1 - x0) * (y1 - y0) > 1e6) return false;
      mc.save(); mc.setTransform(M);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (mc.isPointInPath(pth, x + 0.5, y + 0.5)) cells.add(x + ',' + y);
      mc.restore();
    }
    let inside = cells, edge = [];
    if (!line && t > 0) { inside = new Set(cells); for (let i = 0; i < t && inside.size; i++) { const ring = [...inside].filter(q => { const [x, y] = cellsOf(q); return !(inside.has((x + 1) + ',' + y) && inside.has((x - 1) + ',' + y) && inside.has(x + ',' + (y + 1)) && inside.has(x + ',' + (y - 1))); }); ring.forEach(q => inside.delete(q)); edge.push(...ring); } }
    const paint = (list, col) => { // the squares as a clip, filled with the paint (a gradient or a pattern too)
      if (!list.length || !col) return; const r = new Path2D(); for (const q of list) { const [x, y] = cellsOf(q); r.rect(x, y, 1, 1); }
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clip(r); c.setTransform(M); c.fillStyle = SB.paint.kind(col) === 'solid' ? col : SB.paint.style(c, col, { x0: -v.w / 2, y0: -v.h / 2, x1: v.w / 2, y1: v.h / 2 });
      c.fillRect(-v.w / 2 - v.w, -v.h / 2 - v.h - 4, v.w * 3, v.h * 3 + 8); c.restore();
    };
    if (line) paint([...cells], v.stroke);
    else { if (v.fillOn !== false) paint([...inside], v.fill); if (t > 0) paint(edge, v.stroke); }
    return true;
  };

  // ---------- the grid and the brush square on the stage
  function grid(O) {
    if (!(S.tool === 'pixel' || (S.tool === 'eraser' && ok(tree.sel())))) return;
    // only in pixel mode: a pixel art screen, or a layer with Pixel layer on (its grid); a plain drawing shows none
    const own = PX.ownerOf(tree.sel()), lg = !PX.on() && own ? PX.layerGrid(own) : null; if (!PX.on() && !lg) return;
    const c = O.c, z = lg || PX.size(), [x0, y0] = O.P(0, 0), [x1] = O.P(S.project.w, 0), step = (x1 - x0) / z.w; if (step < 5) return;
    c.save(); c.strokeStyle = 'rgba(91,61,245,.16)'; c.lineWidth = 1; c.beginPath();
    const [, y1] = O.P(0, S.project.h), W0 = c.canvas.width, H0 = c.canvas.height;
    for (let i = Math.max(0, Math.floor(-x0 / step)); i <= z.w; i++) { const x = Math.round(x0 + i * step) + 0.5; if (x > W0) break; c.moveTo(x, Math.max(0, y0)); c.lineTo(x, Math.min(H0, y1)); }
    for (let j = Math.max(0, Math.floor(-y0 / step)); j <= z.h; j++) { const y = Math.round(y0 + j * step) + 0.5; if (y > H0) break; c.moveTo(Math.max(0, x0), y); c.lineTo(Math.min(W0, x1), y); }
    c.stroke(); c.restore();
  }
  function cursor(O, erase) {
    if (!S.hover) return; const sl = tree.sel(), o = ok(sl) ? sl : vecOk(sl) ? sl : null, cs = o ? (o.type === 'pixels' ? o.cs || 1 : vecCell(o)) : PX.cell(), M = o ? X.world(o) : new DOMMatrix();
    const l = M.inverse().transformPoint(U.pt(S.hover.x, S.hover.y)), n = erase ? Math.max(1, Math.round(S.pxSize || 1)) : brush(), a = Math.floor((n - 1) / 2), i = Math.floor(l.x / cs) - a, j = Math.floor(l.y / cs) - a;
    const pts = [[i, j], [i + n, j], [i + n, j + n], [i, j + n]].map(([x, y]) => M.transformPoint(U.pt(x * cs, y * cs))).map(p => O.P(p.x, p.y));
    const c = O.c; c.save(); c.beginPath(); pts.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
    if (!erase && (S.pxMode || 'draw') === 'draw') { c.globalAlpha = 0.45; c.fillStyle = S.brush.color; c.fill(); c.globalAlpha = 1; }
    c.lineWidth = 1.5 * O.dpr; c.strokeStyle = '#fff'; c.stroke(); c.setLineDash([3 * O.dpr, 3 * O.dpr]); c.strokeStyle = '#24213F'; c.stroke(); c.restore();
  }
  SB.overlays.extra.push(grid);
  /** While painting on a vector drawing: the squares so far (Erase: outlined). */
  function vecPreview(O) {
    const d = SB.tool.drag; if (!d || d.kind !== 'pixel' || !d.vec) return; const keys = Object.keys(d.fr.px); if (!keys.length) return;
    const M = X.world(d.o), cs = d.cs, c = O.c; c.save(); c.beginPath();
    for (const L of outlineOf(keys)) for (let k = 0; k + 1 < L.length; k += 2) { const q = M.transformPoint(U.pt(L[k] * cs, L[k + 1] * cs)), [x, y] = O.P(q.x, q.y); k ? c.lineTo(x, y) : c.moveTo(x, y); }
    if (d.erase) { c.fillStyle = 'rgba(255,255,255,.55)'; c.fill('evenodd'); c.setLineDash([4 * O.dpr, 3 * O.dpr]); c.strokeStyle = '#E5484D'; c.lineWidth = 1.5 * O.dpr; c.stroke(); }
    else { c.fillStyle = d.col; c.fill('evenodd'); }
    c.restore();
  }

  /** The screen's pixel art switch and size, for the tool bar and the panel. */
  function sizeSelect(cls, set = PX.set) {
    const z = PX.size(), fit = SIZES.filter(v => v <= S.project.w), opts = fit.includes(z.w) ? fit : fit.concat(z.w).sort((a, b) => a - b);
    return W.select(String(z.w), opts.map(v => [String(v), `${v} × ${Math.round(v * S.project.h / S.project.w)} pixels`]), v => set({ w: +v, on: true }), 'Pixels across the screen');
  }
  // (The "Smooth, not pixelated" and "Reference only" toggles now live in the Look section, js/ui/inspector.js.)
  SB.tools.add({
    id: 'pixel', label: 'Pixel brush', icon: 'pixel', key: 'Shift+B', tip: 'Pixel art: paints squares on the pixel grid (Alt-click picks a color)', cursor: 'crosshair',
    down: (P, e) => { if (SB.mirror.down(P)) return; down(P, e, false); }, move: (P, e) => move(P, e), up, cancel: () => SB.revert(),
    overlay(O) { vecPreview(O); cursor(O, (S.pxMode || 'draw') === 'erase'); SB.mirror.overlay(O); },
    bar() {
      return [W.colorBtn(S.brush.color, { label: 'Color', paint: true, input: c => { S.brush.color = c; } }), h('span.vsep'),
        W.popSlider('Size', brush(), { min: 1, max: 32, unit: ' px', title: PX.on() ? 'Brush size in pixels of the screen’s pixel art grid (1 = one of its pixels)' : 'Brush size in squares (each square is Pixel size big)', input: v => { S.pxSize = v; SB.dirty(); } }),
        !PX.on() && !PX.ownerOf(tree.sel()) && !ok(tree.sel()) ? W.popSlider('Pixel size', U.clamp(Math.round(S.pxCell || 1), 1, 256), { min: 1, max: 64, unit: ' px', title: 'How big each square is, in screen pixels: the spacing of the squares (the brush Size counts these squares)', input: v => { S.pxCell = v; SB.prefs && SB.prefs.save && SB.prefs.save(); SB.dirty(); } }) : null,
        W.seg(S.pxMode || 'draw', [['draw', 'Draw', 'Paint squares (Shift: a level or upright line)'], ['erase', 'Erase', 'Remove squares'], ['fill', 'Fill', 'Fill the joined squares of one color (or an empty area)']], v => { S.pxMode = v; SB.invalidate('ctxbar'); }),
        (S.pxMode || 'draw') === 'fill' ? (PX.on() ? PX.fillAllCheck() : null) : SB.straightSwitch ? SB.straightSwitch() : null,
        h('span.vsep'), ...SB.mirror.bar(), h('span.vsep'), W.check(PX.on(), 'Pixel art screen', v => PX.set({ on: v })), PX.on() ? sizeSelect() : null,
        ok(tree.sel()) ? W.btn('To vector', () => PX.toVector(tree.sel()), { cls: 'sm ghost', icon: 'pen', title: 'Turn this Pixel art layer into a vector drawing you can edit (one shape per color, every frame)' }) : null,
        W.info(['Paints squares. On a drawing (a new one is made when nothing is selected) they become vector shapes, one per stroke, each square Pixel size big. On a Pixel art layer they stay pixels. Frame by frame works like a drawing.', 'Pixel art screen: everything on this screen, shapes, text and drawings too, turns into pixels of this size, on the stage and in exports.', 'Alt-click picks a color. The Eraser tool erases squares too.'], 'Pixel brush')];
    },
  });
  // the Eraser on a Pixel art layer erases squares
  const er = SB.tools.get('eraser');
  if (er) { const d0 = er.down, m0 = er.move, u0 = er.up, o0 = er.overlay;
    er.down = (P, e) => { const o = tree.sel(); if (ok(o)) { if (SB.mirror.down(P)) return; const n0 = S.pxSize; S.pxSize = Math.max(1, Math.round(S.eraser / (o.cs || 1) / 2)); down(P, e, true); S.pxSize = n0; if (SB.tool.drag) SB.tool.drag.n = Math.max(1, Math.round(S.eraser / (o.cs || 1) / 2)); return; } return d0(P, e); };
    er.move = (P, e) => { const d = SB.tool.drag; if (d && d.kind === 'pixel') { const n0 = S.pxSize; S.pxSize = d.n; move(P); S.pxSize = n0; return; } return m0(P, e); };
    er.up = (P, e) => { const d = SB.tool.drag; if (d && d.kind === 'pixel') return up(); return u0(P, e); };
    er.overlay = O => { const o = tree.sel(); if (ok(o)) { const n0 = S.pxSize; S.pxSize = Math.max(1, Math.round(S.eraser / (o.cs || 1) / 2)); cursor(O, true); S.pxSize = n0; return; } return o0(O); };
  }

  // the Fill tool on a pixel art screen (or on a Pixel art layer) fills squares
  const fl = SB.tools.get('fill');
  if (fl) { const d0 = fl.down; fl._vecDown = d0; fl.down = function (P, e) {
    if (!PX.on() && !ok(tree.sel())) return d0.call(this, P, e);
    const o = target(P, true); if (!o) return; if (!ok(o)) return d0.call(this, P, e); // a vector drawing: the normal Fill SB.frames.autoFrame(o); const fr = SB.frames.current(o); if (!fr) return;
    const n = fillHere(o, fr, P, S.brush.color);
    if (n) SB.commit(); else SB.toast('Click inside the screen to fill.');
  };
    const b0 = fl.bar; fl.bar = function () { const r = b0.call(this); return PX.on() || ok(tree.sel()) ? [...r.slice(0, -2), PX.on() ? PX.fillAllCheck() : null, h('span.lbl', null, 'Click to fill the joined squares of one color on the selected Pixel art layer, up to the edges of the screen.')] : r; };
  }

  // ---------- the Gradient tool on pixel art: drag across an area, and its pixels get the colors in bands (Steps), as
  // Normal bands, Dithering (a 4 × 4 checker pattern between bands, like old games) or Halftone (dots that grow from one
  // color into the next), along the line or around its start (Radial). It stays editable: the frame keeps it
  //   fr.pg = [{ id, cells: ['i,j'], a: [x, y], b: [x, y] (the layer's own space), stops: [{ c, p }], type, style, steps, dot }]
  // and the tool shows its line, like the vector Gradient tool: drag its ends or the line, slide the color dots,
  // double-click the line for a new color. Squares painted over since keep their paint.
  // "To vector" makes it a vector drawing: one path with a real (editable) gradient, or one path per color.
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const STYLES = [['normal', 'Normal', 'Plain bands of color'], ['dither', 'Dithering', 'A checker pattern mixes the bands, like old games'], ['halftone', 'Halftone', 'Halftone and dotwork: dots that grow from one color into the next']];
  const halfCache = new Map();
  /** Halftone order for a D × D dot cell: from the middle out, so each dot grows round. */
  function halfMat(D) {
    let m = halfCache.get(D); if (m) return m; const cells = [];
    for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) cells.push([x, y, Math.hypot(x + 0.5 - D / 2, y + 0.5 - D / 2) + ((x * 7 + y * 13) % D) * 1e-3]);
    m = new Float32Array(D * D); cells.slice().sort((p, q) => p[2] - q[2]).forEach((c, r) => { m[c[1] * D + c[0]] = (r + 0.5) / (D * D); }); halfCache.set(D, m); return m;
  }
  const hex = c => SB.paint ? SB.paint.split(c).hex : String(c).slice(0, 7).toUpperCase(); // squares are solid
  const stopColor = (L, t) => { if (t <= L[0].p) return L[0].c; for (let i = 1; i < L.length; i++) if (t <= L[i].p) { const a = L[i - 1], b = L[i]; return U.lerpColor(a.c, b.c, b.p > a.p ? (t - a.p) / (b.p - a.p) : 0); } return L[L.length - 1].c; };
  /** The color of square (i, j) (of a layer whose squares are cs wide) in gradient g. */
  function colorFn(g, cs) {
    const n = U.clamp(Math.round(g.steps || 4), 2, 64), [ax, ay] = g.a, [bx, by] = g.b, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1, D = U.clamp(Math.round(g.dot || 4), 2, 16), hm = g.style === 'halftone' ? halfMat(D) : null;
    const L = (g.stops && g.stops.length >= 2 ? g.stops : [{ c: '#000000', p: 0 }, { c: '#FFFFFF', p: 1 }]).map(q => ({ c: hex(q.c), p: q.p })).sort((p, q) => p.p - q.p), cache = new Map();
    return (i, j) => {
      const x = (i + 0.5) * cs, y = (j + 0.5) * cs, t = U.clamp(g.type === 'radial' ? Math.hypot(x - ax, y - ay) / Math.sqrt(L2) : ((x - ax) * dx + (y - ay) * dy) / L2, 0, 1), v = t * (n - 1), f = Math.floor(v);
      const th = g.style === 'dither' ? (BAYER[((j & 3) << 2) | (i & 3)] + 0.5) / 16 : hm ? hm[(((j % D) + D) % D) * D + (((i % D) + D) % D)] : null;
      const k = th == null ? Math.round(v) : Math.min(n - 1, f + (v - f > th ? 1 : 0));
      let c = cache.get(k); if (!c) cache.set(k, c = hex(stopColor(L, k / (n - 1)))); return c;
    };
  }
  /** The editable gradients of layer o's current frame, and the one being edited (made or clicked last). */
  const pgList = o => { const fr = o && SB.frames.current(o); return (fr && fr.pg) || []; };
  const pgActive = o => { if (!o || !S.pxGradSel || S.pxGradSel.oid !== o.id) return null; return pgList(o).find(g => g.id === S.pxGradSel.id) || null; };
  const copyG = g => JSON.parse(JSON.stringify(Object.assign({}, g, { cells: null })));
  /** Gradient g changed (it was g0): its squares that still show g0's colors take g's. */
  function recolor(o, fr, g0, g) {
    const cs = o.cs || 1, f0 = colorFn(g0, cs), f1 = colorFn(g, cs), px = fr.px || {};
    for (const k of g.cells) { const cur = px[k]; if (cur == null) continue; const [i, j] = cellsOf(k); if (cur === f0(i, j)) px[k] = f1(i, j); }
  }
  /** Settings for new gradients (and the bar): the last ones used. */
  const defaults = () => ({ stops: [{ c: hex(S.brush.color), p: 0 }, { c: hex(S.pxGrad2 || '#FFFFFF'), p: 1 }], type: S.pxRadial ? 'radial' : 'linear', style: S.pxGStyle || (S.pxDither === false ? 'normal' : 'dither'), steps: U.clamp(Math.round(S.pxSteps || 4), 2, 64), dot: U.clamp(Math.round(S.pxDot || 4), 2, 16) });
  /** Its line on the stage: { A, B (stage points), stops: [[x, y, color, i]] }. */
  function pgHandles(o, g) {
    const M = X.world(o), A = M.transformPoint(U.pt(g.a[0], g.a[1])), B = M.transformPoint(U.pt(g.b[0], g.b[1]));
    return { A, B, stops: g.stops.map((q, i) => [A.x + (B.x - A.x) * q.p, A.y + (B.y - A.y) * q.p, q.c, i]) };
  }
  const near = (q, x, y, r) => Math.hypot(q.x - x, q.y - y) <= r;
  const segDist = (P0, A, B) => { const vx = B.x - A.x, vy = B.y - A.y, l = vx * vx + vy * vy || 1, u = U.clamp(((P0.x - A.x) * vx + (P0.y - A.y) * vy) / l, 0, 1); return [Math.hypot(A.x + vx * u - P0.x, A.y + vy * u - P0.y), u]; };
  /** Change the active gradient with fn(g), recoloring its squares; fin: an undo step. */
  function editG(fn, fin = true) {
    const o = tree.sel(), g = pgActive(o), fr = o && SB.frames.current(o); if (!g || !fr) return false; const g0 = copyG(g); fn(g); recolor(o, fr, g0, g);
    if (fin) SB.commit(); else SB.bump(); SB.invalidate('ctxbar'); return true;
  }

  // ---------- To vector: the gradient's squares become a vector drawing (js/tools/gradient.js edits its gradient)
  /** The outline of a set of squares ('i,j' keys) as closed loops of corner points (square units), holes running the other way. */
  function outlineOf(keys) {
    const set = new Set(keys), out = new Map(), edges = []; const add = (x0, y0, x1, y1) => { const e = [x0, y0, x1, y1]; edges.push(e); const k = x0 + ',' + y0; if (!out.has(k)) out.set(k, []); out.get(k).push(e); };
    for (const k of set) { const [i, j] = cellsOf(k); if (!set.has(i + ',' + (j - 1))) add(i, j, i + 1, j); if (!set.has((i + 1) + ',' + j)) add(i + 1, j, i + 1, j + 1); if (!set.has(i + ',' + (j + 1))) add(i + 1, j + 1, i, j + 1); if (!set.has((i - 1) + ',' + j)) add(i, j + 1, i, j); }
    const used = new Set(), loops = [];
    for (const e0 of edges) {
      if (used.has(e0)) continue; const pts = []; let e = e0;
      while (e && !used.has(e)) { used.add(e); pts.push(e[0], e[1]); const nx = (out.get(e[2] + ',' + e[3]) || []).filter(q => !used.has(q)); if (nx.length > 1) { const dx = e[2] - e[0], dy = e[3] - e[1]; nx.sort((p, q) => ((p[2] - p[0]) * dy - (p[3] - p[1]) * dx) - ((q[2] - q[0]) * dy - (q[3] - q[1]) * dx)); } e = nx[0]; } // at a corner where two loops touch: turn the same way each time
      const n = pts.length / 2, keep = []; for (let i = 0; i < n; i++) { const px = pts[((i - 1 + n) % n) * 2], py = pts[((i - 1 + n) % n) * 2 + 1], x = pts[i * 2], y = pts[i * 2 + 1], qx = pts[((i + 1) % n) * 2], qy = pts[((i + 1) % n) * 2 + 1]; if ((x - px) * (qy - y) - (y - py) * (qx - x) !== 0) keep.push(x, y); } // only the corners
      if (keep.length >= 6) loops.push(keep);
    }
    return loops;
  }
  /** Turn the active gradient into a vector drawing above the layer. how: 'grad' (one path, a smooth vector gradient
      you can edit with the Gradient tool) or 'colors' (one path per color: the same pixels, as shapes). */
  function toVector(how) {
    const o = tree.sel(), g = pgActive(o), fr = o && SB.frames.current(o); if (!g || !fr) return;
    const cs = o.cs || 1, f = colorFn(g, cs), px = fr.px || {}, mine = g.cells.filter(k => px[k] != null && px[k] === f(...cellsOf(k))); if (!mine.length) return SB.toast('Nothing of this gradient is left on the layer.');
    const list = tree.listOf ? tree.listOf(o) : (tree.parentOf(o) ? tree.parentOf(o).children : S.objects), d = tree.make('draw', { name: `${o.name} gradient (vector)`, x: 0, y: 0 });
    list.splice(Math.max(0, list.indexOf(o)), 0, d); tree.reindex();
    const Md = X.world(d).inverse().multiply(X.world(o)), map = (x, y) => { const q = Md.transformPoint(U.pt(x * cs, y * cs)); return [q.x, q.y]; };
    const path = keys => outlineOf(keys).map(L => { const pts = []; for (let i = 0; i < L.length; i += 2) pts.push(...map(L[i], L[i + 1])); return SB.paths.poly(pts, true); });
    if (how === 'grad') {
      const subs = path(mine), st = { b: 1, subs, c: '#24213F', s: 0, fc: '#000000' }, box = SB.paths.bounds([st]), a = map(g.a[0] / cs, g.a[1] / cs), b = map(g.b[0] / cs, g.b[1] / cs);
      st.fc = SB.gradientTool.placed({ type: g.type === 'radial' ? 'radial' : 'linear', stops: g.stops.map(q => ({ c: hex(q.c), p: q.p })) }, { box }, U.pt(a[0], a[1]), U.pt(b[0], b[1]));
      d.frames = [{ strokes: [st] }];
    } else {
      const by = new Map(); for (const k of mine) { const c = px[k]; if (!by.has(c)) by.set(c, []); by.get(c).push(k); }
      d.frames = [{ strokes: [...by].map(([c, ks]) => ({ b: 1, subs: path(ks), c: '#24213F', s: 0, fc: c })) }];
    }
    for (const k of mine) delete px[k]; fr.pg = (fr.pg || []).filter(x => x !== g); if (!fr.pg.length) delete fr.pg; S.pxGradSel = null;
    tree.select([d.id]); SB.commit(); SB.invalidate();
    SB.toast(how === 'grad' ? 'Now a vector path with a gradient: drag its ends or color dots with the Gradient tool to change it.' : 'Now vector shapes, one per color: edit them with the Path tool or recolor them.');
  }

  /** A whole Pixel art layer becomes a vector drawing: every frame, one filled path per color (the same squares,
      as shapes you can edit). It keeps its place, id, keys, timing and effects, so rigs and controllers still find it. */
  PX.toVector = o => {
    if (!o || o.type !== 'pixels') return null; const cs = o.cs || 1;
    const frames = (o.frames && o.frames.length ? o.frames : [{ px: {} }]).map(fr => {
      const by = new Map(); for (const k in fr.px || {}) { const c = fr.px[k]; if (!c) continue; if (!by.has(c)) by.set(c, []); by.get(c).push(k); }
      const strokes = [...by].map(([c, ks]) => ({ b: 1, subs: outlineOf(ks).map(L => SB.paths.poly(L.map(v => v * cs), true)), c: '#24213F', s: 0, fc: c })).filter(st => st.subs.length);
      const f = Object.assign(U.deep(fr), { strokes }); delete f.px; delete f.pg; return f;
    });
    const d = Object.assign(U.deep(o), { type: 'draw', frames }); delete d.cs;
    const l = tree.listOf(o); l.splice(l.indexOf(o), 1, d); tree.reindex(); tree.select([d.id]); if (S.pxGradSel && S.pxGradSel.oid === d.id) S.pxGradSel = null; SB.commit(); SB.invalidate();
    SB.toast(frames.length > 1 ? `Now a vector drawing with ${frames.length} frames: one shape per color. Double-click a shape to move its points.` : 'Now a vector drawing: one shape per color. Double-click a shape to move its points.');
    return d;
  };

  const gr = SB.tools.get('gradient');
  const pxGrad = () => ok(tree.sel()); // older Pixel art layers only (a drawing gets the usual gradient)
  if (gr) {
    const g0 = { down: gr.down, move: gr.move, up: gr.up, overlay: gr.overlay, bar: gr.bar, dbl: gr.dbl, cancel: gr.cancel };
    gr.down = function (P, e) {
      if (!pxGrad()) return g0.down.call(this, P, e);
      const o = tree.sel(), g = ok(o) && pgActive(o), k = SB.view.k(), R = 10 / k;
      if (g) { // a handle of the gradient being edited
        const H = pgHandles(o, g), fr = SB.frames.current(o), begin = (part, extra) => { SB.tool.drag = Object.assign({ kind: 'pxgedit', part, o, fr, g, gs: copyG(g), prev: copyG(g), p0: P, moved: false }, extra); };
        const st = H.stops.find(q => near(P, q[0], q[1] - 14 / k, R)); if (st) { S.pxStop = st[3]; SB.invalidate('ctxbar'); return begin('stop', { i: st[3], H }); }
        if (near(P, H.A.x, H.A.y, R)) return begin('a', { H }); if (near(P, H.B.x, H.B.y, R)) return begin('b', { H });
        if (segDist(P, H.A, H.B)[0] <= R * 0.7) return begin('line', { H });
      }
      SB.tool.drag = { kind: 'pxgrad', A: P, B: P };
    };
    gr.move = function (P, e) {
      const d = SB.tool.drag;
      if (d && d.kind === 'pxgrad') { d.B = e && e.shiftKey ? SB.tool.straight(d.A, P, e) : P; SB.dirty(); return; }
      if (d && d.kind === 'pxgedit') {
        d.moved = d.moved || Math.hypot(P.x - d.p0.x, P.y - d.p0.y) * SB.view.k() > 2; if (!d.moved) return;
        const Mi = X.world(d.o).inverse(), loc = Q => { const q = Mi.transformPoint(U.pt(Q.x, Q.y)); return [U.r2(q.x), U.r2(q.y)]; }, g = d.g, s0 = d.gs;
        if (d.part === 'stop') { const [, u] = segDist(P, d.H.A, d.H.B); g.stops = s0.stops.map((q, i) => i === d.i ? { c: q.c, p: U.r2(u) } : Object.assign({}, q)); }
        else {
          const Q = d.part === 'b' && e && e.shiftKey ? SB.tool.straight(d.H.A, P, e) : P, L1 = loc(Q), L0 = loc(d.p0), dx = L1[0] - L0[0], dy = L1[1] - L0[1];
          if (d.part === 'a') g.a = L1; else if (d.part === 'b') g.b = L1; else { g.a = [U.r2(s0.a[0] + dx), U.r2(s0.a[1] + dy)]; g.b = [U.r2(s0.b[0] + dx), U.r2(s0.b[1] + dy)]; }
          if (d.part === 'a' && g.type === 'radial') g.b = [U.r2(s0.b[0] + dx), U.r2(s0.b[1] + dy)]; // radial: its middle carries the edge along
        }
        recolor(d.o, d.fr, d.prev, g); d.prev = copyG(g); SB.bump(); return;
      }
      return g0.move && g0.move.call(this, P, e);
    };
    gr.up = function (P, e) {
      const d = SB.tool.drag;
      if (d && d.kind === 'pxgedit') { if (d.moved) SB.commit(); SB.invalidate('ctxbar'); return; }
      if (!d || d.kind !== 'pxgrad') return g0.up && g0.up.call(this, P, e);
      const o = target(d.A, true); if (!o) return;
      if (Math.hypot(d.B.x - d.A.x, d.B.y - d.A.y) * SB.view.k() < 4) { // a click: pick the gradient under it, to edit it
        const [i, j] = cellAt(o, d.A), k = i + ',' + j, g = pgList(o).slice().reverse().find(x => x.cells.includes(k));
        S.pxGradSel = g ? { oid: o.id, id: g.id } : null; SB.invalidate('ctxbar'); SB.dirty();
        return g ? null : SB.toast('Drag across an area to fill it with a gradient (a click picks one to edit).');
      }
      SB.frames.autoFrame(o); const fr = SB.frames.current(o); if (!fr) return;
      const Mi = X.world(o).inverse(), a = Mi.transformPoint(U.pt(d.A.x, d.A.y)), b = Mi.transformPoint(U.pt(d.B.x, d.B.y));
      const g = Object.assign(defaults(), { id: U.uid(), a: [U.r2(a.x), U.r2(a.y)], b: [U.r2(b.x), U.r2(b.y)], cells: [] }), col = colorFn(g, o.cs || 1);
      fillHere(o, fr, d.A, col, g.cells);
      if (!g.cells.length) return SB.toast('Drag across an area of the screen to fill it.');
      g.cells = [...new Set(g.cells)]; // the newest on top: an older gradient lets go of the squares this one took
      for (const x of fr.pg || []) { const mine = new Set(g.cells); x.cells = x.cells.filter(k => !mine.has(k)); }
      fr.pg = (fr.pg || []).filter(x => x.cells.length).concat(g); S.pxGradSel = { oid: o.id, id: g.id }; S.pxStop = null; SB.commit(); SB.invalidate('ctxbar');
    };
    gr.dbl = function (P, e) { // on the line: a new color there
      const o = tree.sel(), g = ok(o) && pgActive(o); if (!g) return g0.dbl && g0.dbl.call(this, P, e);
      const H = pgHandles(o, g), [dd, u] = segDist(P, H.A, H.B); if (dd * SB.view.k() > 10) return;
      editG(x => { const L = x.stops.slice().sort((p, q) => p.p - q.p); x.stops = x.stops.concat({ c: hex(stopColor(L.map(q => ({ c: hex(q.c), p: q.p })), u)), p: U.r2(u) }); S.pxStop = x.stops.length - 1; });
    };
    gr.cancel = function () { const d = SB.tool.drag; if (d && (d.kind === 'pxgedit' || d.kind === 'pxgrad')) { if (d.moved) SB.revert(); SB.tool.drag = null; SB.dirty(); return; } return g0.cancel && g0.cancel.call(this); };
    gr.overlay = function (O) {
      const d = SB.tool.drag, c = O.c, dpr = O.dpr;
      const line = (A, B, c1, c2) => { const [ax, ay] = O.P(A.x, A.y), [bx, by] = O.P(B.x, B.y); c.save(); c.lineWidth = 2 * dpr; c.strokeStyle = '#fff'; c.setLineDash([5 * dpr, 4 * dpr]); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); c.strokeStyle = '#24213F'; c.lineDashOffset = 4.5 * dpr; c.stroke(); c.setLineDash([]); for (const [x, y, f] of [[ax, ay, c1], [bx, by, c2]]) { c.fillStyle = f; c.beginPath(); c.arc(x, y, 6 * dpr, 0, Math.PI * 2); c.fill(); c.stroke(); } c.restore(); };
      if (d && d.kind === 'pxgrad') { const df = defaults(); return line(d.A, d.B, df.stops[0].c, df.stops[1].c); }
      if (!pxGrad()) return g0.overlay && g0.overlay.call(this, O);
      const o = tree.sel(), g = ok(o) && pgActive(o); if (!g || S.playing) return;
      const H = pgHandles(o, g), [ax, ay] = O.P(H.A.x, H.A.y), [bx, by] = O.P(H.B.x, H.B.y); c.save();
      if (g.type === 'radial') { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3 * dpr; c.beginPath(); c.arc(ax, ay, Math.hypot(bx - ax, by - ay), 0, Math.PI * 2); c.stroke(); c.strokeStyle = 'rgba(36,33,63,.7)'; c.lineWidth = 1 * dpr; c.setLineDash([5 * dpr, 4 * dpr]); c.stroke(); c.setLineDash([]); }
      c.lineCap = 'round'; c.strokeStyle = '#fff'; c.lineWidth = 4 * dpr; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); c.strokeStyle = '#24213F'; c.lineWidth = 1.5 * dpr; c.stroke();
      c.fillStyle = '#fff'; c.strokeStyle = '#24213F'; c.lineWidth = 1.5 * dpr; c.beginPath(); c.arc(ax, ay, 6 * dpr, 0, Math.PI * 2); c.fill(); c.stroke(); c.beginPath(); c.rect(bx - 5 * dpr, by - 5 * dpr, 10 * dpr, 10 * dpr); c.fill(); c.stroke();
      for (const [x, y, col, i] of H.stops) { const [sx, sy] = O.P(x, y), r = (S.pxStop === i ? 8 : 6.5) * dpr; c.beginPath(); c.arc(sx, sy - 14 * dpr, r, 0, Math.PI * 2); c.fillStyle = hex(col); c.fill(); c.lineWidth = 2.5 * dpr; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = 1 * dpr; c.strokeStyle = S.pxStop === i ? '#5B3DF5' : '#24213F'; c.stroke(); c.beginPath(); c.moveTo(sx, sy - 14 * dpr + r); c.lineTo(sx, sy); c.stroke(); }
      c.restore();
    };
    gr.bar = function () {
      if (!pxGrad()) return g0.bar.call(this);
      const o = tree.sel(), g = ok(o) && pgActive(o), cur = g || defaults();
      const set = (fn, fin = true) => { if (g) editG(fn, fin); else { fn(cur); SB.invalidate('ctxbar'); } // the settings also become the ones for the next gradient
        S.pxGStyle = cur.style; S.pxSteps = cur.steps; S.pxRadial = cur.type === 'radial'; S.pxDot = cur.dot; };
      const colors = g
        ? h('span.grad-stops', { title: 'The gradient’s colors: click one to change it' }, ...g.stops.map((q, i) => ({ q, i })).sort((x, y) => x.q.p - y.q.p).map(({ q, i }) => { const cb = W.colorBtn(hex(q.c), { label: `Color ${i + 1} (at ${Math.round(q.p * 100)}%)`, paint: true, input: c => editG(x => { x.stops[i] = { c: hex(c), p: x.stops[i].p }; }, false), change: () => { S.pxStop = i; SB.commit(); } }); if (S.pxStop === i) cb.classList.add('on'); return cb; }))
        : [W.colorBtn(S.brush.color, { label: 'First color', paint: true, input: c => { S.brush.color = c; } }), W.colorBtn(S.pxGrad2 || '#FFFFFF', { label: 'Second color', paint: true, input: c => { S.pxGrad2 = c; } })];
      return [colors, h('span.vsep'),
        W.seg(cur.style, STYLES, v => set(x => { x.style = v; })),
        W.seg(cur.type === 'radial' ? 'radial' : 'linear', [['linear', 'Linear'], ['radial', 'Radial', 'Around where you start']], v => set(x => { x.type = v; })),
        W.popSlider('Steps', cur.steps, { min: 2, max: 64, title: 'How many colors from the first to the last (bands)', input: v => set(x => { x.steps = v; }, false), change: () => g && SB.commit() }),
        cur.style === 'halftone' ? W.popSlider('Dot size', cur.dot, { min: 2, max: 16, unit: ' px', title: 'How many pixels across each halftone dot cell is', input: v => set(x => { x.dot = v; }, false), change: () => g && SB.commit() }) : null,
        g ? W.btn('Reverse', () => editG(x => { x.stops = x.stops.map(q => ({ c: q.c, p: U.r2(1 - q.p) })); }), { cls: 'sm ghost' }) : null,
        g && S.pxStop != null && g.stops.length > 2 ? W.btn('Remove color', () => { editG(x => { x.stops = x.stops.filter((q, i) => i !== S.pxStop); }); S.pxStop = null; }, { cls: 'sm ghost', icon: 'trash' }) : null,
        g ? h('span.vsep') : null,
        g ? W.btn('To vector', e => { const r = e.currentTarget.getBoundingClientRect(); SB.menu.open(r.left, r.bottom + 4, [{ head: 'Make it editable vector art' }, { label: 'A vector gradient (smooth, edit it with the Gradient tool)', icon: 'gradient', run: () => toVector('grad') }, { label: 'Vector shapes (the same pixels, one shape per color)', icon: 'pen', run: () => toVector('colors') }]); }, { cls: 'sm', title: 'Turn this gradient into a vector drawing you can edit' }) : null,
        g ? W.btn('Done', () => { S.pxGradSel = null; S.pxStop = null; SB.invalidate('ctxbar'); SB.dirty(); }, { cls: 'sm ghost' }) : null,
        PX.on() ? PX.fillAllCheck() : null,
        W.info(['Pixel art: drag across an area. Its pixels (the joined squares of one color of the selected layer, up to the screen\'s edges; with All layers, as the screen shows them) get the colors, from where you press to where you let go. Shift: level or upright.',
          'Then change it: drag the ends or the line on the stage, slide the color dots, double-click the line for another color. Click a gradient you made to edit it again.',
          'Normal: plain bands (Steps). Dithering: a checker pattern between the bands, like old games. Halftone: dots that grow from one color into the next (Dot size).',
          'To vector turns it into a vector drawing: a smooth gradient you can keep editing, or one shape per color.'], 'Pixel gradient')];
    };
  }

  // ---------- the panel (and Screen settings): Pixel art for this screen
  /** The Pixel art rows. after: run after each change (a dialog redraws itself). */
  PX.rows = after => {
    const p = S.project, on = PX.on(), z = PX.size(), set = v => { PX.set(v); if (after) after(); };
    return [
      W.row('', W.check(on, 'This screen is pixel art', v => set({ on: v }))),
      on ? W.row('Size', sizeSelect(null, set)) : null,
      on ? W.row('Pixels across', W.num(z.w, { min: 1, max: Math.min(1024, S.project.w), step: 1, label: 'Pixels across the screen (any number)', change: v => set({ w: U.clamp(Math.round(+v || z.w), 1, Math.min(1024, Math.round(S.project.w))) }) }), h('span.hint', null, `× ${z.h} down`)) : null,
      on ? W.row('Each pixel', W.num(U.r2(z.cs), { min: 1, max: p.w, step: 0.5, label: 'Screen px per pixel (the pixel ratio)', change: v => set({ w: U.clamp(Math.round(p.w / Math.max(1, +v || z.cs)), 1, Math.min(1024, Math.round(p.w))) }) }), h('span.hint', null, 'screen px')) : null,
      on ? W.row('', W.check(p.pixel.hard !== false, 'Sharp edges (each pixel on or off)', v => set({ hard: v }))) : null,
      h('p.hint', null, on ? `${z.w} × ${z.h} pixels; each one is ${U.r1(z.cs)} screen px. Everything on this screen turns into pixels, on the stage and in exports. Draw with the Pixel brush (Shift+B).`
        : 'Turn it on to make everything on this screen pixels on one grid (shapes, text and drawings too), then draw with the Pixel brush (Shift+B).'),
    ];
  };
  if (SB.inspector) (SB.inspector.project = SB.inspector.project || []).push(() => SB.fields.section('Pixel art', PX.rows(), { key: 'pixelart', closed: !PX.on() }));
})(window.SB);

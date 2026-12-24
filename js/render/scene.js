/* Draws the whole scene for a time: background, then layers back to front,
   with effects, masks and frame strokes. Also bounds and hit testing. */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, TR = SB.tracks, tree = SB.tree, X = SB.xf, G = SB.paths;

  /** A light copy of o with animated content and effect values filled in for time lt.
      scene.viewExtra(o, lt) can add values too (controllers drive colors and sizes this way). */
  function viewOf(o, lt) {
    let need = false; for (const id in o.tracks) if (!TR.TRANSFORM_SET.has(id) && id !== 'frame' && (!id.includes(':') || id.startsWith('fx:'))) { need = true; break; }
    const extra = scene.viewExtra ? scene.viewExtra(o, lt) : null, fv = o.type === 'shape' && o.frames && o.frames.length > 1 ? SB.frames.shapeView(o, lt) : null; // fv: that frame's own shape
    if (!need && !extra && !fv) return o;
    const v = Object.assign({}, o); v.effects = (o.effects || []).map(e => Object.assign({}, e));
    const put = (id, val) => { const parts = id.split(':'); if (parts[0] === 'fx' && parts.length === 3) { const e = v.effects.find(x => x.id === parts[1]); if (e) e[parts[2]] = parts[2] === 'on' || parts[2] === 'play' ? !!val : val; } else if (parts.length === 1) v[id] = val; };
    for (const id in o.tracks) { if (TR.TRANSFORM_SET.has(id) || id === 'frame') continue; put(id, TR.value(o, id, lt)); }
    if (fv) Object.assign(v, fv);
    if (extra) for (const id in extra) if (!TR.TRANSFORM_SET.has(id)) put(id, extra[id]);
    return v;
  }
  /** Animated lines: their clock T (the layer's time, run faster or slower by 'lnSp' — summed up, so keyed speed changes never jump) and 'lnAmt'. */
  function lineMotion(o, v, lt) {
    const L = lt + (o.phase || 0); if (o.type !== 'draw') return { T: L };
    let T = L * (v.lnSp ?? 1);
    if (TR.animated(o, 'lnSp')) { const n = Math.min(2000, Math.max(2, Math.ceil(Math.abs(lt) * 30))), dt = lt / n; T = (o.phase || 0) * TR.value(o, 'lnSp', 0); for (let i = 0; i < n; i++) T += TR.value(o, 'lnSp', (i + 0.5) * dt) * dt; }
    return { T, amt: v.lnAmt ?? 1 };
  }
  const isoNeeded = st => !!((st.px && st.px.length) || st.wave || st.boil || st.filters.length || st.glow || st.dblur || st.opacity < 0.999 || st.styles.length || st.trx || st.tints || (st.blend && st.blend !== 'normal'));
  const glowColor = o => o.type === 'text' ? o.color : o.type === 'shape' ? (o.fillOn ? o.fill : o.stroke) : '#7B5CFF';

  function wipe(c, b, clip) {
    if (!b) return; const w = b.x1 - b.x0, h = b.y1 - b.y0, u = clip.u; c.beginPath();
    if (clip.dir === 'left') c.rect(b.x0, b.y0, w * u, h); else if (clip.dir === 'right') c.rect(b.x1 - w * u, b.y0, w * u, h);
    else if (clip.dir === 'up') c.rect(b.x0, b.y0, w, h * u); else c.rect(b.x0, b.y1 - h * u, w, h * u);
    c.clip();
  }
  // ---------- layer styles: drop shadow, outline, inner shadow, each with a blend mode
  const BLEND_OP = { normal: 'source-over', add: 'lighter' };
  const op = b => BLEND_OP[b] || b || 'source-over';
  function fresh(key, W, H) { const c = U.poolCtx(W, H, key); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.filter = 'none'; c.clearRect(0, 0, W, H); return c; }
  /** Every pixel of c either fully there or gone (cut at half): sharp edges for pixel art. */
  function hardAlpha(c, W, H) { const id = c.getImageData(0, 0, W, H), d = id.data; for (let i = 3; i < d.length; i += 4) d[i] = d[i] < 128 ? 0 : 255; c.putImageData(id, 0, 0); }
  /** The layer's shape filled with one color. */
  function silhouette(cv, color, key) { const c = fresh(key, cv.width, cv.height); c.drawImage(cv, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = color; c.fillRect(0, 0, cv.width, cv.height); c.globalCompositeOperation = 'source-over'; return c; }
  /** Grow a silhouette by r pixels, smoothly at any size: dilate in steps that double (1, 1, 2, 4, 8…),
      each step copying the shape around a 24-point circle, so copies always overlap and edges stay round. */
  function dilate(src, r, W, H) {
    const steps = []; let done = 0, s = Math.min(1, r); while (done < r - 1e-3) { const st = Math.min(s, r - done); steps.push(st); done += st; s = Math.max(1, done); }
    let a = fresh(':st2', W, H); a.drawImage(src, 0, 0); let b = fresh(':st5', W, H);
    for (const st of steps) { b.clearRect(0, 0, W, H); const n = st < 2 ? 12 : 24; for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; b.drawImage(a.canvas, Math.cos(t) * st, Math.sin(t) * st); } b.drawImage(a.canvas, 0, 0); [a, b] = [b, a]; }
    return a.canvas;
  }
  /** A band 2r pixels wide centered on the edge of layer cv, in color, in one piece (a centered outline: no seam where its halves meet). */
  function ringBand(cv, color, r, W, H) {
    const inv = fresh(':er1', W, H); inv.fillStyle = '#000'; inv.fillRect(0, 0, W, H); inv.globalCompositeOperation = 'destination-out'; inv.drawImage(cv, 0, 0); inv.globalCompositeOperation = 'source-over';
    const gi = fresh(':er4', W, H); gi.drawImage(dilate(inv.canvas, r, W, H), 0, 0); // the outside grown in (kept apart: dilate reuses its canvases)
    const b = fresh(':er3', W, H); b.drawImage(dilate(silhouette(cv, color, ':st1').canvas, r, W, H), 0, 0); b.globalCompositeOperation = 'destination-in'; b.drawImage(gi.canvas, 0, 0); b.globalCompositeOperation = 'source-over'; return b.canvas;
  }
  /** A band r pixels wide just inside the edge of layer cv, in color: an outline drawn inside (or the inner half of a centered one). */
  function innerBand(cv, color, r, W, H) {
    const inv = fresh(':er1', W, H); inv.fillStyle = '#000'; inv.fillRect(0, 0, W, H); inv.globalCompositeOperation = 'destination-out'; inv.drawImage(cv, 0, 0); inv.globalCompositeOperation = 'source-over';
    const grown = dilate(inv.canvas, r, W, H), b = fresh(':er3', W, H); b.drawImage(cv, 0, 0); b.globalCompositeOperation = 'source-in'; b.fillStyle = color; b.fillRect(0, 0, W, H);
    b.globalCompositeOperation = 'destination-in'; b.drawImage(grown, 0, 0); b.globalCompositeOperation = 'source-over'; return b.canvas;
  }
  /** src blurred by bl px, worked out at ½ or ¼ size and scaled back up. */
  function softened(src, bl, W, H) {
    const k = bl > 24 ? 0.25 : 0.5, w = Math.max(1, Math.round(W * k)), hh = Math.max(1, Math.round(H * k)), a = fresh(':sb1', w, hh);
    a.filter = `blur(${(bl * k).toFixed(2)}px)`; a.drawImage(src, 0, 0, w, hh); a.filter = 'none';
    const O = fresh(':sb2', W, H); O.imageSmoothingEnabled = true; O.drawImage(a.canvas, 0, 0, W, H); return O.canvas;
  }
  /** Draw the outer styles (drop shadows, outlines) onto ctx; return the layer with its inner shadows. */
  function styled(ctx, cv, st, sc) {
    const W = cv.width, H = cv.height;
    for (const s of st.styles) {
      if (s.kind === 'inner') continue; let src = silhouette(cv, s.color, ':st1').canvas;
      if (s.kind === 'outline') { const pos = s.pos || 'out'; if (pos === 'in' || pos === 'center') continue; /* inside and centered: drawn over the layer (below) */ src = dilate(src, Math.max(0.5, (pos === 'center' ? s.size / 2 : s.size) * sc), W, H); } // Inside: drawn over the layer (below)
      else if (s.kind === 'drop' && s.size > 0) src = dilate(src, s.size * sc, W, H); // a bigger shadow: grown around the layer's shape
      const bl = s.blur * sc; if (bl > 6) src = softened(src, bl, W, H); // big blurs are made on a smaller copy (much faster, looks the same)
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = U.clamp(st.opacity * s.alpha, 0, 1); ctx.globalCompositeOperation = op(s.blend); if (s.blur && bl <= 6) ctx.filter = `blur(${bl.toFixed(2)}px)`; ctx.drawImage(src, s.dx * sc, s.dy * sc); ctx.restore();
    }
    const inner = st.styles.filter(s => s.kind === 'inner' || (s.kind === 'outline' && s.pos && s.pos !== 'out')); if (!inner.length) return cv;
    const sharp = !!(SB.pixel && SB.pixel.sharp && SB.pixel.sharp());
    const L = fresh(':st3', W, H); L.drawImage(cv, 0, 0);
    for (const s of inner) {
      if (s.kind === 'outline') { const r0 = Math.max(0.5, (s.pos === 'center' ? s.size / 2 : s.size) * sc), band = s.pos === 'center' ? ringBand(cv, s.color, r0, W, H) : innerBand(cv, s.color, r0, W, H); L.globalCompositeOperation = op(s.blend); L.globalAlpha = U.clamp(s.alpha, 0, 1); L.drawImage(band, 0, 0); L.globalAlpha = 1; L.globalCompositeOperation = 'source-over'; continue; }
      const m = fresh(':st4', W, H); m.fillStyle = s.color; m.fillRect(0, 0, W, H); m.globalCompositeOperation = 'destination-out'; if (s.blur) m.filter = `blur(${(s.blur * sc).toFixed(2)}px)`; m.drawImage(cv, s.dx * sc, s.dy * sc); m.filter = 'none'; m.globalCompositeOperation = 'destination-in'; m.drawImage(cv, 0, 0); if (sharp) hardAlpha(m, W, H); // a pixel art screen (or Pixel layer) with sharp edges: the shadow is fully on or off, like the drop shadow
      L.globalCompositeOperation = op(s.blend); L.globalAlpha = U.clamp(s.alpha, 0, 1); L.drawImage(m.canvas, 0, 0); L.globalAlpha = 1; L.globalCompositeOperation = 'destination-in'; L.drawImage(cv, 0, 0); L.globalCompositeOperation = 'source-over';
    }
    return L.canvas;
  }
  /** Change color effects: fill (solid color), tint (keeps light and shade), multiply. Each mixed in by its amount. */
  function tinted(cv, tints) {
    const W = cv.width, H = cv.height, L = fresh(':ti1', W, H); L.drawImage(cv, 0, 0);
    for (const t of tints) {
      const m = fresh(':ti2', W, H); m.drawImage(cv, 0, 0); m.globalCompositeOperation = t.mode === 'tint' ? 'color' : t.mode === 'multiply' ? 'multiply' : 'source-in';
      m.fillStyle = t.color; m.fillRect(0, 0, W, H); if (t.mode !== 'fill') { m.globalCompositeOperation = 'destination-in'; m.drawImage(cv, 0, 0); }
      L.globalAlpha = U.clamp(t.amt, 0, 1); L.globalCompositeOperation = 'source-atop'; L.drawImage(m.canvas, 0, 0); L.globalAlpha = 1; L.globalCompositeOperation = 'source-over';
    }
    return L.canvas;
  }
  /** Smear the layer along a direction: copies along the line, averaged. */
  function dirBlurred(cv, b, sc) {
    const W = cv.width, H = cv.height, len = b.len * sc, an = b.angle * Math.PI / 180, cx = Math.cos(an), cy = Math.sin(an); if (len < 0.5) return cv;
    // a box blur along the line made by doubling: each pass adds the picture to itself shifted (½ + ½, additive), so 2ⁿ evenly
    // spaced copies take n passes; few passes keep it smooth (no 8-bit banding). Very long smears work on a ½-size copy.
    const k = len > 90 ? 0.5 : 1, w = Math.max(1, Math.round(W * k)), hh = Math.max(1, Math.round(H * k)), lk = len * k;
    const m = U.clamp(Math.ceil(Math.log2(lk + 1)), 1, 8), step = lk / (Math.pow(2, m) - 1);
    let A = fresh(':db0', w, hh), B = fresh(':db1', w, hh); A.imageSmoothingEnabled = true; A.drawImage(cv, -cx * lk / 2, -cy * lk / 2, w, hh); // centred on the layer
    for (let j = 0; j < m; j++) { const d = step * Math.pow(2, j); B.clearRect(0, 0, w, hh); B.globalCompositeOperation = 'lighter'; B.globalAlpha = 0.5; B.drawImage(A.canvas, 0, 0); B.drawImage(A.canvas, cx * d, cy * d); B.globalAlpha = 1; B.globalCompositeOperation = 'source-over'; [A, B] = [B, A]; }
    const O = fresh(':db2', W, H); O.imageSmoothingEnabled = true; O.imageSmoothingQuality = 'high'; if (step > 1.2) O.filter = `blur(${Math.min(3, step / (2 * k)).toFixed(2)}px)`; O.drawImage(A.canvas, 0, 0, W, H); O.filter = 'none'; return O.canvas;
  }
  /** src blurred by bl px, worked out at ½ or ¼ size and scaled back up. */
  function softened(src, bl, W, H) {
    const k = bl > 24 ? 0.25 : 0.5, w = Math.max(1, Math.round(W * k)), hh = Math.max(1, Math.round(H * k)), a = fresh(':sb1', w, hh);
    a.filter = `blur(${(bl * k).toFixed(2)}px)`; a.drawImage(src, 0, 0, w, hh); a.filter = 'none';
    const O = fresh(':sb2', W, H); O.imageSmoothingEnabled = true; O.drawImage(a.canvas, 0, 0, W, H); return O.canvas;
  }
  /** Draw the outer styles (drop shadows, outlines) onto ctx; return the layer with its inner shadows. */
  function styled(ctx, cv, st, sc) {
    const W = cv.width, H = cv.height;
    for (const s of st.styles) {
      if (s.kind === 'inner') continue; let src = silhouette(cv, s.color, ':st1').canvas;
      if (s.kind === 'outline') { const pos = s.pos || 'out'; if (pos === 'in' || pos === 'center') continue; /* inside and centered: drawn over the layer (below) */ src = dilate(src, Math.max(0.5, (pos === 'center' ? s.size / 2 : s.size) * sc), W, H); } // Inside: drawn over the layer (below)
      else if (s.kind === 'drop' && s.size > 0) src = dilate(src, s.size * sc, W, H); // a bigger shadow: grown around the layer's shape
      const bl = s.blur * sc; if (bl > 6) src = softened(src, bl, W, H); // big blurs are made on a smaller copy (much faster, looks the same)
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = U.clamp(st.opacity * s.alpha, 0, 1); ctx.globalCompositeOperation = op(s.blend); if (s.blur && bl <= 6) ctx.filter = `blur(${bl.toFixed(2)}px)`; ctx.drawImage(src, s.dx * sc, s.dy * sc); ctx.restore();
    }
    const inner = st.styles.filter(s => s.kind === 'inner' || (s.kind === 'outline' && s.pos && s.pos !== 'out')); if (!inner.length) return cv;
    const sharp = !!(SB.pixel && SB.pixel.sharp && SB.pixel.sharp());
    const L = fresh(':st3', W, H); L.drawImage(cv, 0, 0);
    for (const s of inner) {
      if (s.kind === 'outline') { const r0 = Math.max(0.5, (s.pos === 'center' ? s.size / 2 : s.size) * sc), band = s.pos === 'center' ? ringBand(cv, s.color, r0, W, H) : innerBand(cv, s.color, r0, W, H); L.globalCompositeOperation = op(s.blend); L.globalAlpha = U.clamp(s.alpha, 0, 1); L.drawImage(band, 0, 0); L.globalAlpha = 1; L.globalCompositeOperation = 'source-over'; continue; }
      const m = fresh(':st4', W, H); m.fillStyle = s.color; m.fillRect(0, 0, W, H); m.globalCompositeOperation = 'destination-out'; if (s.blur) m.filter = `blur(${(s.blur * sc).toFixed(2)}px)`; m.drawImage(cv, s.dx * sc, s.dy * sc); m.filter = 'none'; m.globalCompositeOperation = 'destination-in'; m.drawImage(cv, 0, 0); if (sharp) hardAlpha(m, W, H); // a pixel art screen (or Pixel layer) with sharp edges: the shadow is fully on or off, like the drop shadow
      L.globalCompositeOperation = op(s.blend); L.globalAlpha = U.clamp(s.alpha, 0, 1); L.drawImage(m.canvas, 0, 0); L.globalAlpha = 1; L.globalCompositeOperation = 'destination-in'; L.drawImage(cv, 0, 0); L.globalCompositeOperation = 'source-over';
    }
    return L.canvas;
  }
  /** Change color effects: fill (solid color), tint (keeps light and shade), multiply. Each mixed in by its amount. */
  function tinted(cv, tints) {
    const W = cv.width, H = cv.height, L = fresh(':ti1', W, H); L.drawImage(cv, 0, 0);
    for (const t of tints) {
      const m = fresh(':ti2', W, H); m.drawImage(cv, 0, 0); m.globalCompositeOperation = t.mode === 'tint' ? 'color' : t.mode === 'multiply' ? 'multiply' : 'source-in';
      m.fillStyle = t.color; m.fillRect(0, 0, W, H); if (t.mode !== 'fill') { m.globalCompositeOperation = 'destination-in'; m.drawImage(cv, 0, 0); }
      L.globalAlpha = U.clamp(t.amt, 0, 1); L.globalCompositeOperation = 'source-atop'; L.drawImage(m.canvas, 0, 0); L.globalAlpha = 1; L.globalCompositeOperation = 'source-over';
    }
    return L.canvas;
  }
  /** Smear the layer along a direction: copies along the line, averaged. */
  function dirBlurred(cv, b, sc) {
    const W = cv.width, H = cv.height, len = b.len * sc, a = b.angle * Math.PI / 180; if (len < 0.5) return cv;
    // a smear is soft anyway: work on a smaller copy (¼ for long smears), then scale back up
    const k = len > 40 ? 0.25 : len > 12 ? 0.5 : 1, w = Math.max(1, Math.round(W * k)), hh = Math.max(1, Math.round(H * k)), sm = fresh(':db0', w, hh), L = fresh(':db1', w, hh);
    sm.imageSmoothingEnabled = true; sm.drawImage(cv, 0, 0, w, hh); const lk = len * k, n = U.clamp(Math.ceil(lk / 1.5), 2, 32);
    for (let i = 0; i < n; i++) { const d = (i / (n - 1) - 0.5) * lk; L.globalAlpha = 1 / (i + 1); L.drawImage(sm.canvas, Math.cos(a) * d, Math.sin(a) * d); }
    L.globalAlpha = 1; if (k === 1) return L.canvas;
    const O = fresh(':db2', W, H); O.imageSmoothingEnabled = true; O.drawImage(L.canvas, 0, 0, W, H); return O.canvas;
  }
  /** Copy an isolated layer canvas onto ctx with opacity, filters, glow, wave, layer styles and its blend mode. */
  /** The Wave effect along a direction (ang, degrees): the picture is turned, waved in strips, and turned back. */
  let wvA = null, wvB = null;
  function waved(cv, wv, sc) {
    const W = cv.width, H = cv.height, a = wv.ang * Math.PI / 180, D = Math.ceil(Math.hypot(W, H)) + 2;
    wvA = wvA || document.createElement('canvas'); wvB = document.createElement('canvas');
    if (wvA.width < D || wvA.height < D) { wvA.width = D; wvA.height = D; }
    const c = wvA.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, D, D); c.translate(D / 2, D / 2); c.rotate(-a); c.drawImage(cv, -W / 2, -H / 2);
    wvB.width = W; wvB.height = H; const o = wvB.getContext('2d'); o.translate(W / 2, H / 2); o.rotate(a);
    const strip = Math.max(2, Math.round(3 * Math.max(1, sc * 1.4)));
    for (let y = 0; y < D; y += strip) { const dx = Math.sin(y / sc * 0.028 + wv.T * 5) * wv.amp * sc; o.drawImage(wvA, 0, y, D, strip, -D / 2 + dx, -D / 2 + y, D, strip); }
    return wvB;
  }
  /** An adjustment layer (js/effects/adjust.js): its effects change everything already drawn under it on this canvas (in a
      group: what is under it in the group), like After Effects. Looks (blur, glow, black & white, color, shadows…) apply to
      the picture; moving effects (shake, float, spin…) move it, like a camera. Its opacity mixes the change in. */
  function adjustBelow(ctx, o, lt, opt, sc) {
    if (noFxOf(opt, o) === true) return; const tr = TR.transform(o, lt), st = SB.fx.state(viewOf(o, lt), lt, tr, { noFx: noFxOf(opt, o), sc }); // viewOf: its keyed effect settings if (opt.alphaMul != null) st.opacity *= opt.alphaMul;
    const real = (typeof CanvasRenderingContext2D !== 'undefined' && ctx instanceof CanvasRenderingContext2D) || (typeof OffscreenCanvasRenderingContext2D !== 'undefined' && ctx instanceof OffscreenCanvasRenderingContext2D); if (!real) return; // (an SVG export can't take it)
    const op = U.clamp(st.opacity, 0, 1), cvs = ctx.canvas, W = cvs.width, H = cvs.height; if (op <= 0.002 || !W || !H) return;
    const k0 = tr.scale || 1, dx = st.x - tr.x, dy = st.y - tr.y, dr = st.rot - tr.rot, ksx = st.sx / (k0 * (tr.scx ?? 1)), ksy = st.sy / (k0 * (tr.scy ?? 1));
    const moved = Math.abs(dx) > 1e-3 || Math.abs(dy) > 1e-3 || Math.abs(dr) > 1e-3 || Math.abs(ksx - 1) > 1e-4 || Math.abs(ksy - 1) > 1e-4;
    if (!st.filters.length && !(st.px && st.px.length) && !st.glow && !st.dblur && !st.styles.length && !st.tints && !st.wave && !moved && !(o.blend && o.blend !== 'normal')) return;
    const cp = document.createElement('canvas'); cp.width = W; cp.height = H; cp.getContext('2d').drawImage(cvs, 0, 0); let src = cp;
    if (moved) { const m = document.createElement('canvas'); m.width = W; m.height = H; const c = m.getContext('2d'), k = opt.root ? Math.hypot(opt.root.a, opt.root.b) || sc : sc;
      c.translate(W / 2 + dx * k, H / 2 + dy * k); c.rotate(dr * Math.PI / 180); c.scale(ksx, ksy); c.drawImage(cp, -W / 2, -H / 2); src = m; }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, W, H); if (op < 0.999) { ctx.globalAlpha = 1 - op; ctx.drawImage(cp, 0, 0); } ctx.restore();
    composite(ctx, src, Object.assign({}, st, { opacity: op, blend: o.blend && o.blend !== 'normal' ? o.blend : null }), sc, '#FFFFFF');
  }
  function composite(ctx, cv, st, sc, gcol, warpBoil) {
    if (st.trx && SB.transitions) cv = SB.transitions.composite(cv, st._M, st._B, st.trx.tr, st.trx.t); // designed transitions: masks, cuts, pieces
    if (st.px && st.px.length && SB.pxFilters) cv = SB.pxFilters.run(cv, st.px, sc); // Filters (js/effects/filters.js)
    if (st.tints) cv = tinted(cv, st.tints);
    if (st.dblur) cv = dirBlurred(cv, st.dblur, sc);
    if (st.styles.length) cv = styled(ctx, cv, st, sc);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = U.clamp(st.opacity, 0, 1); if (st.blend && st.blend !== 'normal') ctx.globalCompositeOperation = op(st.blend);
    if (st.filters.length) ctx.filter = st.filters.join(' ');
    if (st.glow) { ctx.shadowColor = st.glowColor || gcol; ctx.shadowBlur = st.glow * sc; }
    if (st.wave && st.wave.ang && Math.abs(st.wave.ang % 360) > 0.5) { cv = waved(cv, st.wave, sc); st = Object.assign({}, st, { wave: null }); }
    const W = cv.width, H = cv.height, bw = warpBoil && st.boil;
    if (st.wave || bw) {
      const strip = Math.max(2, Math.round(3 * Math.max(1, sc * 1.4)));
      for (let y = 0; y < H; y += strip) {
        let dx = 0; const yp = y / sc;
        if (st.wave) dx += Math.sin(yp * 0.028 + st.wave.T * 5) * st.wave.amp * sc;
        if (bw) dx += U.noise(yp * 0.02 + st.boil.step * 7.31, st.boil.seed) * st.boil.amp * 1.4 * sc;
        ctx.drawImage(cv, 0, y, W, strip, dx, y, W, strip);
      }
    } else ctx.drawImage(cv, 0, 0);
    ctx.restore();
  }

  const skip = o => { const def = SB.types.get(o.type); return !def || !def.visual || def.render === false || (o.hidden && !(S.ixPlay && o._ix && o._ix.visible === 1)) || (o.refOnly && S.exporting); }; // interactions can show a hidden layer; a reference layer stays out of exports
  /** No effects for o (true), only its looks ('looks', while drawing on it), or all (false). */
  const noFxOf = (opt, o) => !!opt.noFx && opt.noFx.has(o.id) && (opt.noFx.looks ? 'looks' : true);
  /** Draw a list back to front. time is on this list's clock (see tree.js). */
  function renderList(ctx, list, time, M, opt, sc, depth) {
    if (opt.T == null) opt.T = S.time;
    if (!opt.root) opt.root = M; // the matrix of the stage itself, used to place layers that follow bones
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i]; if (skip(o)) continue;
      const u = tree.inner(o, time); let lt = u == null ? NaN : u - o.start; // a cut clip shows nothing between its parts
      if (!(lt >= 0 && lt < o.dur)) { if (!(opt.showSel && opt.showSel.has(o.id))) continue; lt = U.clamp(tree.inner(o, time, true) - o.start, 0, Math.max(0, o.dur - 1e-4)); }
      if (!TR.shown(o, lt)) continue; // its Shown keys hide it here
      if (opt.leaf && o.type !== 'group' && !o.isMask && !opt.leaf(o)) continue; // drawing only some layers (a pixel art screen draws its smooth layers apart)
      for (const f of scene.before) f(ctx, o, opt, sc);
      const fo = opt.fadeOut, op = fo && o !== fo && !tree.isDesc(o, fo) && !tree.isDesc(fo, o) ? Object.assign({}, opt, { fadeOut: null, alphaMul: (opt.alphaMul ?? 1) * 0.3 }) : opt; // inside a symbol: layers outside it are faded
      if (o.type === 'adjust') adjustBelow(ctx, o, lt, op, sc); else if (o.type === 'group') drawGroup(ctx, o, lt, time, M, op, sc, depth); else drawLeaf(ctx, o, lt, M, op, sc);
    }
  }
  // ---------- the Duplicate effect (js/effects/library.js): where each copy goes, in the layer's parent space
  /** A path layer's first line, as points in the parent space of the layer being copied (M: that parent on the canvas). */
  function pathPoints(L, M, opt) {
    const lt = tree.localTime(L, opt.T), v = viewOf(L, lt); let s = null;
    if (L.type === 'shape') s = SB.types.get('shape').asPath(SB.frames.shapeView ? (L.frames && L.frames.length > 1 ? SB.frames.shapeView(L, lt) || v : v) : v);
    else if (L.type === 'draw') { const fr = L.frames[SB.frames.index(L, lt)] || L.frames[0]; s = fr && fr.strokes.find(x => !x.er); }
    const line = s && G.lines(s)[0]; if (!line || line.length < 4) return null;
    const Q = M.inverse().multiply(opt.root || M).multiply(X.worldAt(L, opt.T)), out = [];
    for (let i = 0; i < line.length; i += 2) { const q = Q.transformPoint(U.pt(line[i], line[i + 1])); out.push(q.x, q.y); }
    return out;
  }
  /** n points spread evenly along a polyline by length: [x, y, angle°]. */
  function along(pts, n) {
    const L = [0]; for (let i = 2; i < pts.length; i += 2) L.push(L[L.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1])); const tot = L[L.length - 1] || 1, out = [];
    const closed = Math.hypot(pts[0] - pts[pts.length - 2], pts[1] - pts[pts.length - 1]) < 1e-3;
    for (let k = 0, j = 1; k < n; k++) { const d = tot * (n < 2 ? 0 : k / (closed ? n : n - 1)); while (j < L.length - 1 && L[j] < d) j++; const a = 2 * (j - 1), b = 2 * j, f = U.clamp((d - L[j - 1]) / Math.max(1e-9, L[j] - L[j - 1]), 0, 1);
      out.push([pts[a] + (pts[b] - pts[a]) * f, pts[a + 1] + (pts[b + 1] - pts[a + 1]) * f, Math.atan2(pts[b + 1] - pts[a + 1], pts[b] - pts[a]) * 180 / Math.PI]); }
    return out;
  }
  /** Two effect lists part-way: numbers and colors of the same kind of effect blend; one only the end layer has grows in. */
  function mixFx(A, B, f) {
    const out = [], used = new Set(), num = (p, a, b) => p.type === 'color' ? (SB.paint ? SB.paint.mix(a, b, f) : f < 0.5 ? a : b) : U.lerp(a, b, f);
    for (const e of A) { if (e.type === 'duplicate') continue; const j = B.findIndex((x, i) => !used.has(i) && x.type === e.type), d = SB.effects.get(e.type); if (j < 0 || !d) { out.push(e); continue; } used.add(j); const g = B[j], r = Object.assign({}, e); for (const k in d.params) { const p = d.params[k]; if (!p.options) r[k] = num(p, e[k] ?? p.def, g[k] ?? p.def); } out.push(r); }
    B.forEach((g, i) => { const d = SB.effects.get(g.type); if (used.has(i) || g.type === 'duplicate' || !d || g.on === false) return; const r = Object.assign({}, g); for (const k in d.params) { const p = d.params[k]; if (!p.options && p.type !== 'color') r[k] = U.lerp(p.min >= 0 ? p.min : p.def, g[k] ?? p.def, f); } out.push(r); });
    return out;
  }
  /** The copies: [{ T (the copy's move in parent space), a (opacity), fx (its own effects, when they change from copy to copy) }], or null (just the layer). */
  function copySpecs(st, o, v, M, opt) {
    const c = st.copies; if (!c) return null; const x0 = st.x, y0 = st.y, pat = c.pattern || 'grid', n0 = c.count, pts = [];
    if (pat === 'grid') { if (c.cols <= 1 && c.rows <= 1) return null; for (let j = 0; j < c.rows; j++) for (let i = 0; i < c.cols; i++) pts.push([x0 + i * c.dx, y0 + j * c.dy, 0]); }
    else if (pat === 'circle') { const full = c.arc >= 359.5; for (let k = 0; k < n0; k++) { const a = c.start + c.arc * k / (full ? n0 : Math.max(1, n0 - 1)), r = a * Math.PI / 180; pts.push([x0 + Math.cos(r) * c.radius, y0 + Math.sin(r) * c.radius, a + 90]); } }
    else if (pat === 'spiral') { for (let k = 0; k < n0; k++) { const f = n0 > 1 ? k / (n0 - 1) : 0, a = c.start + 360 * c.turns * f, r = a * Math.PI / 180, R = U.lerp(c.radius, c.radius2, f); pts.push([x0 + Math.cos(r) * R, y0 + Math.sin(r) * R, a + 90]); } }
    let E = c.end ? tree.find(c.end) : null; if (E === o || (E && tree.isDesc && tree.isDesc(o, E))) E = null;
    const endAt = E && (() => { const lt = tree.localTime(E, opt.T), tr = TR.transform(E, lt), Q = M.inverse().multiply(opt.root || M).multiply(X.worldAt(tree.parentOf(E), opt.T)), q = Q.transformPoint(U.pt(tr.x, tr.y)); return { x: q.x, y: q.y, sx: tr.scale * (tr.scx ?? 1), sy: tr.scale * (tr.scy ?? 1), rot: tr.rot, opacity: tr.opacity, v: viewOf(E, lt) }; })();
    if (pat === 'path') { const L = c.path ? tree.find(c.path) : null, line = L && L !== o ? pathPoints(L, M, opt) : null; if (!line) return null; pts.push(...along(line, n0)); }
    if (pat === 'line') { if (!endAt) return null; for (let k = 0; k < n0; k++) { const f = n0 > 1 ? k / (n0 - 1) : 0; pts.push([U.lerp(x0, endAt.x, f), U.lerp(y0, endAt.y, f), 0]); } }
    if (!pts.length) return null;
    const n = pts.length, sx0 = st.sx || 1e-6, sy0 = st.sy || 1e-6;
    const gx = endAt ? endAt.sx / sx0 : c.scaleEnd, gy = endAt ? endAt.sy / sy0 : c.scaleEnd, gr = endAt ? endAt.rot - st.rot : c.rotEnd, ga = endAt ? (st.opacity > 1e-3 ? endAt.opacity / st.opacity : 1) : c.fadeEnd;
    const ownFx = endAt && ((endAt.v.effects || []).length || (v.effects || []).some(e => e.type !== 'duplicate')) ? (v.effects || []) : null;
    const looks = endAt && E.type === o.type ? ['fill', 'stroke', 'color', 'color2', 'bg', 'outlineColor'].filter(k => typeof v[k] === 'string' && typeof endAt.v[k] === 'string' && v[k] !== endAt.v[k]) : []; // the end layer's colors, when it is the same kind of layer
    return pts.map(([x, y, ang], k) => {
      const f = n > 1 ? k / (n - 1) : 0, rot = (c.orient && pat !== "grid" && pat !== "line" ? ang : 0) + gr * f;
      const T = new DOMMatrix().translateSelf(x, y).rotateSelf(rot).scaleSelf(U.lerp(1, gx, f), U.lerp(1, gy, f)).translateSelf(-x0, -y0);
      const look = looks.length ? Object.fromEntries(looks.map(k => [k, SB.paint ? SB.paint.mix(v[k], endAt.v[k], f) : f < 0.5 ? v[k] : endAt.v[k]])) : null;
      return { T, a: U.clamp(U.lerp(1, ga, f), 0, 1), fx: ownFx || look ? mixFx(ownFx || v.effects || [], ownFx ? endAt.v.effects || [] : [], f) : null, look };
    });
  }
  /** The matrices of a layer and its copies, with each copy's opacity: [[matrix, a]]. */
  function copiesOf(specs, M, Mo) { if (!specs) return [[Mo, 1]]; const Mi = M.inverse(); return specs.map(s => [M.multiply(s.T).multiply(Mi).multiply(Mo), s.a]); }
  /** Layer matrix on the canvas, carried by a bone when the layer is attached to one. */
  function placed(o, M, st, opt) {
    let Mo = M.multiply(X.matrix(st));
    const D = X.follow && o.bind ? X.follow(o, opt.T) : null;
    if (D) Mo = opt.root.multiply(D).multiply(opt.root.inverse()).multiply(Mo);
    return Mo;
  }
  function drawGroup(ctx, g, lt, time, M, opt, sc, depth) {
    const v = viewOf(g, lt), st = SB.fx.state(v, lt, TR.transform(g, lt), { noFx: noFxOf(opt, g), sc }); if (g.blend) st.blend = g.blend;
    if (opt.alphaMul != null) { st.opacity *= opt.alphaMul; opt = Object.assign({}, opt, { alphaMul: null }); }
    if (st.opacity <= 0.002 || st.sx === 0) return;
    const ct = g.seq ? lt + (g.inPoint || 0) : g.start + lt; // a shot runs on its own clock
    const GM = placed(g, M, st, opt), mk = SB.masks ? SB.masks.of(g, ct) : null;
    // a visible mask shape is drawn first, so it always sits behind what it masks
    if (mk && mk.maskVisible) renderList(ctx, [mk], ct, GM, Object.assign({}, opt, { alphaMul: st.opacity }), sc, depth + 1);
    const iso = isoNeeded(st) || !!mk || g.children.some(c => c.type === 'adjust' && !c.hidden), W = ctx.canvas.width, H = ctx.canvas.height, L = iso ? U.poolCtx(W, H, ':g' + depth) : ctx;
    if (iso) { L.setTransform(1, 0, 0, 1, 0, 0); L.clearRect(0, 0, W, H); }
    if (st.trx) { st._M = GM; st._B = SB.types.get('group').bounds(g); }
    if (st.clip) { L.save(); L.setTransform(GM); wipe(L, SB.types.get('group').bounds(g), st.clip); }
    for (const [Gk, ca] of copiesOf(copySpecs(st, g, v, M, opt), M, GM)) renderList(L, mk ? g.children.filter(c => c !== mk) : g.children, ct, Gk, ca < 0.999 ? Object.assign({}, opt, { alphaMul: ca }) : opt, sc, depth + 1);
    if (st.clip) L.restore();
    if (mk) {
      const MK = U.poolCtx(W, H, ':m' + depth); MK.setTransform(1, 0, 0, 1, 0, 0); MK.clearRect(0, 0, W, H);
      renderList(MK, [mk], ct, GM, Object.assign({}, opt, { noFx: null }), sc, depth + 1);
      L.save(); L.setTransform(1, 0, 0, 1, 0, 0); L.globalCompositeOperation = mk.isMask === 'out' ? 'destination-out' : 'destination-in'; L.drawImage(MK.canvas, 0, 0); L.restore();
    }
    if (iso) composite(ctx, L.canvas, st, sc, glowColor(g), true);
  }
  function drawLeaf(ctx, o, lt, M, opt, sc) {
    const cp = opt._copy; let v = viewOf(o, lt); if (cp) { v = Object.assign({}, v, cp.look, { effects: cp.fx }); M = M.multiply(cp.T); opt = Object.assign({}, opt, { _copy: null, alphaMul: (opt.alphaMul ?? 1) * cp.a }); } // one copy of the Duplicate effect, with its own effects
    const def = SB.types.get(o.type), st = SB.fx.state(v, lt, TR.transform(o, lt), { noFx: noFxOf(opt, o), sc }); if (o.blend) st.blend = o.blend;
    if (opt.alphaMul != null) st.opacity *= opt.alphaMul;
    if (st.opacity <= 0.002 || st.sx === 0) return;
    const specs = st.copies ? copySpecs(st, o, v, M, opt) : null;
    if (specs && specs[0].fx) { for (const s of specs) drawLeaf(ctx, o, lt, M, Object.assign({}, opt, { _copy: s, alphaMul: opt.alphaMul != null ? opt.alphaMul : null }), sc); return; } // copies blending into an end layer's effects: one by one
    const fi = SB.frames.index(o, lt); let fr = o.frames[fi] || o.frames[0] || { strokes: [] };
    // between two frames of a drawing: their lines morph into each other, or (when they can't) the two crossfade
    const chg = (o.type === 'draw' || o.type === 'shape') && o.frames.length > 1 ? SB.frames.change(o, lt) : null; let fade = null;
    if (o.type === 'pixels' && o.frames.length > 1 && SB.pixel && SB.pixel.morph) { const pc = SB.frames.change(o, lt); if (pc) fr = { strokes: [], px: SB.pixel.morph(o, pc.a, pc.b, pc.u) }; } // pixel art morphs square by square
    if (chg) { const sh = o.type === 'shape', withShape = (i, list) => sh ? [def.asPath(SB.frames.shapeAt(o, i, v))].concat(list) : list; // a shape morphs (or fades) its own outline too
      const pa = withShape(chg.a, (o.frames[chg.a] || { strokes: [] }).strokes), pb = withShape(chg.b, (o.frames[chg.b] || fr).strokes), pairs = chg.mode === 'morph' ? SB.frames.morphPairs(pa, pb, { mode: o.morphMode }) : null; if (pairs) fr = { strokes: SB.frames.morphAt(pairs, chg.u), noBase: sh }; else { fr = sh ? { strokes: pb, noBase: true } : o.frames[chg.b] || fr; fade = { prev: pa, u: chg.u }; } }
    const vec = o.type === 'draw' || o.type === 'shape';
    const Mo = placed(o, M, st, opt), bm = scene.deformer && o.bind ? scene.deformer(o, opt.T, Mo, opt.root) : null, wm = scene.warper && o.warp ? scene.warper(o, opt.T, Mo, opt.root) : null; // bones, then a warp grid (js/rig/warp.js)
    const map = bm && wm ? (x, y) => { const q = bm(x, y); return wm(q[0], q[1]); } : bm || wm;
    const iso = !!(st.shatter && st.shatter.u > 0) || !!st.wave || (st.boil && !vec) || fr.strokes.some(s => s.er) || st.styles.length > 0 || !!st.trx || !!st.tints || !!(st.blend && st.blend !== 'normal') || !!st.copies || !!st.dblur || !!(st.px && st.px.length);
    if (st.trx) { st._M = Mo; st._B = scene.bounds(v, lt, fi); }
    const W = ctx.canvas.width, H = ctx.canvas.height, t = iso ? U.poolCtx(W, H, ':s') : ctx;
    if (iso) { t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, W, H); }
    for (const [Mk, ca] of copiesOf(specs, M, Mo)) { // the Duplicate effect draws the layer several times
      t.save(); t.setTransform(Mk); t.globalAlpha = ca;
      if (!iso) { t.globalAlpha = U.clamp(st.opacity * ca, 0, 1); if (st.filters.length) t.filter = st.filters.join(' '); if (st.glow) { t.shadowColor = st.glowColor || glowColor(v); t.shadowBlur = st.glow * sc; } }
      if (st.clip) wipe(t, scene.bounds(v, lt, fi), st.clip);
      const sopt = Object.assign({ boil: vec ? st.boil : null, prog: st.prog, progRev: st.progRev, dash: st.dash, map }, lineMotion(o, v, lt)); // T, amt: animated brushes
      if (map && !vec) meshWarp(t, v, fr, st, map, Mk, fi, def, lt);
      else if (fade) { const a0 = t.globalAlpha; t.globalAlpha = a0 * (1 - fade.u); SB.strokes.draw(t, fade.prev, sopt); t.globalAlpha = a0 * fade.u; SB.strokes.draw(t, fr.strokes, sopt); t.globalAlpha = a0; }
      else { if (def.draw) def.draw.call(def, t, v, fr, st, sopt, lt); SB.strokes.draw(t, fr.strokes, sopt); } // lt: the layer's own time (particles)
      t.restore();
    }
    if (iso && st.shatter && st.shatter.u > 0 && SB.breakFx) shatter(t, st, v, lt, fi, Mo);
    if (iso) composite(ctx, t.canvas, st, sc, glowColor(v), !vec);
  }
  /** Break apart (js/effects/break.js): cut the drawn layer into pieces flying off. */
  let shCv = null;
  function shatter(t, st, v, lt, fi, Mo) {
    const b = scene.bounds(v, lt, fi); if (!b) return; const W = t.canvas.width, H = t.canvas.height, q = U.emptyBox();
    [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].forEach(([x, y]) => { const p = Mo.transformPoint(U.pt(x, y)); U.growBox(q, p.x, p.y); });
    const x0 = Math.max(0, Math.floor(q.x0) - 4), y0 = Math.max(0, Math.floor(q.y0) - 4), x1 = Math.min(W, Math.ceil(q.x1) + 4), y1 = Math.min(H, Math.ceil(q.y1) + 4), w = x1 - x0, h = y1 - y0; if (w < 2 || h < 2) return;
    if (!shCv) shCv = document.createElement('canvas'); if (shCv.width < w || shCv.height < h) { shCv.width = Math.max(shCv.width, w); shCv.height = Math.max(shCv.height, h); } const tmp = shCv.getContext('2d'); tmp.setTransform(1, 0, 0, 1, 0, 0); tmp.clearRect(0, 0, shCv.width, shCv.height); tmp.drawImage(t.canvas, x0, y0, w, h, 0, 0, w, h);
    const sh = st.shatter, pcs = SB.breakFx.cut(sh.id || 'l', w, h, sh.amt, sh.dir, sh.seed);
    t.save(); t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(x0, y0, w, h); t.translate(x0, y0); SB.breakFx.draw(t, tmp.canvas, pcs, sh.u, sh.amt); t.restore();
  }
  /** Bend a picture (text, image, video) with a bone rig: draw it flat, then warp it with a triangle mesh. */
  let meshCv = null;
  function meshWarp(t, v, fr, st, map, Mo, fi, def, lt) {
    const b = scene.bounds(v, lt, fi); if (!b) return;
    const bw = b.x1 - b.x0, bh = b.y1 - b.y0, k = U.clamp(U.matScale(Mo) * 1.2, 0.05, 2048 / Math.max(bw, bh));
    if (!meshCv) meshCv = document.createElement('canvas');
    const cw = Math.max(1, Math.ceil(bw * k)), ch = Math.max(1, Math.ceil(bh * k)); if (meshCv.width !== cw || meshCv.height !== ch) { meshCv.width = cw; meshCv.height = ch; }
    const mc = meshCv.getContext('2d'); mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, cw, ch); mc.setTransform(k, 0, 0, k, -b.x0 * k, -b.y0 * k);
    if (def.draw) def.draw.call(def, mc, v, fr, st, {}); SB.strokes.draw(mc, fr.strokes, {});
    const N = 12, V = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = b.x0 + bw * i / N, y = b.y0 + bh * j / N; V.push({ sx: (x - b.x0) * k, sy: (y - b.y0) * k, d: map(x, y) }); }
    const at = (i, j) => V[j * (N + 1) + i];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = at(i, j), bb = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); tri(t, meshCv, a, bb, c); tri(t, meshCv, a, c, d); }
  }
  function tri(c, img, p0, p1, p2) {
    const [x0, y0] = p0.d, [x1, y1] = p1.d, [x2, y2] = p2.d, cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3, ex = 1.1 / (U.matScale(c.getTransform()) || 1);
    const out = (x, y) => { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1; return [x + dx / d * ex, y + dy / d * ex]; };
    const q0 = out(x0, y0), q1 = out(x1, y1), q2 = out(x2, y2);
    c.save(); c.beginPath(); c.moveTo(q0[0], q0[1]); c.lineTo(q1[0], q1[1]); c.lineTo(q2[0], q2[1]); c.closePath(); c.clip();
    const s0x = p0.sx, s0y = p0.sy, s1x = p1.sx, s1y = p1.sy, s2x = p2.sx, s2y = p2.sy;
    const den = s0x * (s1y - s2y) + s1x * (s2y - s0y) + s2x * (s0y - s1y); if (Math.abs(den) < 1e-9) { c.restore(); return; }
    const a = (x0 * (s1y - s2y) + x1 * (s2y - s0y) + x2 * (s0y - s1y)) / den, b = (y0 * (s1y - s2y) + y1 * (s2y - s0y) + y2 * (s0y - s1y)) / den;
    const cc = (x0 * (s2x - s1x) + x1 * (s0x - s2x) + x2 * (s1x - s0x)) / den, d = (y0 * (s2x - s1x) + y1 * (s0x - s2x) + y2 * (s1x - s0x)) / den;
    const e = (x0 * (s1x * s2y - s2x * s1y) + x1 * (s2x * s0y - s0x * s2y) + x2 * (s0x * s1y - s1x * s0y)) / den;
    const f = (y0 * (s1x * s2y - s2x * s1y) + y1 * (s2x * s0y - s0x * s2y) + y2 * (s0x * s1y - s1x * s0y)) / den;
    c.transform(a, b, cc, d, e, f); c.drawImage(img, 0, 0); c.restore();
  }

  function drawBackground(ctx, time, sc, o = [0, 0]) {
    const p = S.project; ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.fillStyle = p.bg || '#fff';
    if (o[0] || o[1]) { ctx.setTransform(sc, 0, 0, sc, o[0], o[1]); ctx.fillRect(0, 0, p.w, p.h); } else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); }
    const m = p.bgImage && SB.media.get(p.bgImage); if (!m || !m.el) return;
    const img = m.el, iw = m.w, ih = m.h, W = p.w, H = p.h, fit = p.bgFit || 'cover', s0 = (p.bgScale ?? 100) / 100;
    const px = (p.bgPosX ?? 50) / 100, py = (p.bgPosY ?? 50) / 100, sx = (p.bgScrollX || 0) * time, sy = (p.bgScrollY || 0) * time;
    ctx.save(); ctx.setTransform(sc, 0, 0, sc, o[0], o[1]); ctx.globalAlpha = U.clamp((p.bgAlpha ?? 100) / 100, 0, 1);
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    if (fit === 'stretch') ctx.drawImage(img, sx, sy, W, H);
    else if (fit === 'cover' || fit === 'contain' || fit === 'none') {
      const s = fit === 'cover' ? Math.max(W / iw, H / ih) * s0 : fit === 'contain' ? Math.min(W / iw, H / ih) * s0 : s0;
      const dw = iw * s, dh = ih * s; ctx.drawImage(img, (W - dw) * px + sx, (H - dh) * py + sy, dw, dh);
    } else {
      const pat = ctx.createPattern(img, fit), tw = iw * s0, th = ih * s0, ox = (W - tw) * px + sx, oy = (H - th) * py + sy;
      if (pat.setTransform) pat.setTransform(new DOMMatrix().translateSelf(ox, oy).scaleSelf(s0, s0));
      ctx.fillStyle = pat;
      if (fit === 'repeat') ctx.fillRect(0, 0, W, H); else if (fit === 'repeat-x') ctx.fillRect(0, oy, W, th); else ctx.fillRect(ox, 0, tw, H);
    }
    ctx.restore();
  }

  const scene = SB.scene = {
    viewOf, lineMotion, composite, renderList, drawBackground, placed, tinted,
    // hooks filled in by js/rig/:
    deformer: null,   // (o, T, layerMatrix, stageMatrix) => (x, y) => [x, y]: bends a layer with its bones
    warper: null,     // the same for a warp grid (js/rig/warp.js)
    viewExtra: null,  // (o, lt) => { prop: value } set by controllers
    before: [],       // (ctx, o, opt, sc) called before each layer is drawn (ropes)
    /** Render everything at time t into ctx, scaled by sc (canvas px per project px). */
    /** opt.origin: where the screen's top-left is on the canvas (device pixels), when the canvas shows only part of it. */
    render(ctx, t, sc, opt = {}) { SB.stamp++; opt.T = t; const o = opt.origin || [0, 0], M = o[0] || o[1] ? new DOMMatrix([sc, 0, 0, sc, o[0], o[1]]) : U.scaleM(sc);
      // an adjustment layer set to leave the background alone: the layers are drawn apart, then put over the background
      const apart = !opt.noBg && S.objects.some(x => x.type === 'adjust' && x.adjBg === false && !x.hidden) && ctx.canvas && ctx.canvas.width;
      if (!apart) { if (!opt.noBg) drawBackground(ctx, t, sc, o); renderList(ctx, S.objects, t, M, opt, sc, 0); return; }
      const W = ctx.canvas.width, H = ctx.canvas.height, L = U.poolCtx(W, H, ':bgapart'); L.setTransform(1, 0, 0, 1, 0, 0); L.globalAlpha = 1; L.filter = 'none'; L.globalCompositeOperation = 'source-over'; L.clearRect(0, 0, W, H);
      renderList(L, S.objects, t, M, opt, sc, 0); drawBackground(ctx, t, sc, o); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(L.canvas, 0, 0); ctx.restore(); },

    /** Box in the object's own coordinates (content plus frame strokes). */
    bounds(o, lt = tree.localTime(o), fi = o.frames && o.frames.length ? SB.frames.index(o, lt) : 0) {
      const def = SB.types.get(o.type); if (!def || !def.visual) return null;
      let b = def.bounds(viewOf(o, lt), fi); b = b ? Object.assign({}, b) : U.emptyBox();
      if (o.type !== 'draw' && o.frames && o.frames[fi]) SB.paths.bounds(o.frames[fi].strokes, b);
      return U.boxOk(b) ? b : null;
    },
    /** Selection box on stage: 4 corners, top-center, up direction and the pivot. */
    /** A layer's box in its own space as it shows now: bent by a warp grid or sphere, the box of the bent shape. */
    shownBounds(o, lt) {
      const b = scene.bounds(o, lt); if (!b || !o.warp || !SB.warp || !SB.warp.toolMap) return b;
      const wm = SB.warp.toolMap(o); if (!wm) return b; const out = U.emptyBox(), n = 12;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { if (i && j && i < n && j < n && (i + j) % 3) continue; const [x, y] = wm.fwd(b.x0 + (b.x1 - b.x0) * i / n, b.y0 + (b.y1 - b.y0) * j / n); U.growBox(out, x, y); }
      return U.boxOk(out) ? out : b;
    },
    box(o) {
      const def = SB.types.get(o && o.type); if (!def || !def.visual) return null;
      const lt = tree.localTime(o), b = scene.shownBounds(o, lt); if (!b) return null;
      const M = X.world(o), tr = TR.transform(o, lt);
      const pts = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => M.transformPoint(U.pt(x, y)));
      const top = M.transformPoint(U.pt((b.x0 + b.x1) / 2, b.y0)), a = Math.atan2(M.b, M.a);
      return { b, M, pts, top, dir: { x: Math.sin(a), y: -Math.cos(a) }, anchor: M.transformPoint(U.pt(tr.ax, tr.ay)), aabb: pts.reduce((q, p) => U.growBox(q, p.x, p.y), U.emptyBox()) };
    },
    inside(o, P, padPx = 8) {
      const b = scene.shownBounds(o); if (!b) return false;
      const M = X.world(o), l = M.inverse().transformPoint(U.pt(P.x, P.y)), pad = padPx / (SB.view ? SB.view.k() : 1) / U.matScale(M);
      return l.x >= b.x0 - pad && l.x <= b.x1 + pad && l.y >= b.y0 - pad && l.y <= b.y1 + pad;
    },
    /** Top-most layer under a stage point (leaf layers; groups are entered). noMask: skip mask layers (the layers they cut are what you want). */
    hit(P, list = tree.rootList(), noMask) {
      let mk = null; // a mask under P that isn't selected: the layers it cuts come first, the mask only if none of them is there
      for (const o of list) {
        const def = SB.types.get(o.type); if (!def.visual || def.render === false || o.hidden || o.locked || tree.soloOut(o) || !tree.inRange(o) || (o.isMask && (noMask || (o.id !== S.sel && !o.maskVisible)))) continue;
        if (!TR.shown(o, tree.localTime(o))) continue;
        if (o.type === 'group') { const r = scene.hit(P, o.children, noMask); if (r) return r; continue; }
        if (scene.inside(o, P)) { if (o.isMask && o.id !== S.sel) { mk = mk || o; continue; } return o; }
      }
      return mk;
    },
  };
})(window.SB);

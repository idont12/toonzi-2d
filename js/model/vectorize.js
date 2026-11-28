/* Text → drawing. Right-click a text › Convert to drawing (vector): the letters become filled paths you can edit point by
   point, erase or bend with bones (the text can't be retyped afterwards). How: the text is drawn large in a hidden canvas,
   once for each part (the highlight box behind, the outline, the letters), each part's outline is traced (marching
   squares) and fitted with smooth curves, and each becomes a filled path in its color (holes in letters stay holes).
   The layer keeps its id, place, keys of its position, timing and effects, so rigs and controllers still find it.
   SB.vectorize = { text(o, quiet) → the new drawing layer, textStrokes(o, fr) → its strokes } */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, tree = SB.tree, G = SB.paths, TR = SB.tracks;
  const TEXT_PROPS = ['text', 'font', 'fontSize', 'color', 'bold', 'italic', 'outline', 'outlineColor', 'outlineW', 'outlinePos', 'weight', 'bgOn', 'bg', 'talign', 'tdir', 'hlPadX', 'hlPadY', 'hlRadius', 'hlAlpha', 'hlStyle', 'lineH', 'letter', 'fill2', 'fillGrad'];

  /** One part of the text (o drawn as it is), traced to filled paths in local space. */
  function trace(o, fr, box, color) {
    const def = SB.types.get('text'), span = Math.max(box.x1 - box.x0, box.y1 - box.y0, 1);
    const R = U.clamp(Math.min(220 / Math.max(8, o.fontSize || 40), 4096 / span), 0.25, 8); // ~220 px a letter, at most 4096 px
    const W = Math.ceil((box.x1 - box.x0) * R) + 4, H = Math.ceil((box.y1 - box.y0) * R) + 4;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    c.setTransform(R, 0, 0, R, (2 - box.x0 * R), (2 - box.y0 * R)); def.draw(c, o, fr, null);
    const px = c.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H); let any = 0;
    for (let i = 0; i < W * H; i++) if (px[i * 4 + 3] > 127) { m[i] = 1; any = 1; }
    if (!any) return null;
    const loops = SB.raster.traceMask(m, W, H), err = 0.45 / R + (o.fontSize || 40) * 0.0012, subs = [];
    for (const L of loops) {
      const pts = []; for (let i = 0; i < L.length; i += 2) pts.push((L[i] - 2) / R + box.x0, (L[i + 1] - 2) / R + box.y0);
      if (pts.length < 8) continue;
      const sub = G.fitSub(G.rdp(pts, 0.25 / R, true), err, { closed: true }); if (sub && sub.p.length >= 8) { sub.cl = 1; sub.p = sub.p.map(v => U.r2(v)); subs.push(sub); }
    }
    return subs.length ? { b: 1, subs, c: color, s: 0, fc: color, fr: 'evenodd' } : null;
  }
  /** The strokes for one frame of a text layer o (as it looks now), back to front: highlight, outline, letters. */
  function textStrokes(o, fr) {
    const def = SB.types.get('text'), fi = Math.max(0, o.frames.indexOf(fr)), b0 = def.bounds(o, fi), ow = o.outline ? (o.fontSize || 40) * (o.outlineW ?? 14) / 100 : 0;
    const box = { x0: b0.x0 - ow - 4, y0: b0.y0 - ow - 4, x1: b0.x1 + ow + 4, y1: b0.y1 + ow + 4 }, out = [];
    const part = extra => Object.assign({}, o, extra), over = o.outlinePos === 'over', ink = '#000', none = 'rgba(0,0,0,0)';
    const fade = (col, a) => { if (typeof col !== 'string' || a >= 1) return col; const m = col.match(/^#([0-9a-f]{6})/i); if (!m) return col; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${U.r2(a)})`; };
    if (o.bgOn) { const s = trace(part({ outline: false, color: none, bg: ink, hlAlpha: 100 }), fr, box, fade(o.bg, U.clamp((o.hlAlpha ?? 100) / 100, 0, 1))); if (s) out.push(s); }
    const line = o.outline ? trace(part({ bgOn: false, color: over ? none : ink, outlineColor: ink }), fr, box, o.outlineColor) : null; // under: letters and outline as one; over: only the ring
    if (line && !over) out.push(line);
    const s = trace(part({ bgOn: false, outline: false, color: ink }), fr, box, o.color); if (s) out.push(s);
    if (line && over) out.push(line);
    return out;
  }
  function text(o, quiet) {
    if (!o || o.type !== 'text') return null;
    const v = SB.scene.viewOf(o, tree.localTime(o)), src = o.frames && o.frames.length ? o.frames : [{ strokes: [] }];
    const frames = src.map((fr, i) => Object.assign(U.deep(fr), { strokes: textStrokes(Object.assign({}, v, { frames: src }), src[i]).concat(U.deep(fr.strokes || []).filter(s => !s.er)) }));
    if (!frames.some(f => f.strokes.length)) { if (!quiet) SB.toast('There is nothing to convert: the text is empty.'); return null; }
    const tracks = {}; for (const id in o.tracks) if (!TEXT_PROPS.includes(id)) tracks[id] = o.tracks[id];
    const d = Object.assign(U.deep(o), { type: 'draw', tracks, frames, play: o.frames && o.frames.length > 1 ? o.play || 'library' : 'loop' });
    TEXT_PROPS.forEach(k => delete d[k]); (d.effects || []).forEach(e => { if (e.type === 'typewriter') e.type = 'drawIn'; });
    const l = tree.listOf(o); l.splice(l.indexOf(o), 1, d); tree.reindex(); tree.select([d.id]); SB.commit();
    if (!quiet) SB.toast('Now a drawing: the letters are filled paths. Double-click to move their points.');
    return d;
  }
  SB.vectorize = { text, textStrokes };
})(window.SB);

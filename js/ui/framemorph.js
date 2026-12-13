/* Morphing between frames is set on a drawing's (or a Pixel art layer's) Frame keyframes (right-click › Morph to the next keyframe, js/ui/menus.js;
   played by js/model/frames.js and js/render/scene.js). This file adds "Morph between these": two or more selected shapes or drawings become one drawing
   whose frames are those shapes, keyed one after the other with Morph on. */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, tree = SB.tree, X = SB.xf, G = SB.paths;
  /** Morph between the selected shapes or drawings: a new drawing with one frame per layer (in stage place, top layer first), the
      frames keyed {gap}s apart from the playhead with Morph on; the layers it was made from are hidden (still there). */
  function morphBetween(items = tree.selected(), gap = 1) {
    const pxl = items.filter(o => o.type === 'pixels'); if (pxl.length > 1 && pxl.length === items.length) return morphPixels(pxl, gap);
    items = items.filter(o => o.type === 'shape' || o.type === 'draw' || o.type === 'persp'); if (items.length < 2) return SB.toast('Select two or more shapes or drawings to morph between them.');
    const order = tree.all(); items.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const lines = o => { const W0 = X.world(o); return (o.type === 'shape' ? [SB.types.get('shape').asPath(SB.scene.viewOf(o, tree.localTime(o)))] : o.type === 'persp' ? SB.persp.strokes(SB.scene.viewOf(o, tree.localTime(o))) : []).concat(o.type === 'draw' ? SB.frames.current(o).strokes : (o.frames[0] || { strokes: [] }).strokes).map(st => G.transformStroke(st, W0)); };
    const frames = items.map(o => ({ strokes: lines(o), name: o.name }));
    const T = tree.make('draw', { name: 'Morph', x: 0, y: 0, frames, play: 'library', start: 0, dur: Math.max(S.project.duration, U.r3(S.time + gap * (items.length - 1) + gap)) });
    T.tracks.frame = items.map((o, i) => Object.assign({ t: U.r3(S.time + i * gap), v: i, e: 'hold' }, i < items.length - 1 ? { morph: 'smooth' } : null));
    items.forEach(o => o.hidden = true); tree.rootList().unshift(T); tree.reindex(); tree.select([T.id]); SB.commit();
    const ok = frames.slice(1).every((f, i) => SB.frames.morphPairs(frames[i].strokes, f.strokes));
    SB.toast(ok ? `Morph: ${items.length} shapes, one every ${gap}s from the playhead. Play to see it; change the timing in the frame keyframes, the length in Between frames.` : 'Made, but some shapes don’t match line for line, so those changes crossfade. Shapes morph best when they have the same number of parts (two shapes, or two drawings with as many lines).');
    return T;
  }
  /** Pixel art layers: a new Pixel art layer on the first one's grid, one frame per layer (its squares where they sit on the stage), morphing square by square. */
  function morphPixels(items, gap) {
    const order = tree.all(); items.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const base = items[0], cs = base.cs || 1, Mb = X.world(base).inverse();
    const frames = items.map(o => {
      const px = {}, Mo = Mb.multiply(X.world(o)), c2 = o.cs || 1, src = SB.frames.current(o) || o.frames[0] || { px: {} };
      for (const k in src.px || {}) { const n = k.indexOf(','), i = +k.slice(0, n), j = +k.slice(n + 1), q = Mo.transformPoint(U.pt((i + 0.5) * c2, (j + 0.5) * c2)); px[Math.floor(q.x / cs) + ',' + Math.floor(q.y / cs)] = src.px[k]; }
      return { strokes: [], px, name: o.name };
    });
    const T = tree.make('pixels', { name: 'Morph', x: base.x, y: base.y, ax: base.ax || 0, ay: base.ay || 0, cs, frames, play: 'library', start: 0, dur: Math.max(S.project.duration, U.r3(S.time + gap * items.length)) });
    ['rot', 'scale', 'scx', 'scy'].forEach(k => { if (base[k] != null) T[k] = base[k]; });
    T.tracks.frame = items.map((o, i) => Object.assign({ t: U.r3(S.time + i * gap), v: i, e: 'hold' }, i < items.length - 1 ? { morph: 'smooth' } : null));
    const list = tree.listOf(base); items.forEach(o => o.hidden = true); list.splice(list.indexOf(base), 0, T); tree.reindex(); tree.select([T.id]); SB.commit();
    SB.toast(`Morph: ${items.length} pixel art layers, one every ${gap}s from the playhead. The squares grow, shrink and travel from one to the next.`);
    return T;
  }
  SB.menus.extra.push((o, items) => { const all = items || tree.selected(), px = all.filter(x => x.type === 'pixels'); if (px.length > 1 && px.length === all.length) return { label: 'Morph between these', run: () => morphBetween(px) };
    const sel = all.filter(x => x.type === 'shape' || x.type === 'draw' || x.type === 'persp'); return sel.length > 1 ? { label: 'Morph between these', run: () => morphBetween(sel) } : null; });
  SB.frameMorph = { morphBetween };
})(window.SB);

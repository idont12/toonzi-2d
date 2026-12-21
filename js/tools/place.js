/* Placing shapes and text by dragging. Shape (pick one) and Text in the tool bar arm this tool: their button stays on until
   you drag on the stage (the box you drag becomes the shape; Shift keeps it even, Alt grows it from the middle; a line
   follows the drag) or click (the usual size, centered there). Text: click where it goes (it grows with what you type),
   or drag a box (a text box: lines break to fit it, like Figma), then type. Afterwards it's back to Select. Esc or Done cancels.
   A shape goes into the selected drawing (or a new one) as a shape object (js/tools/liveshape.js): no layer of its own.
   SB.place.shape(kind), SB.place.text(), SB.place.kind() ('shape' | 'text' | null) */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, tree = SB.tree, X = SB.xf, h = U.h;
  let arm = null; // { kind: 'shape', shape } or { kind: 'text' }
  const FILLS = ['#7B5CFF', '#FF4F8B', '#1FB57A', '#2F7FF0', '#F4C430', '#FF8A3D'];
  const DIMS = { ellipse: [0.32, 0.32], star: [0.36, 0.36], arrow: [0.42, 0.2], bubble: [0.5, 0.36], line: [0.4, 0.02], triangle: [0.34, 0.3] };
  const name = () => arm && (arm.kind === 'text' ? 'text' : (SB.SHAPES[arm.shape] || 'shape').toLowerCase());
  /** Stage point → the space new layers live in (the open shot's, or the stage's). */
  function toParent(P) { const q = tree.ctx(); if (!q) return P; const m = X.world(q).inverse().transformPoint(U.pt(P.x, P.y)); return { x: m.x, y: m.y }; }
  const px = () => 1 / Math.max(0.01, SB.view.k ? SB.view.k() : 1); // one screen pixel in project units

  // ---------- shapes: a shape object drawn into a drawing (js/tools/liveshape.js), not a layer of its own
  const LS = () => SB.liveShape;
  const okDraw = o => { if (!o || o.type !== 'draw' || tree.locked(o) || tree.hidden(o) || !tree.inRange(o) || (SB.rigLib && SB.rigLib.isInstance(o))) return false; const g = SB.symbols && SB.symbols.outer(o); return !(g && g !== o && !g.drawIn); }; // (a layer inside a closed symbol only if it lets you draw on it)
  /** The drawing a new shape goes into: the selected one, or a new drawing named after the shape. */
  function drawingFor(k) {
    const sel = tree.sel(); if (okDraw(sel)) return { o: sel, made: false };
    const o = tree.make('draw', { name: SB.SHAPES[k] || 'Shape' }); tree.rootList().unshift(o); tree.reindex(); tree.select([o.id]); return { o, made: true };
  }
  /** Size and place shape object s (in drawing o, space sp) to the box from a to b (stage points). */
  function fitShape(d, a, b, e) {
    const sp = d.sp, A = sp.toLocal(a), B = sp.toLocal(b), sh = d.s.sh, min = 2 / Math.max(1e-6, sp.ws);
    if (sh.k === 'line') { const dx = B.x - A.x, dy = B.y - A.y; let ang = Math.atan2(dy, dx) * 180 / Math.PI; if (e && e.shiftKey) ang = Math.round(ang / 15) * 15; const len = Math.max(min, Math.hypot(dx, dy)), r = ang * Math.PI / 180;
      sh.w = U.r1(len); sh.h = U.r1(Math.max(1, d.s.s || 8)); const M = new DOMMatrix().translate(A.x + Math.cos(r) * len / 2, A.y + Math.sin(r) * len / 2).rotate(ang); sh.m = [M.a, M.b, M.c, M.d, M.e, M.f].map(U.r3); return LS().regen(d.s); }
    let w = Math.abs(B.x - A.x), hh = Math.abs(B.y - A.y); if (e && e.shiftKey) w = hh = Math.max(w, hh);
    const sx = Math.sign(B.x - A.x) || 1, sy = Math.sign(B.y - A.y) || 1, mid = e && e.altKey;
    sh.w = U.r1(Math.max(min, mid ? w * 2 : w)); sh.h = U.r1(Math.max(min, mid ? hh * 2 : hh));
    sh.m = [1, 0, 0, 1, U.r3(mid ? A.x : A.x + sx * w / 2), U.r3(mid ? A.y : A.y + sy * hh / 2)]; LS().regen(d.s);
  }
  function done(o) { arm = null; SB.tool.set('select'); if (o) tree.select([o.id]); SB.invalidate('rail', 'ctxbar'); }
  /** A shape was drawn: Edit points with it picked, so its box and diamonds show. */
  function doneShape(o, s) { arm = null; tree.select([o.id]); SB.tool.set('points'); S.selStrokes = new Set([s]); S.selPts = []; S.selPt = null; SB.invalidate('rail', 'ctxbar'); SB.dirty();
    SB.toast('Shape added to the drawing. Drag the orange diamond to round it, the box to size or turn it. Esc goes back to Select.'); }

  SB.tools.add({
    id: 'place', label: 'Place', icon: 'shape', hidden: true, cursor: 'crosshair', tip: 'Drag on the stage to place it',
    down(P) {
      if (!arm) return SB.tool.set('select');
      if (arm.kind === 'text') { SB.tool.drag = { kind: 'place', a: P, b: P }; return; }
      const k0 = arm.shape, k = LS().OLD[k0] || k0, tg = drawingFor(k0), o = tg.o; SB.frames.autoFrame(o); const fr = SB.frames.current(o); if (!fr) return;
      const n = fr.strokes.filter(x => x.sh).length, fill = FILLS[n % FILLS.length], s = LS().make(LS().KINDS[k] ? k : 'rect', 1, 1, null, { fill, r: k0 === 'round' ? 18 : 0, stroke: fill, strokeW: k === 'line' ? 8 : 0 });
      fr.strokes.push(s); const sp = SB.tool.space(o);
      SB.tool.drag = { kind: 'place', a: P, b: P, o, s, fr, sp, made: tg.made, moved: false }; fitShape(SB.tool.drag, P, P, null); SB.dirty();
    },
    move(P, e) {
      const d = SB.tool.drag; if (d && d.kind === 'pxshape') { d.b = P; d.e = { shiftKey: !!(e && e.shiftKey) }; SB.dirty(); return; }
      if (!d || d.kind !== 'place') return; d.b = P;
      if (Math.hypot(P.x - d.a.x, P.y - d.a.y) > 3 * px()) d.moved = true;
      if (d.s) { if (d.moved) fitShape(d, d.a, P, e); SB.bump ? SB.bump() : SB.dirty(); } else SB.dirty();
    },
    up(P, e) {
      const d = SB.tool.drag; SB.tool.drag = null; if (d && d.kind === 'pxshape') { const o = SB.pixel.shapes.put(arm.shape, d.a, P, e); return done(o); }
      if (!d || d.kind !== 'place') return;
      if (arm && arm.kind === 'text') {
        const o = tree.make('text'), A = toParent(d.a), B = toParent(P), drag = Math.hypot(B.x - A.x, B.y - A.y) > 6 * px();
        o.x = U.r1(drag ? (A.x + B.x) / 2 : A.x); o.y = U.r1(drag ? (A.y + B.y) / 2 : A.y);
        if (drag && Math.abs(B.x - A.x) > 12) { o.boxW = Math.round(Math.abs(B.x - A.x)); o.boxH = Math.round(Math.abs(B.y - A.y)); o.talign = 'left'; o.text = 'Type here'; o.fontSize = Math.round(S.project.h * 0.045); o.bold = false; o.weight = 500; } // a dragged box: a text box, like Figma (lines break to fit it)
        tree.add(o); done(o); setTimeout(() => SB.textEdit.start(o), 40); return;
      }
      const o = d.o; if (!o || !d.s) return done(null);
      if (!d.moved) { const k = arm.shape, base = Math.min(S.project.w, S.project.h) / Math.max(1e-6, d.sp.ws), dm = DIMS[k] || [0.42, 0.28], A = d.sp.toLocal(d.a), sh = d.s.sh;
        sh.w = Math.round(base * dm[0]); sh.h = k === 'line' ? Math.max(1, d.s.s || 8) : Math.round(base * dm[1]); sh.m = [1, 0, 0, 1, U.r3(A.x), U.r3(A.y)]; LS().regen(d.s); }
      else fitShape(d, d.a, P, e);
      SB.raster.refreshFills(d.fr, new Set([d.s]), false); SB.commit(); doneShape(o, d.s);
    },
    cancel() { const d = SB.tool.drag; SB.tool.drag = null; if (d && d.s) { const i = d.fr.strokes.indexOf(d.s); if (i >= 0) d.fr.strokes.splice(i, 1); if (d.made) { const L = tree.listOf(d.o), j = L.indexOf(d.o); if (j >= 0) L.splice(j, 1); tree.reindex(); tree.select([]); } SB.dirty(); } },
    overlay(O) {
      const dp0 = SB.tool.drag; if (dp0 && dp0.kind === 'pxshape' && arm) return SB.pixel.shapes.preview(O, arm.shape, dp0.a, dp0.b, dp0.e);
      const d = SB.tool.drag; if (!d || d.kind !== 'place' || d.o || !d.moved && Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) < 3 * px()) return;
      const c = O.c, dp = O.dpr, [x0, y0] = O.P(d.a.x, d.a.y), [x1, y1] = O.P(d.b.x, d.b.y);
      c.save(); c.strokeStyle = '#7B5CFF'; c.lineWidth = 1.5 * dp; c.setLineDash([6 * dp, 4 * dp]); c.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); c.restore();
    },
    leave() { if (SB.tool.drag && (SB.tool.drag.kind === 'place' || SB.tool.drag.kind === 'pxshape')) SB.tool.drag = null; arm = null; SB.invalidate('rail'); },
    bar() {
      const W = SB.w, txt = arm && arm.kind === 'text', into = tree.sel() && okDraw(tree.sel()) ? tree.sel().name : null;
      return [h('span.lbl', null, h('b', null, txt ? 'Text' : SB.SHAPES[arm && arm.shape] || 'Shape')),
        h('span.lbl', null, txt ? 'Click where the text goes, or drag a box for a text box (lines break to fit), then type.' : `Drag to draw it into ${into ? `the drawing “${into}”` : 'a new drawing'} (click: the usual size). Shift: even; Alt: from the middle.`),
        W.btn('Cancel', () => { arm = null; SB.tool.set('select'); }, { cls: 'sm ghost' })];
    },
  });
  SB.place = {
    shape(kind) { SB.tool.set('place'); arm = { kind: 'shape', shape: kind }; SB.invalidate('rail', 'ctxbar'); },
    text() { SB.tool.set('place'); arm = { kind: 'text' }; SB.invalidate('rail', 'ctxbar'); },
    kind: () => S.tool === 'place' && arm ? arm.kind : null,
    name,
  };
})(window.SB);

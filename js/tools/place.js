/* Placing shapes and text by dragging. Shape (pick one) and Text in the tool bar arm this tool: their button stays on until
   you drag on the stage (the box you drag becomes the shape; Shift keeps it even, Alt grows it from the middle; a line
   follows the drag) or click (the usual size, centered there). Text: click where it goes (it grows with what you type),
   or drag a box (a text box: lines break to fit it, like Figma), then type. Afterwards it's back to Select. Esc or Done cancels.
   On a pixel art screen a shape is drawn square by square: a Shape layer you can still change (pxArt), or, with Pixels
   picked in the bar, squares painted on a Pixel art layer (SB.pixel.shapes, js/tools/pixelart.js).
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

  function makeShape(a, b, e) {
    const k = arm.shape, p = S.project, base = Math.min(p.w, p.h), dm = DIMS[k] || [0.42, 0.28];
    const fill = k === 'bubble' ? '#FFFFFF' : FILLS[tree.all().filter(o => o.type === 'shape').length % FILLS.length];
    const o = tree.make('shape', { name: SB.SHAPES[k] || 'Shape', shape: k, w: Math.round(base * dm[0]), h: Math.round(base * dm[1]), fill, strokeW: k === 'bubble' ? 6 : k === 'line' ? 8 : 0 }); if (k === 'line') o.stroke = fill; // a line is all outline: in the shape's color
    const A = toParent(a); o.x = U.r1(A.x); o.y = U.r1(A.y);
    if (b) fit(o, a, b, e);
    return o;
  }
  /** Size and place o (a shape) to the box from a to b (stage points). */
  function fit(o, a, b, e) {
    const A = toParent(a), B = toParent(b), min = 2;
    if (o.shape === 'line') { const dx = B.x - A.x, dy = B.y - A.y; let ang = Math.atan2(dy, dx) * 180 / Math.PI; if (e && e.shiftKey) ang = Math.round(ang / 15) * 15;
      const len = Math.max(min, Math.hypot(dx, dy)), r = ang * Math.PI / 180; o.w = U.r1(len); o.rot = U.r1(ang); o.x = U.r1(A.x + Math.cos(r) * len / 2); o.y = U.r1(A.y + Math.sin(r) * len / 2); return; }
    let w = Math.abs(B.x - A.x), hh = Math.abs(B.y - A.y);
    if (e && e.shiftKey) w = hh = Math.max(w, hh);
    const sx = Math.sign(B.x - A.x) || 1, sy = Math.sign(B.y - A.y) || 1, mid = e && e.altKey;
    o.w = U.r1(Math.max(min, mid ? w * 2 : w)); o.h = U.r1(Math.max(min, mid ? hh * 2 : hh));
    o.x = U.r1(mid ? A.x : A.x + sx * w / 2); o.y = U.r1(mid ? A.y : A.y + sy * hh / 2);
  }
  function done(o) { arm = null; SB.tool.set('select'); if (o) tree.select([o.id]); SB.invalidate('rail', 'ctxbar'); }

  SB.tools.add({
    id: 'place', label: 'Place', icon: 'shape', hidden: true, cursor: 'crosshair', tip: 'Drag on the stage to place it',
    down(P) {
      if (!arm) return SB.tool.set('select');
      if (arm.kind === 'text') { SB.tool.drag = { kind: 'place', a: P, b: P }; return; }
      if (SB.pixel && SB.pixel.shapes && SB.pixel.shapes.on()) { SB.tool.drag = { kind: 'pxshape', a: P, b: P, e: { shiftKey: false } }; return; } // pixel art: square by square
      const o = makeShape(P, null); o.w = o.h = 1; if (o.shape === 'line') o.w = 1;
      tree.rootList().unshift(o); tree.reindex(); tree.select([o.id]);
      SB.tool.drag = { kind: 'place', a: P, b: P, o, moved: false }; SB.dirty();
    },
    move(P, e) {
      const d = SB.tool.drag; if (d && d.kind === 'pxshape') { d.b = P; d.e = { shiftKey: !!(e && e.shiftKey) }; SB.dirty(); return; }
      if (!d || d.kind !== 'place') return; d.b = P;
      if (Math.hypot(P.x - d.a.x, P.y - d.a.y) > 3 * px()) d.moved = true;
      if (d.o) { if (d.moved) fit(d.o, d.a, P, e); SB.bump ? SB.bump() : SB.dirty(); } else SB.dirty();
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
      const o = d.o; if (!o) return done(null);
      if (!d.moved) { const k = o.shape, base = Math.min(S.project.w, S.project.h), dm = DIMS[k] || [0.42, 0.28], A = toParent(d.a); o.w = Math.round(base * dm[0]); o.h = Math.round(base * dm[1]); o.rot = 0; o.x = U.r1(A.x); o.y = U.r1(A.y); }
      else fit(o, d.a, P, e);
      SB.commit(); done(o);
    },
    cancel() { const d = SB.tool.drag; SB.tool.drag = null; if (d && d.o) { const L = tree.listOf(d.o), i = L.indexOf(d.o); if (i >= 0) L.splice(i, 1); tree.reindex(); tree.select([]); SB.dirty(); } },
    overlay(O) {
      const dp0 = SB.tool.drag; if (dp0 && dp0.kind === 'pxshape' && arm) return SB.pixel.shapes.preview(O, arm.shape, dp0.a, dp0.b, dp0.e);
      const d = SB.tool.drag; if (!d || d.kind !== 'place' || d.o || !d.moved && Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) < 3 * px()) return;
      const c = O.c, dp = O.dpr, [x0, y0] = O.P(d.a.x, d.a.y), [x1, y1] = O.P(d.b.x, d.b.y);
      c.save(); c.strokeStyle = '#7B5CFF'; c.lineWidth = 1.5 * dp; c.setLineDash([6 * dp, 4 * dp]); c.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); c.restore();
    },
    leave() { if (SB.tool.drag && (SB.tool.drag.kind === 'place' || SB.tool.drag.kind === 'pxshape')) SB.tool.drag = null; arm = null; SB.invalidate('rail'); },
    bar() {
      const W = SB.w, txt = arm && arm.kind === 'text', PXS = !txt && SB.pixel && SB.pixel.on() ? SB.pixel.shapes : null;
      if (PXS) return [h('span.lbl', null, h('b', null, SB.SHAPES[arm && arm.shape] || 'Shape')),
        ...PXS.bar(), SB.straightSwitch ? SB.straightSwitch() : null, h('span.lbl', null, S.pxShapeTo === 'pixels' ? 'Drag to paint it square by square on the Pixel art layer. Shift: even.' : 'Drag to draw it, square by square. Select it later to change its colors, fill, outline or size. Shift: even.'),
        W.btn('Cancel', () => { arm = null; SB.tool.set('select'); }, { cls: 'sm ghost' })];
      return [h('span.lbl', null, h('b', null, txt ? 'Text' : SB.SHAPES[arm && arm.shape] || 'Shape')),
        h('span.lbl', null, txt ? 'Click where the text goes, or drag a box for a text box (lines break to fit), then type.' : 'Drag on the stage to draw it, or click for the usual size. Shift: even; Alt: from the middle.'),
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

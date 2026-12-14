/* Perspective grid: a layer that draws a perspective guide (like Procreate's or Clip Studio's), with 1, 2 or 3
   vanishing points. Its lines are real artwork too: give it a color and a width, key its vanishing points, horizon,
   size and density to animate the camera, turn it into a drawing (Make it a drawing) to morph or edit its lines.
     o.pmode     1 | 2 | 3 (vanishing points)
     o.pstyle    'rays' (lines from every vanishing point) | 'floor' (a tiled ground below the horizon)
     o.hy        the horizon (y, in the layer's space; the layer's middle is 0, 0); o.w × o.h: the area it fills
     o.vp1x, o.vp2x   the vanishing points on the horizon (1 point: vp1x only); o.vp3x, o.vp3y: the third (up or down)
     o.pn        lines per vanishing point; o.pc, o.pw: color and width; o.phor: show the horizon
   On the stage (Select tool, the grid selected): drag the round handles (vanishing points) and the horizon's square.
   Drawing assist (SB.persp.snap, used by the brush in js/tools/draw.js): with Snap to perspective on, a stroke that
   starts heading toward a vanishing point (or straight across or up, where the grid has those) runs straight along it. */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, tree = SB.tree, TR = SB.tracks, X = SB.xf, h = U.h;
  const val = (o, k, lt) => { const v = TR.value ? TR.value(o, k, lt ?? tree.localTime(o)) : undefined; return v ?? o[k]; };
  /** The grid's values now (keys applied): { w, h, hy, vps: [[x, y]…], n, mode, style }. */
  function geo(v) {
    const w = Math.max(10, v.w || 800), hh = Math.max(10, v.h || 500), hy = v.hy ?? -hh * 0.1, mode = U.clamp(Math.round(v.pmode || 2), 1, 3);
    const vps = mode === 1 ? [[v.vp1x ?? 0, hy]] : [[v.vp1x ?? -w * 0.42, hy], [v.vp2x ?? w * 0.42, hy]];
    if (mode === 3) vps.push([v.vp3x ?? 0, v.vp3y ?? hh * 1.4]);
    return { w, h: hh, hy, vps, n: U.clamp(Math.round(v.pn || 16), 2, 120), mode, style: v.pstyle || 'rays' };
  }
  /** The grid's lines, as [x0, y0, x1, y1] in the layer's space (clipped to its area when drawn). */
  function lines(v) {
    const g = geo(v), x0 = -g.w / 2, y0 = -g.h / 2, x1 = g.w / 2, y1 = g.h / 2, far = Math.hypot(g.w, g.h) * 4, out = [];
    const fan = ([vx, vy], n) => {
      const cs = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => Math.atan2(y - vy, x - vx)); let a0, a1;
      if (vx > x0 && vx < x1 && vy > y0 && vy < y1) { a0 = 0; a1 = Math.PI * 2 * (1 - 1 / n); }
      else { const base = cs[0], rel = cs.map(a => { let d = a - base; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }); a0 = base + Math.min(...rel); a1 = base + Math.max(...rel); }
      for (let i = 0; i < n; i++) { const a = n < 2 ? a0 : a0 + (a1 - a0) * i / (n - 1); out.push([vx, vy, vx + Math.cos(a) * far, vy + Math.sin(a) * far]); }
    };
    if (g.style === 'floor' && g.mode < 3 && g.hy < y1) {
      const bot = y1, depth = bot - g.hy;
      if (g.mode === 1) {
        const [vx] = g.vps[0], span = g.w * 3; for (let i = 0; i <= g.n; i++) { const bx = -span / 2 + span * i / g.n; out.push([vx, g.hy, vx + (bx - vx) * 4, g.hy + depth * 4]); } // receding lines, out past the bottom
        for (let i = 0; i <= g.n; i++) { const y = g.hy + depth / (1 + i * 0.5); out.push([x0, y, x1, y]); } // rows, closer together toward the horizon
      } else g.vps.forEach(([vx, vy]) => { const span = g.w * 4; for (let i = 0; i <= g.n; i++) { const bx = -span / 2 + span * i / g.n; out.push([vx, vy, vx + (bx - vx) * 6, vy + depth * 6]); } });
    } else g.vps.forEach(p => fan(p, g.n));
    if (g.mode === 1 && g.style !== 'floor') { const k = Math.max(2, Math.round(g.n / 3)); for (let i = 1; i < k; i++) { const x = x0 + g.w * i / k; out.push([x, y0, x, y1]); } } // 1 point: straight uprights too
    return out;
  }
  const P = SB.persp = {
    geo, lines,
    /** Perspective grids on screen now (for the drawing assist). */
    shown: () => tree.all().filter(o => o.type === 'persp' && !tree.hidden(o) && tree.inRange(o)),
    active: () => !!S.perspSnap && P.shown().length > 0,
    /** Drawing assist: once the stroke has gone a little way from where it started, the line it follows: the nearest
        vanishing point's direction (or straight across or up for 1 point, up for 2 points). Returns the snapped point, or null. */
    snap(d, Pt) {
      if (!P.active()) return null; const a = d.p0, dx = Pt.x - a.x, dy = Pt.y - a.y, len = Math.hypot(dx, dy);
      if (!d.pdir) {
        if (len < 10 / SB.view.k()) return null; const cand = [];
        for (const o of P.shown()) { const M = X.world(o), g = geo(Object.assign({}, o, { hy: val(o, 'hy'), vp1x: val(o, 'vp1x'), vp2x: val(o, 'vp2x'), vp3x: val(o, 'vp3x'), vp3y: val(o, 'vp3y'), w: val(o, 'w'), h: val(o, 'h') }));
          g.vps.forEach(([x, y]) => { const q = M.transformPoint(U.pt(x, y)); const ux = q.x - a.x, uy = q.y - a.y, ul = Math.hypot(ux, uy); if (ul > 1e-3) cand.push([ux / ul, uy / ul]); });
          const ax = M.transformPoint(U.pt(1, 0)), o0 = M.transformPoint(U.pt(0, 0)), ay = M.transformPoint(U.pt(0, 1)), nx = [ax.x - o0.x, ax.y - o0.y], ny = [ay.x - o0.x, ay.y - o0.y];
          if (g.mode === 1) cand.push(nx.map(v => v / Math.hypot(...nx))); if (g.mode < 3) cand.push(ny.map(v => v / Math.hypot(...ny))); }
        let best = null, bd = -1; for (const c of cand) { const dot = Math.abs((dx * c[0] + dy * c[1]) / len); if (dot > bd) { bd = dot; best = c; } }
        if (!best) return null; d.pdir = best;
      }
      const [ux, uy] = d.pdir, t = dx * ux + dy * uy; return { x: a.x + ux * t, y: a.y + uy * t };
    },
    /** The grid as a drawing layer (its lines clipped to its area, one stroke each), in its place. */
    toDrawing(o) {
      const lt = tree.localTime(o), v = SB.scene.viewOf(o, lt), g = geo(v), strokes = P.strokes(v);
      const d = tree.make('draw', { name: o.name + ' (drawing)', x: o.x, y: o.y, rot: o.rot, scale: o.scale, scx: o.scx, scy: o.scy, start: o.start, dur: o.dur, frames: [{ strokes: strokes.filter(st => st.s > 0.05) }] }); void g; // no hair-thin placeholders in a drawing
      const l = tree.listOf(o); l.splice(l.indexOf(o), 0, d); o.hidden = true; tree.reindex(); tree.select([d.id]); SB.commit(); SB.toast('A drawing of the grid (the grid is hidden, still there): edit its lines, or select it with another drawing › Morph between these.'); return d;
    },
    /** The grid's lines as brush strokes (clipped to its area), for drawings and morphs. */
    strokes(v) {
      const g = geo(v), x0 = -g.w / 2, y0 = -g.h / 2, x1 = g.w / 2, y1 = g.h / 2, out = [];
      // every line is kept (one outside the area becomes a hair-thin point on its edge), so two grids with the same
      // number of lines morph line by line
      const dot = (x, y) => { const px = U.r1(U.clamp(x, x0, x1)), py = U.r1(U.clamp(y, y0, y1)); return { c: v.pc || '#5B8CFF', s: 0.01, pts: [px, py, px, py] }; };
      for (const [ax, ay, bx, by] of lines(v)) { const c = clip(ax, ay, bx, by, x0, y0, x1, y1); out.push(c ? { c: v.pc || '#5B8CFF', s: v.pw || 1.5, pts: c.map(U.r1) } : dot(ax, ay)); }
      if (v.phor !== false) out.push(g.hy > y0 && g.hy < y1 ? { c: v.pc || '#5B8CFF', s: (v.pw || 1.5) * 1.6, pts: [x0, g.hy, x1, g.hy].map(U.r1) } : dot(0, g.hy));
      return out;
    },
  };
  /** A line clipped to a box (Liang–Barsky), or null. */
  function clip(ax, ay, bx, by, x0, y0, x1, y1) {
    let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) { if (Math.abs(p) < 1e-12) { if (q < 0) return null; continue; } const r = q / p; if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } }
    return [ax + dx * t0, ay + dy * t0, ax + dx * t1, ay + dy * t1];
  }

  SB.types.add({
    id: 'persp', label: 'Perspective grid', icon: 'persp', color: '--c-shape', visual: true, frames: false, fx: true,
    defaults: () => ({ name: 'Perspective grid', pmode: 2, pstyle: 'rays', w: Math.round(S.project.w * 0.9), h: Math.round(S.project.h * 0.9), hy: -Math.round(S.project.h * 0.08), pn: 18, pc: '#5B8CFF', pw: 1.5, phor: true }),
    bounds(o) { const g = geo(o); return { x0: -g.w / 2, y0: -g.h / 2, x1: g.w / 2, y1: g.h / 2 }; },
    draw(c, v) {
      const g = geo(v); c.save(); c.beginPath(); c.rect(-g.w / 2, -g.h / 2, g.w, g.h); c.clip();
      c.strokeStyle = v.pc || '#5B8CFF'; c.lineWidth = v.pw || 1.5; c.lineCap = 'round'; c.beginPath();
      for (const [ax, ay, bx, by] of lines(v)) { c.moveTo(ax, ay); c.lineTo(bx, by); } c.stroke();
      if (v.phor !== false) { c.lineWidth = (v.pw || 1.5) * 1.6; c.beginPath(); c.moveTo(-g.w / 2, g.hy); c.lineTo(g.w / 2, g.hy); c.stroke(); }
      c.restore();
    },
    // picked by its horizon or its vanishing points, not by the whole area (so what is under it stays easy to click)
    hit(o, l) { const g = geo(o), tol = 8 / Math.max(0.05, SB.view.k()); if (Math.abs(l.y - g.hy) < tol && Math.abs(l.x) < g.w / 2) return true; return g.vps.some(([x, y]) => Math.hypot(l.x - x, l.y - y) < tol * 1.5); },
    props: () => [['hy', 'Horizon'], ['vp1x', 'Vanishing point 1'], ['vp2x', 'Vanishing point 2'], ['vp3x', 'Vanishing point 3 (x)'], ['vp3y', 'Vanishing point 3 (y)'], ['w', 'Width'], ['h', 'Height'], ['pn', 'Lines'], ['pc', 'Color'], ['pw', 'Line width']],
    sections: o => [{ title: 'Perspective grid', fields: [
      { k: 'pmode', label: 'Vanishing points', type: 'seg', options: [[1, '1'], [2, '2'], [3, '3']], rerender: true },
      { k: 'pstyle', label: 'Look', type: 'select', options: { rays: 'Lines from the points', floor: 'A tiled floor' }, rerender: true },
      { k: 'hy', label: 'Horizon', type: 'num', anim: true },
      { k: 'vp1x', label: o.pmode === 1 ? 'Point (across)' : 'Point 1 (across)', type: 'num', anim: true, def: geo(o).vps[0][0] },
      ...(o.pmode !== 1 ? [{ k: 'vp2x', label: 'Point 2 (across)', type: 'num', anim: true, def: geo(o).vps[1][0] }] : []),
      ...(o.pmode === 3 ? [{ k: 'vp3x', label: 'Point 3 (across)', type: 'num', anim: true, def: geo(o).vps[2][0] }, { k: 'vp3y', label: 'Point 3 (up–down)', type: 'num', anim: true, def: geo(o).vps[2][1] }] : []),
      { k: 'pn', label: 'Lines', type: 'range', min: 2, max: 80, anim: true }, { k: 'w', label: 'Width', type: 'num', anim: true }, { k: 'h', label: 'Height', type: 'num', anim: true },
      { k: 'pc', label: 'Color', type: 'color', anim: true, with: { k: 'pw', type: 'num', min: 0.2, max: 40, anim: true } },
      { k: 'phor', label: 'Horizon line', type: 'check' },
      { type: 'note', text: 'Drag the round handles (vanishing points) and the square (horizon) on the stage. Key them to move the camera. Hide the layer, or make it a reference only (refOnly), to keep it out of exports.' },
      { type: 'buttons', items: [{ label: S.perspSnap ? '✓ Brush snaps to it' : 'Brush snaps to it', run: () => { S.perspSnap = !S.perspSnap; SB.invalidate('inspector', 'ctxbar'); SB.toast(S.perspSnap ? 'Snap to perspective: a stroke runs straight toward the vanishing point it starts heading to.' : 'Snap to perspective off.'); } }, { label: 'Make it a drawing', run: x => P.toDrawing(x) }] },
    ] }],
  });

  // ---------- handles on the stage: the vanishing points (round) and the horizon (square, a quarter in from the left)
  const sel = () => { const o = tree.sel(); return o && o.type === 'persp' && tree.inRange(o) && !tree.hidden(o) && !S.playing && S.tool === 'select' ? o : null; };
  function handles(o) {
    const lt = tree.localTime(o), v = SB.scene.viewOf(o, lt), g = geo(v), M = X.world(o), out = g.vps.map(([x, y], i) => ({ i, kind: 'vp', l: [x, y], p: M.transformPoint(U.pt(x, y)) }));
    out.push({ kind: 'hor', l: [-g.w / 4, g.hy], p: M.transformPoint(U.pt(-g.w / 4, g.hy)) }); return { M, out, g }; // a quarter in, clear of the box's own handles
  }
  SB.overlays.extra.push(O => {
    const o = sel(); if (!o) return; const c = O.c, dp = O.dpr, H = handles(o); c.save();
    for (const q of H.out) { const [x, y] = O.P(q.p.x, q.p.y); c.fillStyle = '#fff'; c.strokeStyle = '#2F7FF0'; c.lineWidth = 2 * dp; c.beginPath(); if (q.kind === 'vp') c.arc(x, y, 7 * dp, 0, Math.PI * 2); else c.rect(x - 6 * dp, y - 6 * dp, 12 * dp, 12 * dp); c.fill(); c.stroke(); }
    c.restore();
  });
  if (SB.select) SB.select.pre.push((P0, e) => {
    const o = sel(); if (!o || tree.locked(o)) return false; const H = handles(o), tol = (e.pointerType === 'touch' ? 22 : 12) / SB.view.k();
    const q = H.out.find(x => Math.hypot(P0.x - x.p.x, P0.y - x.p.y) < tol); if (!q) return false;
    const Minv = H.M.inverse(), d = SB.tool.drag = { kind: 'perspHandle', moved: false,
      move(P2, e2) { let l = Minv.transformPoint(U.pt(P2.x, P2.y)); const set = {};
        if (e2 && e2.shiftKey) l = Math.abs(l.x - q.l[0]) >= Math.abs(l.y - q.l[1]) ? { x: l.x, y: q.l[1] } : { x: q.l[0], y: l.y }; // Shift: move it only across or only up–down
        if (q.kind === 'hor') set.hy = U.r1(l.y);
        else if (q.i === 2) { set.vp3x = U.r1(l.x); set.vp3y = U.r1(l.y); }
        else { set[q.i ? 'vp2x' : 'vp1x'] = U.r1(l.x); set.hy = U.r1(l.y); } // points 1 and 2 sit on the horizon: dragging one up or down moves the horizon
        TR.setMany(o, set); d.moved = true; SB.bump(); SB.invalidate('inspector'); },
      up() { if (d.moved) SB.commit(); }, cancel() { if (d.moved) SB.revert(); } };
    return true;
  });

  // ---------- adding one
  SB.add = SB.add || {};
  SB.add.persp = (mode = 2) => { const p = S.project, o = tree.make('persp', { pmode: mode, x: Math.round(p.w / 2), y: Math.round(p.h / 2) }); tree.add(o); SB.tool.set('select'); tree.select([o.id]); SB.commit(); SB.toast(`A ${mode}-point perspective grid. Drag its round handles and the square on the horizon; Brush snaps to it in its panel.`); return o; };
  SB.add.perspMenu = btn => SB.popover(btn, h('div.pop-list', null, h('div.pop-head', null, 'Perspective grid'), [1, 2, 3].map(n => h('button', { type: 'button', html: SB.icon('persp') + `${n}-point`, onclick: () => { SB.popover.close(); SB.add.persp(n); } }))), { side: 'right' });
})(window.SB);

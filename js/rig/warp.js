/* Warp grid (like Moho's Smart Warp): a grid layer you bend point by point; the layers attached to it bend along with it.
   Key the grid at different times (Auto key, or K) or give a controller points with different grid shapes, and every
   attached layer (drawings, shapes, text, pictures, pixel art) morphs with it, without redrawing anything.
     o.cols, o.rows    cells across and down (cols+1 × rows+1 points);  o.w, o.h  its size (in its own space, centered)
     'warp'            the points' offsets [dx0, dy0, dx1, dy1, …] (row by row, in its own space): keyable, and a
                       controller's points can each hold a different grid (it blends between them)
     layer.warp        the id of the grid a layer bends with
     layer.warpAmt     how much it follows the bend, 0 to 1 (1 when missing): less for layers further back, an easy depth
   On the stage: select the grid and drag its points (Soft moves the points around too). The grid itself never shows in
   videos or exports. Game engines: an attached layer whose grid moves goes frame by frame (marked yellow).
   How it bends (o.bend): 'smooth' (the default: curves through the points), 'straight' (each cell bends on its own,
     its edges stay straight lines) or 'perspective' (the four corners tilt it like a card seen at an angle: straight lines
     stay straight and the far side gets smaller; the inner points add their own straight bends on top).
   Sphere (o.mode = 'sphere'): the attached layers sit on a ball (an oval when w ≠ h) and turn with it, as if drawn on it.
     'turnX', 'turnY'  how far it is turned left–right and up–down (degrees, -89…89): keyable, and a controller can drive them.
     Unturned it changes nothing; turned, what is drawn near the edge wraps round it (parts that go behind stay at the edge).
     Drag inside it on the stage to turn it; its box's handles resize it.
   SB.warp = { attach(o, g), detach(o), grids(), moves(o), mapFor(o, T, Mo, root) } */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, tree = SB.tree, TR = SB.tracks, X = SB.xf, h = U.h, W = SB.w;
  const COL = '#7B5CFF';
  const N = g => ((g.cols || 3) + 1) * ((g.rows || 3) + 1);
  const restPt = (g, i) => { const c = g.cols || 3, r = g.rows || 3, ix = i % (c + 1), iy = Math.floor(i / (c + 1)); return [-g.w / 2 + g.w * ix / c, -g.h / 2 + g.h * iy / r]; };
  /** The grid's offsets at its time lt (always N × 2 numbers). */
  function offsets(g, lt) { const v = TR.value(g, 'warp', lt), n = N(g) * 2, a = Array.isArray(v) ? v : []; if (a.length === n) return a; const out = new Array(n).fill(0); for (let i = 0; i < Math.min(n, a.length); i++) out[i] = +a[i] || 0; return out; }

  SB.types.add({
    id: 'warp', label: 'Warp grid', icon: 'warp', color: '--c-ctrl', visual: true, render: false, frames: false, fx: false,
    defaults: p => ({ cols: 3, rows: 3, w: Math.round(p.w * 0.42), h: Math.round(p.h * 0.5), warp: [], frames: [], start: 0, dur: Math.max(1, p.duration) }),
    bounds: o => ({ x0: -o.w / 2 - 8, y0: -o.h / 2 - 8, x1: o.w / 2 + 8, y1: o.h / 2 + 8 }),
    props: o => o && o.mode === 'sphere' ? [['turnX', 'Turn left–right'], ['turnY', 'Turn up–down']] : [['warp', 'Grid shape']],
    sections: o => [{ title: o.mode === 'sphere' ? 'Sphere warp' : 'Warp grid', fields: [
      { type: 'note', text: `${attached(o).length ? attached(o).map(x => x.name).join(', ') : 'Nothing'} bends with it.` },
      { k: 'mode', label: 'Kind', type: 'select', get: g => g.mode || 'grid', options: [['grid', 'Grid (move its points)'], ['sphere', 'Sphere (turn it in 3D)']], help: 'Grid: drag points to bend. Sphere: the layers sit on a ball and turn with it, as if drawn on it.', set: (g, v) => { if (v === 'sphere') { g.mode = 'sphere'; g.turnX = g.turnX || 0; g.turnY = g.turnY || 0; } else delete g.mode; SB.invalidate('inspector', 'ctxbar', 'timeline'); } },
      ...(o.mode === 'sphere' ? [
      { k: 'turnX', label: 'Turn left–right', type: 'range', min: -89, max: 89, step: 1, anim: true, help: 'Turns the ball to the left (minus) or right. Key it, or let a controller drive it.' },
      { k: 'turnY', label: 'Turn up–down', type: 'range', min: -89, max: 89, step: 1, anim: true },
      { k: 'w', label: 'Width', type: 'num', min: 10, max: 8000, step: 1 }, { k: 'h', label: 'Height', type: 'num', min: 10, max: 8000, step: 1, help: 'Make it the size of the round thing the layers are drawn on (a head, a ball, a planet).' },
      { type: 'buttons', items: [{ label: 'Attach layers…', icon: 'link', primary: !attached(o).length, run: g => pickLayers(g) }, { label: 'Face the front', run: g => { TR.setMany(g, { turnX: 0, turnY: 0 }); SB.commit(); } }] }] : [
      { k: 'bend', label: 'Bend', type: 'select', get: g => g.bend || 'smooth', options: BENDS, help: 'Smooth: soft curves through the points. Straight: each cell bends on its own and its edges stay straight. Perspective: move the corners to tilt it like a card seen at an angle (straight lines stay straight, the far side gets smaller); the inner points add straight bends on top.' },
      { type: 'buttons', items: [{ label: 'Attach layers…', icon: 'link', primary: !attached(o).length, run: g => pickLayers(g) }, { label: 'Reset the shape here', run: g => { TR.set(g, 'warp', new Array(N(g) * 2).fill(0)); SB.commit(); } }] },
      { k: 'cols', label: 'Columns', type: 'num', min: 1, max: 12, step: 1, help: 'Cells across. Changing it straightens the grid.', set: (g, v) => resize(g, Math.round(v), g.rows || 3) },
      { k: 'rows', label: 'Rows', type: 'num', min: 1, max: 12, step: 1, set: (g, v) => resize(g, g.cols || 3, Math.round(v)) },
      { k: 'w', label: 'Width', type: 'num', min: 10, max: 8000, step: 1 }, { k: 'h', label: 'Height', type: 'num', min: 10, max: 8000, step: 1, help: 'Size it to cover what bends: parts outside it bend less the further out they are.' }]),
    ] }],
  });
  /** New columns or rows: the grid starts straight again (its old shapes don't fit). */
  function resize(g, c, r) { c = U.clamp(c, 1, 12); r = U.clamp(r, 1, 12); if (c === (g.cols || 3) && r === (g.rows || 3)) return; g.cols = c; g.rows = r; g.warp = new Array(N(g) * 2).fill(0); delete (g.tracks || {}).warp; (g.drv || []).forEach(L => L.states.forEach(s => delete s.p.warp)); SB.toast('The grid is straight again: its points changed.'); }
  const grids = () => tree.all().filter(o => o.type === 'warp');
  const attached = g => tree.all().filter(o => o.warp === g.id);
  const canBend = o => o && o.type !== 'warp' && o.type !== 'null' && o.type !== 'rig' && o.type !== 'group' && o.type !== 'particles' && o.type !== 'audio' && SB.types.get(o.type).visual;
  function attach(o, g) { if (!canBend(o)) return SB.toast('Only drawings, shapes, text, pictures and pixel art can bend with a grid.'), false; o.warp = g.id; return true; }
  function detach(o) { delete o.warp; }
  /** Click layers to attach them to g (a linked one shows a link and is let go when clicked); Done, Esc or a right-click stops. */
  function pickLayers(g) {
    let stop = false;
    const one = () => { if (stop || !tree.find(g.id)) return; SB.picker.start({ title: `Click layers to bend them with ${g.name}. A linked one (🔗) is let go.`, doneLabel: 'Done', test: o => canBend(o),
      note: o => o.warp === g.id ? { icon: 'link', text: `${o.name}: bends with ${g.name} (click to let go)` } : { text: `${o.name}: click to bend it with ${g.name}` },
      cancelled: () => { stop = true; tree.select([g.id]); SB.invalidate('inspector'); },
      done: ({ o }) => { if (o.warp === g.id) { detach(o); SB.toast(`${o.name} no longer bends with ${g.name}.`); } else if (attach(o, g)) SB.toast(`${o.name} bends with ${g.name}. Click another, or Done.`); SB.commit(); tree.select([g.id]); setTimeout(one, 30); } }); };
    one();
  }
  /** Does o bend with a grid whose shape changes (keys or a controller)? */
  const moves = o => { const g = o && o.warp && tree.find(o.warp); if (!g) return false; if (g.mode === 'sphere') return TR.animated(g, 'turnX') || TR.animated(g, 'turnY') || (g.drv || []).length > 0 || !!(g.turnX || g.turnY);
    return TR.animated(g, 'warp') || (g.drv || []).length > 0 || offsets(g, 0).some(v => Math.abs(v) > 0.01); };

  // ---------- the bend: Catmull-Rom across the grid's offsets (smooth, and exactly through each point), or straight
  // (bilinear in each cell), or perspective (one projective map from the four corners, plus the inner points' straight bends)
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  /** The projective map that takes the unit square's corners (0,0) (1,0) (1,1) (0,1) to q = [[x, y] ×4] (Heckbert). */
  function squareToQuad(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    let a, b, c, d, e, f, g = 0, h = 0;
    if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) { a = x1 - x0; b = x2 - x1; c = x0; d = y1 - y0; e = y2 - y1; f = y0; }
    else {
      const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1 || 1e-9;
      g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den;
      a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0;
    }
    return (u, v) => { const w = g * u + h * v + 1 || 1e-9; return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]; };
  }
  const BENDS = [['smooth', 'Smooth (curves)'], ['straight', 'Straight (cell by cell)'], ['perspective', 'Perspective (tilt)']];
  function field(g, d) {
    const c = g.cols || 3, r = g.rows || 3, at = (ix, iy, k) => d[(U.clamp(iy, 0, r) * (c + 1) + U.clamp(ix, 0, c)) * 2 + k], bend = g.bend || 'smooth';
    let persp = null, resid = null;
    if (bend === 'perspective') { // the corners make the tilt; what the inner points add is bent straight on top
      const corner = (ix, iy) => { const [x, y] = restPt(g, iy * (c + 1) + ix); return [x + at(ix, iy, 0), y + at(ix, iy, 1)]; };
      persp = squareToQuad([corner(0, 0), corner(c, 0), corner(c, r), corner(0, r)]);
      resid = (ix, iy, k) => { const [x, y] = restPt(g, iy * (c + 1) + ix), m = persp(ix / c, iy / r); return (k ? y + at(ix, iy, 1) - m[1] : x + at(ix, iy, 0) - m[0]); };
    }
    return (gx, gy) => {
      let fu = (gx + g.w / 2) / g.w * c, fv = (gy + g.h / 2) / g.h * r, fade = 1;
      const ou = fu < 0 ? -fu : fu > c ? fu - c : 0, ov = fv < 0 ? -fv : fv > r ? fv - r : 0; // outside: the edge's offset, fading out over one cell
      if (ou || ov) { fade = Math.max(0, 1 - Math.hypot(ou, ov)); if (!fade) return [0, 0]; fu = U.clamp(fu, 0, c); fv = U.clamp(fv, 0, r); }
      const i = Math.min(c - 1, Math.floor(fu)), j = Math.min(r - 1, Math.floor(fv)), tu = fu - i, tv = fv - j, out = [0, 0];
      const lin = (fn, k) => (fn(i, j, k) * (1 - tu) + fn(i + 1, j, k) * tu) * (1 - tv) + (fn(i, j + 1, k) * (1 - tu) + fn(i + 1, j + 1, k) * tu) * tv;
      if (persp) { const m = persp(fu / c, fv / r); out[0] = (m[0] + lin(resid, 0) - (-g.w / 2 + g.w * fu / c)) * fade; out[1] = (m[1] + lin(resid, 1) - (-g.h / 2 + g.h * fv / r)) * fade; return out; }
      if (bend === 'straight') { out[0] = lin(at, 0) * fade; out[1] = lin(at, 1) * fade; return out; }
      for (let k = 0; k < 2; k++) { const row = q => cr(at(i - 1, q, k), at(i, q, k), at(i + 1, q, k), at(i + 2, q, k), tu); out[k] = cr(row(j - 1), row(j), row(j + 1), row(j + 2), tv) * fade; }
      return out;
    };
  }
  // ---------- the sphere: a point of the flat picture lies on the ball's front (seen straight on it is where it was),
  // the ball turns, and the point is seen again from the front. Behind the ball it stays at the edge. Outside the ball
  // the edge's move fades out over one radius, so nothing changes far away.
  const DEG = Math.PI / 180;
  const turnsOf = (g, lt) => [U.clamp(+TR.value(g, 'turnX', lt) || 0, -89, 89), U.clamp(+TR.value(g, 'turnY', lt) || 0, -89, 89)];
  function ballTurn(ax, ay) {
    const ca = Math.cos(ax * DEG), sa = Math.sin(ax * DEG), cb = Math.cos(ay * DEG), sb = Math.sin(ay * DEG);
    /** A point of the unit ball (x, y, z: z toward you) after the turn: left–right, then up–down. */
    return (x, y, z) => { const x1 = x * ca + z * sa, z1 = -x * sa + z * ca; return [x1, y * cb + z1 * sb, -y * sb + z1 * cb]; };
  }
  function sphereField(g, lt) {
    const [ax, ay] = turnsOf(g, lt); if (Math.abs(ax) < 0.01 && Math.abs(ay) < 0.01) return null;
    const rx = Math.max(1, g.w / 2), ry = Math.max(1, g.h / 2), turn = ballTurn(ax, ay);
    const on = (X, Y) => { let [x, y, z] = turn(X, Y, Math.sqrt(Math.max(0, 1 - X * X - Y * Y))); if (z < 0) { const l = Math.hypot(x, y) || 1; x /= l; y /= l; } return [x, y]; };
    return (gx, gy) => { const X = gx / rx, Y = gy / ry, r = Math.hypot(X, Y);
      if (r <= 1) { const [x, y] = on(X, Y); return [x * rx - gx, y * ry - gy]; }
      const fade = Math.max(0, 2 - r); if (!fade) return [0, 0]; const [x, y] = on(X / r, Y / r); return [(x - X / r) * rx * fade, (y - Y / r) * ry * fade]; };
  }
  /** For the scene: a map (x, y) → [x, y] in o's own space that bends it with its grid at main time T (null: no bend). */
  function mapFor(o, T, Mo, root) {
    const g = o.warp && tree.find(o.warp); if (!g || !tree.inRange(g, T)) return null;
    const k = o.warpAmt == null ? 1 : U.clamp(+o.warpAmt || 0, 0, 1); if (k < 1e-3) return null; let f;
    if (g.mode === 'sphere') { f = sphereField(g, tree.localTime(g, T)); if (!f) return null; }
    else { const d = offsets(g, tree.localTime(g, T)); if (!d.some(v => Math.abs(v) > 1e-3)) return null; f = field(g, d); }
    const Gw = X.worldAt(g, T), Gi = Gw.inverse(), Lw = root.inverse().multiply(Mo), Li = Lw.inverse();
    return (x, y) => { const s = Lw.transformPoint(U.pt(x, y)), q = Gi.transformPoint(s), dv = f(q.x, q.y), m = Gw.transformPoint(U.pt(q.x + dv[0] * k, q.y + dv[1] * k)), b = Li.transformPoint(m); return [b.x, b.y]; };
  }
  SB.scene.warper = mapFor;
  /** For the drawing tools: o's bend at the playhead in o's own space, both ways (null: no bend now).
      fwd(x, y): where a point of the unbent layer shows; inv(x, y): the unbent point that shows at (x, y), so what you
      draw on a bent layer lands where you draw it (found by Newton's method; where the bend folds, the nearest fit). */
  function toolMap(o, M) {
    const f = mapFor(o, S.time, M || X.world(o), new DOMMatrix()); if (!f) return null;
    const inv = (x, y) => {
      let qx = x, qy = y; const h = 0.5;
      for (let i = 0; i < 24; i++) {
        const [mx, my] = f(qx, qy), rx = mx - x, ry = my - y; if (rx * rx + ry * ry < 1e-4) break;
        const [ax, ay] = f(qx + h, qy), [bx, by] = f(qx, qy + h), a = (ax - mx) / h, b = (bx - mx) / h, c = (ay - my) / h, d = (by - my) / h, det = a * d - b * c;
        let dx, dy; if (Math.abs(det) > 1e-6) { dx = (d * rx - b * ry) / det; dy = (a * ry - c * rx) / det; } else { dx = rx; dy = ry; } // where it folds: a plain step
        const L = Math.hypot(dx, dy), cap = 200; if (L > cap) { dx *= cap / L; dy *= cap / L; } qx -= dx; qy -= dy;
      }
      return [qx, qy];
    };
    return { fwd: f, inv };
  }

  // ---------- on the stage: the grid, its points (drag them), and Soft
  const sel = () => { const o = tree.sel(); return o && o.type === 'warp' && tree.inRange(o) && !tree.hidden(o) && !S.playing ? o : null; };
  const ptsNow = g => { const d = offsets(g, tree.localTime(g)), M = X.world(g), out = []; for (let i = 0; i < N(g); i++) { const [x, y] = restPt(g, i), p = M.transformPoint(U.pt(x + d[i * 2], y + d[i * 2 + 1])); out.push(p); } return out; };
  SB.overlays.extra.push(O => {
    const vis = tree.all().filter(g => g.type === 'warp' && !tree.hidden(g) && tree.inRange(g) && (S.showWarp !== false || g === sel())); if (!vis.length || S.exporting) return;
    const c = O.c, dp = O.dpr; c.save();
    for (const g of vis) {
      if (g.mode === 'sphere') { drawBall(O, g, g === sel()); continue; }
      const on = g === sel(), P = ptsNow(g), cols = g.cols || 3, rows = g.rows || 3, at = (ix, iy) => O.P(P[iy * (cols + 1) + ix].x, P[iy * (cols + 1) + ix].y);
      c.strokeStyle = on ? COL : 'rgba(123,92,255,.35)'; c.lineWidth = (on ? 1.5 : 1) * dp; c.setLineDash(on ? [] : [4 * dp, 4 * dp]);
      // the lines follow the bend (curved when it is Smooth), so the grid looks the way the layers bend
      const d = offsets(g, tree.localTime(g)), f = field(g, d), M = X.world(g), SUB = (g.bend || 'smooth') === 'smooth' ? 8 : 1;
      const on2 = (gx, gy) => { const v = f(gx, gy), q = M.transformPoint(U.pt(gx + v[0], gy + v[1])); return O.P(q.x, q.y); };
      for (let iy = 0; iy <= rows; iy++) { c.beginPath(); const gy = -g.h / 2 + g.h * iy / rows; for (let k = 0; k <= cols * SUB; k++) { const [x, y] = on2(-g.w / 2 + g.w * k / (cols * SUB), gy); k ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      for (let ix = 0; ix <= cols; ix++) { c.beginPath(); const gx = -g.w / 2 + g.w * ix / cols; for (let k = 0; k <= rows * SUB; k++) { const [x, y] = on2(gx, -g.h / 2 + g.h * k / (rows * SUB)); k ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      c.setLineDash([]);
      if (on) { const ps = picked(g); for (let i = 0; i < P.length; i++) { const [x, y] = O.P(P[i].x, P[i].y), hot = S.warpHot === i, pk = ps.has(i); c.fillStyle = pk || hot ? COL : '#fff'; c.strokeStyle = pk ? '#fff' : COL; c.lineWidth = 2 * dp; c.beginPath(); c.arc(x, y, (pk || hot ? 6 : 5) * dp, 0, Math.PI * 2); c.fill(); c.stroke(); if (pk) { c.strokeStyle = COL; c.lineWidth = 1.5 * dp; c.beginPath(); c.arc(x, y, 8.5 * dp, 0, Math.PI * 2); c.stroke(); } } }
    }
    c.restore();
  });
  /** The ball on the stage: its edge, and lines of longitude and latitude on its front (they turn with it). */
  function drawBall(O, g, on) {
    const c = O.c, dp = O.dpr, M = X.world(g), rx = g.w / 2, ry = g.h / 2, [ax, ay] = turnsOf(g, tree.localTime(g)), turn = ballTurn(ax, ay);
    const P = (x, y) => { const q = M.transformPoint(U.pt(x * rx, y * ry)); return O.P(q.x, q.y); };
    c.strokeStyle = on ? COL : 'rgba(123,92,255,.35)'; c.lineWidth = (on ? 1.5 : 1) * dp; c.setLineDash(on ? [] : [4 * dp, 4 * dp]);
    c.beginPath(); for (let k = 0; k <= 64; k++) { const a = k / 64 * Math.PI * 2, [x, y] = P(Math.cos(a), Math.sin(a)); k ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); c.setLineDash([]);
    if (!on) return;
    const line = pts => { c.beginPath(); let pen = false; for (const [x0, y0, z0] of pts) { const [x, y, z] = turn(x0, y0, z0); if (z < 0) { pen = false; continue; } const [sx, sy] = P(x, y); pen ? c.lineTo(sx, sy) : c.moveTo(sx, sy); pen = true; } c.stroke(); };
    c.strokeStyle = 'rgba(123,92,255,.45)'; c.lineWidth = dp;
    for (let lon = -60; lon <= 60; lon += 30) { const pts = []; for (let k = -45; k <= 45; k++) { const la = k * 2 * DEG, lo = lon * DEG; pts.push([Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)]); } line(pts); }
    for (let lat = -60; lat <= 60; lat += 30) { const pts = []; for (let k = -90; k <= 90; k++) { const la = lat * DEG, lo = k * 2 * DEG; pts.push([Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)]); } line(pts); }
    const [fx, fy, fz] = turn(0, 0, 1); if (fz >= 0) { const [x, y] = P(fx, fy); c.fillStyle = COL; c.beginPath(); c.arc(x, y, 4 * dp, 0, Math.PI * 2); c.fill(); } // its front
    // its box: drag a handle to resize it
    c.strokeStyle = 'rgba(123,92,255,.6)'; c.setLineDash([3 * dp, 3 * dp]); c.beginPath(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => { const [x, y] = P(a, b); k ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.stroke(); c.setLineDash([]);
    for (const [a, b] of BOX) { const [x, y] = P(a, b), r = 4.5 * dp; c.fillStyle = '#fff'; c.strokeStyle = COL; c.lineWidth = 1.5 * dp; c.beginPath(); c.rect(x - r, y - r, r * 2, r * 2); c.fill(); c.stroke(); }
  }
  const BOX = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  /** The ball's box handle under P (in units of its half size: [-1|0|1, -1|0|1]), or null. */
  function ballHandle(g, P, e) {
    const M = X.world(g), k = SB.view.k(), tol = ((e && e.pointerType === 'touch') ? 16 : 9) / k; let best = null, bd = tol;
    for (const [a, b] of BOX) { const q = M.transformPoint(U.pt(a * g.w / 2, b * g.h / 2)), d = Math.hypot(q.x - P.x, q.y - P.y); if (d < bd) { bd = d; best = [a, b]; } }
    return best;
  }
  /** Drag a box handle: the opposite side stays put (Alt: the middle stays put; Shift: keeps its proportions). */
  function ballResize(g, hd, P) {
    const M = X.world(g), Minv = M.inverse(), w0 = g.w, h0 = g.h, [sx, sy] = hd, par = X.parentWorld ? X.parentWorld(g) : new DOMMatrix(), Pinv = par.inverse();
    return { kind: 'ballSize', moved: false,
      move(P2, e2) { const l = Minv.transformPoint(U.pt(P2.x, P2.y)), alt = e2 && e2.altKey;
        let w = w0, hh = h0, cx = 0, cy = 0;
        if (sx) { const fix = alt ? 0 : -sx * w0 / 2; w = Math.max(10, alt ? 2 * Math.abs(l.x) : Math.abs(l.x - fix)); cx = alt ? 0 : fix + sx * w / 2; }
        if (sy) { const fix = alt ? 0 : -sy * h0 / 2; hh = Math.max(10, alt ? 2 * Math.abs(l.y) : Math.abs(l.y - fix)); cy = alt ? 0 : fix + sy * hh / 2; }
        if (e2 && e2.shiftKey) { // keep its proportions
          const f = sx && sy ? Math.max(w / w0, hh / h0) : sx ? w / w0 : hh / h0; w = Math.max(10, w0 * f); hh = Math.max(10, h0 * f);
          if (sx) cx = alt ? 0 : -sx * w0 / 2 + sx * w / 2; if (sy) cy = alt ? 0 : -sy * h0 / 2 + sy * hh / 2; }
        const c = Pinv.transformPoint(M.transformPoint(U.pt(cx, cy)));
        TR.setMany(g, { w: Math.round(w), h: Math.round(hh), x: U.r1(c.x), y: U.r1(c.y) }); this.moved = true; SB.bump(); SB.fields.refresh(); },
      up() { if (this.moved) SB.commit(); }, cancel() { if (this.moved) SB.revert(); } };
  }
  const hit = (g, P, e) => { const k = SB.view.k(), tol = ((e && e.pointerType === 'touch') ? 18 : 10) / k; let best = -1, bd = tol; ptsNow(g).forEach((q, i) => { const d = Math.hypot(q.x - P.x, q.y - P.y); if (d < bd) { bd = d; best = i; } }); return best; };
  /** The points picked on grid g (a Set of point numbers; empty when another grid's points were picked). */
  const picked = g => S.warpSel && S.warpSel.g === g.id ? S.warpSel.set : new Set();
  const setPicked = (g, set) => { S.warpSel = { g: g.id, set }; SB.invalidate('ctxbar'); SB.dirty(); };
  /** Point i's name: its column and row, counted from 1 (top left). */
  const ptName = (g, i) => { const c = (g.cols || 3) + 1; return `Col ${i % c + 1}, row ${Math.floor(i / c) + 1}`; };
  if (SB.select) SB.select.pre.push((P, e) => {
    const g = sel(); if (!g || tree.locked(g)) return false;
    if (g.mode === 'sphere') { // a box handle resizes it; drag inside the ball to turn it (Shift: one way only)
      const hd = ballHandle(g, P, e); if (hd) { SB.tool.drag = ballResize(g, hd, P); return true; }
      const Minv = X.world(g).inverse(), l = Minv.transformPoint(U.pt(P.x, P.y)), rx = g.w / 2, ry = g.h / 2; if ((l.x / rx) ** 2 + (l.y / ry) ** 2 > 1.05) return false;
      const lt = tree.localTime(g), [t0x, t0y] = turnsOf(g, lt);
      SB.tool.drag = { kind: 'ballTurn', moved: false,
        move(P2, e2) { const m = Minv.transformPoint(U.pt(P2.x, P2.y)); let dx = (m.x - l.x) / rx * 90, dy = (m.y - l.y) / ry * 90; if (e2 && e2.shiftKey) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
          TR.setMany(g, { turnX: Math.round(U.clamp(t0x + dx, -89, 89)), turnY: Math.round(U.clamp(t0y + dy, -89, 89)) }); this.moved = true; SB.bump(); SB.fields.refresh(); },
        up() { if (this.moved) SB.commit(); }, cancel() { if (this.moved) SB.revert(); } };
      return true;
    }
    const i = hit(g, P, e);
    if (i < 0) { // empty space on or around the grid: drag a box to pick its points (a click lets them go)
      const other = SB.select.pick(P, e.ctrlKey || e.metaKey); if (other && other !== g) return false;
      const pts = ptsNow(g), pad = 40 / SB.view.k(), bb = U.emptyBox(); pts.forEach(q => U.growBox(bb, q.x, q.y));
      if (P.x < bb.x0 - pad || P.x > bb.x1 + pad || P.y < bb.y0 - pad || P.y > bb.y1 + pad) return false;
      const add = e.shiftKey || e.ctrlKey || e.metaKey, base = add ? new Set(picked(g)) : new Set();
      SB.tool.drag = { kind: 'marquee', P0: P, P1: null,
        move(P2) { this.P1 = P2; const r = { x0: Math.min(P.x, P2.x), y0: Math.min(P.y, P2.y), x1: Math.max(P.x, P2.x), y1: Math.max(P.y, P2.y) }, set = new Set(base); pts.forEach((q, j) => { if (q.x >= r.x0 && q.x <= r.x1 && q.y >= r.y0 && q.y <= r.y1) set.add(j); }); setPicked(g, set); },
        up() { if (!this.P1) setPicked(g, base); SB.dirty(); }, cancel() { setPicked(g, base); } };
      return true;
    }
    // Shift (or Ctrl) and a click: add the point, or take it out; a click on a picked point drags all the picked ones
    const ps = new Set(picked(g)), was = ps.has(i), add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (add) { if (was) ps.delete(i); else ps.add(i); } else if (!was) { ps.clear(); ps.add(i); }
    setPicked(g, ps); if (!ps.has(i)) return true; const moving = [...ps]; // Shift-click that let it go: nothing to drag
    const Minv = X.world(g).inverse(), lt = tree.localTime(g), d0 = offsets(g, lt).slice(), l0 = Minv.transformPoint(U.pt(P.x, P.y)), soft = U.clamp(S.warpSoft ?? 0, 0, 1), R = soft * Math.max(g.w, g.h) * 1.2;
    const wts = []; for (let j = 0; j < N(g); j++) { if (ps.has(j)) { wts.push(1); continue; } if (!R) { wts.push(0); continue; } const [qx, qy] = restPt(g, j); let w = 0; for (const m of moving) { const [rx, ry] = restPt(g, m), u = Math.hypot(qx - rx, qy - ry) / R; if (u < 1) w = Math.max(w, (1 - u * u) * (1 - u * u)); } wts.push(w); }
    S.warpHot = i;
    SB.tool.drag = { kind: 'warpPt', moved: false,
      move(P2, e2) { const l = Minv.transformPoint(U.pt(P2.x, P2.y)); let dx = l.x - l0.x, dy = l.y - l0.y;
        if (e2 && e2.shiftKey) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; } // Shift: only across or only up and down
        const d = d0.slice(); for (let j = 0; j < wts.length; j++) if (wts[j]) { d[j * 2] = U.r1(d0[j * 2] + dx * wts[j]); d[j * 2 + 1] = U.r1(d0[j * 2 + 1] + dy * wts[j]); } TR.set(g, 'warp', d); this.moved = true; SB.bump(); },
      up() { S.warpHot = null; if (this.moved) SB.commit(); else { if (!add && was && ps.size > 1) setPicked(g, new Set([i])); SB.dirty(); } }, cancel() { S.warpHot = null; if (this.moved) SB.revert(); } };
    return true;
  });
  /** Move the picked points of g by (dx, dy), or set one point's offset (x, y) when only one is picked. */
  function nudge(g, dx, dy) { const d = offsets(g, tree.localTime(g)).slice(); for (const j of picked(g)) { d[j * 2] = U.r1(d[j * 2] + dx); d[j * 2 + 1] = U.r1(d[j * 2 + 1] + dy); } TR.set(g, 'warp', d); SB.commit(); }
  /** A list of grid points that moved (offsets d against base), each with its x and y change, editable: set(i, dx, dy). */
  function pointList(g, d, base, set, o = {}) {
    const n = N(g), rows = []; for (let i = 0; i < n; i++) { const dx = (d[i * 2] || 0) - (base ? base[i * 2] || 0 : 0), dy = (d[i * 2 + 1] || 0) - (base ? base[i * 2 + 1] || 0 : 0); if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) rows.push([i, dx, dy]); }
    if (!rows.length) return h('div.wpl-none', null, o.none || 'No point moved.');
    const hot = i => ({ onmouseenter: () => { S.warpHot = i; SB.dirty(); }, onmouseleave: () => { if (S.warpHot === i) S.warpHot = null; SB.dirty(); } });
    return h('div.wpl', null, rows.map(([i, dx, dy]) => h('div.wpl-r', Object.assign({ title: `${ptName(g, i)}: moved ${U.r1(dx)} across and ${U.r1(dy)} down${base ? ' from the rest point' : ' from the straight grid'}` }, hot(i)),
      h('span.wpl-n', null, ptName(g, i)),
      h('label', null, 'x ', W.num(U.r1(dx), { step: 1, label: 'x', change: v => set(i, v, dy) })),
      h('label', null, 'y ', W.num(U.r1(dy), { step: 1, label: 'y', change: v => set(i, dx, v) })),
      o.remove === false ? null : W.iconBtn('x', base ? 'Put this point back where it is at rest' : 'Put this point back on the straight grid', () => set(i, 0, 0), 'sm'))));
  }
  /** A grid shape d with point i moved (dx, dy) from base. */
  const withPt = (d, base, i, dx, dy) => { const out = d.slice(); out[i * 2] = U.r1((base ? base[i * 2] || 0 : 0) + dx); out[i * 2 + 1] = U.r1((base ? base[i * 2 + 1] || 0 : 0) + dy); return out; };

  // ---------- adding one, and the bar above the stage
  SB.add = SB.add || {};
  /** How many points the new grid has: a few ready sizes (drawn as little grids) or your own. → { cols, rows } or null. */
  function askSize() {
    return new Promise(res => {
      let done = false; const fin = v => { if (done) return; done = true; s.close(); res(v); };
      const pic = (c, r) => { let d = ''; for (let i = 0; i <= c; i++) d += `M${4 + 32 * i / c} 4V36`; for (let j = 0; j <= r; j++) d += `M4 ${4 + 32 * j / r}H36`; return `<svg viewBox="0 0 40 40" width="44" height="44"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`; };
      const cols = h('input', { type: 'number', min: 1, max: 12, value: 3 }), rows = h('input', { type: 'number', min: 1, max: 12, value: 3 });
      const pick = (c, r) => fin({ cols: c, rows: r });
      const s = SB.dialog.sheet([h('h2', null, 'New warp grid'), h('p.sub', null, 'How many cells? More cells bend in more places; fewer give smoother, simpler bends.'),
        h('div.warp-sizes', null, [[2, 2], [3, 3], [4, 4], [6, 6], [4, 2], [2, 4]].map(([c, r]) => h('button.warp-size', { type: 'button', title: `${c} across, ${r} down`, onclick: () => pick(c, r), html: pic(c, r) + `<span>${c} × ${r}</span>` }))),
        h('div.warp-own', null, h('label', null, 'Across ', cols), h('label', null, 'Down ', rows)),
        h('button.warp-size.warp-ball', { type: 'button', title: 'A ball: the layers turn with it in 3D, as if drawn on it', onclick: () => fin({ cols: 2, rows: 2, sphere: true }), html: '<svg viewBox="0 0 40 40" width="44" height="44"><g fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="20" cy="20" r="16"/><ellipse cx="20" cy="20" rx="7" ry="16"/><path d="M4 20H36M7 11.5Q20 15 33 11.5M7 28.5Q20 25 33 28.5"/></g></svg><span>Sphere (turn in 3D)</span>' }),
        h('div.sheet-actions', null, h('button.btn.ghost', { type: 'button', onclick: () => fin(null) }, 'Cancel'), h('button.btn.primary', { type: 'button', onclick: () => pick(U.clamp(Math.round(+cols.value || 3), 1, 12), U.clamp(Math.round(+rows.value || 3), 1, 12)) }, 'Make it'))], { onClose: () => fin(null), size: 'sm' });
    });
  }
  /** A new grid: around forO (a layer, or a list of layers: one grid covering them all, every one attached), or in the middle. */
  SB.add.warp = async (forO, size) => {
    const list = (Array.isArray(forO) ? forO : forO ? [forO] : []).filter(canBend); forO = list[0] || null;
    size = size || await askSize(); if (!size) return null;
    const p = S.project, o = tree.make('warp', { name: size.sphere ? 'Sphere warp' : 'Warp grid', start: 0, dur: p.duration, cols: size.cols, rows: size.rows }); o.warp = new Array(N(o) * 2).fill(0);
    if (size.sphere) { o.mode = 'sphere'; o.turnX = 0; o.turnY = 0; }
    const bb = U.emptyBox(); for (const x of list) { const t = SB.scene.box(x); if (t && t.aabb) { U.growBox(bb, t.aabb.x0, t.aabb.y0); U.growBox(bb, t.aabb.x1, t.aabb.y1); } }
    if (list.length && U.boxOk(bb)) { const pad = 0.08, L0 = tree.listOf(forO), par = tree.parentOf(forO), PI = par ? X.world(par).inverse() : null, c = PI ? PI.transformPoint(U.pt((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2)) : { x: (bb.x0 + bb.x1) / 2, y: (bb.y0 + bb.y1) / 2 }, k = PI ? Math.hypot(PI.a, PI.b) : 1;
      const grow = size.sphere ? 1.12 : 1 + pad; o.x = Math.round(c.x); o.y = Math.round(c.y); o.w = Math.round((bb.x1 - bb.x0) * grow * k); o.h = Math.round((bb.y1 - bb.y0) * grow * k); void L0; }
    const L = forO ? tree.listOf(forO) : tree.rootList(), last = list.filter(x => tree.listOf(x) === L).reduce((m, x) => Math.max(m, L.indexOf(x)), forO ? L.indexOf(forO) : L.length - 1);
    L.splice(last + 1, 0, o); tree.reindex(); SB.commit(); // behind what it bends, so clicking those still picks them
    if (list.length) { list.forEach(x => attach(x, o)); SB.commit(); } SB.tool.set('select'); tree.select([o.id]); SB.toast(o.mode === 'sphere' ? `${list.length ? (list.length > 1 ? list.length + ' layers turn' : forO.name + ' turns') : 'Attach layers (Attach layers…); they turn'} with the sphere: drag inside it to turn it.` : list.length > 1 ? `${list.length} layers bend with the grid: drag its points.` : forO ? `${forO.name} bends with the grid: drag its points.` : 'Drag the grid’s points. Attach layers in the panel (Attach layers…).'); return o;
  };
  SB.bars = SB.bars || {};
  SB.warpBar = o => o.mode === 'sphere' ? [h('span.lbl', null, h('b', null, 'Sphere warp')),
    W.popSlider('Turn ↔', Math.round(turnsOf(o, tree.localTime(o))[0]), { min: -89, max: 89, unit: '°', title: 'Turn it left (minus) or right', input: v => { TR.set(o, 'turnX', v); SB.bump(); }, change: () => SB.commit() }),
    W.popSlider('Turn ↕', Math.round(turnsOf(o, tree.localTime(o))[1]), { min: -89, max: 89, unit: '°', title: 'Turn it up (minus) or down', input: v => { TR.set(o, 'turnY', v); SB.bump(); }, change: () => SB.commit() }),
    W.btn('Attach layers…', () => pickLayers(o), { cls: 'sm', icon: 'link', title: 'Click layers to turn them with this sphere' }),
    W.btn('Front', () => { TR.setMany(o, { turnX: 0, turnY: 0 }); SB.commit(); }, { cls: 'sm ghost', title: 'Face the front again (a key here when it is keyed)' }),
    h('span.lbl', null, 'Drag inside it to turn it (Shift: one way only); drag the box’s handles to resize it (Alt: from the middle, Shift: keep its shape).')]
    : [h('span.lbl', null, h('b', null, 'Warp grid')),
    W.popSlider('Soft', Math.round((S.warpSoft ?? 0) * 100), { min: 0, max: 100, unit: '%', title: 'Soft: dragging a point moves the points around it too (0: only that point)', input: v => S.warpSoft = v / 100 }),
    W.btn('Attach layers…', () => pickLayers(o), { cls: 'sm', icon: 'link', title: 'Click layers to bend them with this grid' }),
    W.btn('Reset', () => { TR.set(o, 'warp', new Array(N(o) * 2).fill(0)); SB.commit(); }, { cls: 'sm ghost', title: 'Straighten the grid (a key here when it is keyed)' }),
    h('span.vsep'), ...pickedBar(o)];
  /** The bar's part for the picked points: how many, all or none, and move them by a number. */
  function pickedBar(g) {
    const ps = picked(g), n = ps.size, all = W.btn('All points', () => setPicked(g, new Set(Array.from({ length: N(g) }, (_, i) => i))), { cls: 'sm ghost', title: 'Pick every point of the grid' });
    if (!n) return [h('span.lbl', null, 'Drag a point. Shift-click or drag a box to pick several; Shift while dragging: only across or up and down.'), all];
    const d = offsets(g, tree.localTime(g)), one = n === 1 ? [...ps][0] : -1;
    const fx = (k, lbl) => one >= 0 ? h('label.lbl', null, lbl + ' ', W.num(U.r1(d[one * 2 + k]), { step: 1, label: lbl, change: v => { const e = d.slice(); e[one * 2 + k] = U.r1(v); TR.set(g, 'warp', e); SB.commit(); } }))
      : h('label.lbl', { title: `Move the ${n} points by this much` }, `Move ${lbl} by `, W.num(0, { step: 1, label: lbl, change: v => { if (v) nudge(g, k ? 0 : v, k ? v : 0); } }));
    return [h('span.lbl', { title: one >= 0 ? `${ptName(g, one)}: how far it is from the straight grid` : '' }, h('b', null, one >= 0 ? ptName(g, one) : `${n} points`)), fx(0, 'x'), fx(1, 'y'), all, W.btn('None', () => setPicked(g, new Set()), { cls: 'sm ghost', title: 'Let the picked points go' })];
  }
  // panel: a layer that bends with a grid says so, and how much it follows (100 % = all of the bend, 0 % = none)
  SB.inspector.top.push(o => {
    const g = o && o.warp && tree.find(o.warp); if (!g || g.type !== 'warp') return null; const h = U.h, W = SB.w, sel = () => tree.selected().filter(x => x.warp === g.id);
    const set = (v, done) => { sel().concat(o).forEach(x => { if (v >= 100) delete x.warpAmt; else x.warpAmt = v / 100; }); done ? SB.commit() : SB.bump(); };
    const rng = W.range(Math.round((o.warpAmt == null ? 1 : o.warpAmt) * 100), { min: 0, max: 100, label: 'Follows %', input: v => set(v, false), change: v => set(v, true) });
    return SB.fields.section('Warp', [h('div.fxitem', null, h('div.hd', null,
        h('button.linkbtn', { type: 'button', title: 'Select the grid', onclick: () => tree.select([g.id]) }, h('span', { html: SB.icon('warp') }), `Bends with ${g.name}`),
        W.iconBtn('x', 'Stop bending with this grid', () => { sel().concat(o).forEach(detach); SB.commit(); }, 'sm')),
      W.row('Follows', rng, W.info(['How much of the grid’s bend this layer follows: 100 % all of it, 50 % half, 0 % none.', 'For depth: give layers further back less (a far mountain 30 %, a near tree 100 %) and one grid moves them like layers at different distances.'], 'Follows')))],
      { key: 'warpl', badge: o.warpAmt != null && o.warpAmt < 1 ? h('span.badge', null, `${Math.round(o.warpAmt * 100)} %`) : null });
  });
  SB.warp = { attach, detach, grids, attached, moves, mapFor, toolMap, offsets, pickLayers, canBend, pointList, withPt, ptName, N };
})(window.SB);

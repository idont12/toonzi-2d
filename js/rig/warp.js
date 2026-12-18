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
  const N = g => g.mode === 'custom' ? (g.pts || []).length : ((g.cols || 3) + 1) * ((g.rows || 3) + 1);
  const restPt = (g, i) => { if (g.mode === 'custom') { const q = (g.pts || [])[i] || [0, 0]; return [q[0], q[1]]; } const c = g.cols || 3, r = g.rows || 3, ix = i % (c + 1), iy = Math.floor(i / (c + 1)), R = g.mode !== 'sphere' && Array.isArray(g.rest) ? g.rest : null; return [-g.w / 2 + g.w * ix / c + (R ? +R[i * 2] || 0 : 0), -g.h / 2 + g.h * iy / r + (R ? +R[i * 2 + 1] || 0 : 0)]; };
  /** A grid reshaped at rest (Edit grid): its points don't sit on the straight grid. */
  const hasRest = g => !!(g && g.mode !== 'custom' && g.mode !== 'sphere' && Array.isArray(g.rest) && g.rest.some(v => Math.abs(v) > 1e-6));
  /** The grid's offsets at its time lt (always N × 2 numbers). */
  function offsets(g, lt) { const v = TR.value(g, 'warp', lt), n = N(g) * 2, a = Array.isArray(v) ? v : []; if (a.length === n) return a; const out = new Array(n).fill(0); for (let i = 0; i < Math.min(n, a.length); i++) out[i] = +a[i] || 0; return out; }

  SB.types.add({
    id: 'warp', label: 'Warp grid', icon: 'warp', color: '--c-ctrl', visual: true, render: false, frames: false, fx: false,
    defaults: p => ({ cols: 3, rows: 3, w: Math.round(p.w * 0.42), h: Math.round(p.h * 0.5), warp: [], frames: [], start: 0, dur: Math.max(1, p.duration) }),
    bounds: o => ({ x0: -o.w / 2 - 8, y0: -o.h / 2 - 8, x1: o.w / 2 + 8, y1: o.h / 2 + 8 }),
    props: o => o && o.mode === 'sphere' ? [['turnX', 'Turn left–right'], ['turnY', 'Turn up–down']] : [['warp', 'Grid shape']],
    sections: o => [{ title: o.mode === 'sphere' ? 'Sphere warp' : o.mode === 'custom' ? 'Custom warp' : 'Warp grid', fields: [
      { type: 'note', text: `${attached(o).length ? attached(o).map(x => x.name).join(', ') : 'Nothing'} bends with it.` },
      { k: 'mode', label: 'Kind', type: 'select', get: g => g.mode || 'grid', options: [['grid', 'Grid (move its points)'], ['sphere', 'Sphere (turn it in 3D)']].concat(o.mode === 'custom' ? [['custom', 'Custom (your own lines)']] : []), help: 'Grid: drag points to bend. Sphere: the layers sit on a ball and turn with it, as if drawn on it.', set: (g, v) => { if (v === 'custom') return; if (g.mode === 'custom') { delete g.pts; delete g.mesh; g.cols = 3; g.rows = 3; g.warp = new Array(32).fill(0); delete (g.tracks || {}).warp; (g.drv || []).forEach(L => (L.states || []).forEach(st => st.p && delete st.p.warp)); } if (v === 'sphere') { g.mode = 'sphere'; g.turnX = g.turnX || 0; g.turnY = g.turnY || 0; } else delete g.mode; SB.invalidate('inspector', 'ctxbar', 'timeline'); } },
      ...(o.mode === 'custom' ? [
      { type: 'note', text: `${(o.pts || []).length} points on your line. Drag them on the stage to bend the attached layers (Soft moves the points around too); key the shape to animate it, or let a controller hold different shapes. Edit the line to move where it sits at rest; its box moves and sizes it.` },
      { type: 'buttons', items: [{ label: attaching(o) ? 'Attaching… click to stop' : 'Attach layers…', icon: 'link', primary: attaching(o) || !attached(o).length, run: g => pickLayers(g) }, { label: 'Reset the shape here', run: g => { TR.set(g, 'warp', new Array(N(g) * 2).fill(0)); SB.commit(); } }] },
      { type: 'buttons', items: [{ label: resting(o) ? 'Done editing the line' : 'Edit the line (at rest)', icon: 'edit', primary: resting(o), run: g => setResting(g, !resting(g)) }] }, { type: 'buttons', items: areaBtns(o) }] : o.mode === 'sphere' ? [
      { k: 'turnX', label: 'Turn left–right', type: 'range', min: -89, max: 89, step: 1, anim: true, help: 'Turns the ball to the left (minus) or right. Key it, or let a controller drive it.' },
      { k: 'turnY', label: 'Turn up–down', type: 'range', min: -89, max: 89, step: 1, anim: true },
      { k: 'w', label: 'Width', type: 'num', min: 10, max: 8000, step: 1 }, { k: 'h', label: 'Height', type: 'num', min: 10, max: 8000, step: 1, help: 'Make it the size of the round thing the layers are drawn on (a head, a ball, a planet).' }, { type: 'buttons', items: areaBtns(o) },
      { type: 'buttons', items: [{ label: attaching(o) ? 'Attaching… click to stop' : 'Attach layers…', icon: 'link', primary: attaching(o) || !attached(o).length, run: g => pickLayers(g) }, { label: 'Face the front', run: g => { TR.setMany(g, { turnX: 0, turnY: 0 }); SB.commit(); } }] }] : [
      { k: 'bend', label: 'Bend', type: 'select', get: g => g.bend || 'smooth', options: BENDS, help: 'Smooth: soft curves through the points. Straight: each cell bends on its own and its edges stay straight. Perspective: move the corners to tilt it like a card seen at an angle (straight lines stay straight, the far side gets smaller); the inner points add straight bends on top.' },
      { type: 'buttons', items: [{ label: attaching(o) ? 'Attaching… click to stop' : 'Attach layers…', icon: 'link', primary: attaching(o) || !attached(o).length, run: g => pickLayers(g) }, { label: 'Reset the shape here', run: g => { TR.set(g, 'warp', new Array(N(g) * 2).fill(0)); SB.commit(); } }] },
      { type: 'buttons', items: [{ label: resting(o) ? 'Done editing the grid' : 'Edit the grid (at rest)', icon: 'edit', primary: resting(o), run: g => setResting(g, !resting(g)) }].concat(hasRest(o) ? [{ label: 'Straighten it at rest', run: g => { delete g.rest; SB.commit(); } }] : []) },
      { k: 'cols', label: 'Columns', type: 'num', min: 1, max: 12, step: 1, help: 'Cells across. Changing it straightens the grid.', set: (g, v) => resize(g, Math.round(v), g.rows || 3) },
      { k: 'rows', label: 'Rows', type: 'num', min: 1, max: 12, step: 1, set: (g, v) => resize(g, g.cols || 3, Math.round(v)) },
      { k: 'w', label: 'Width', type: 'num', min: 10, max: 8000, step: 1 }, { k: 'h', label: 'Height', type: 'num', min: 10, max: 8000, step: 1, help: 'Size it to cover what bends: parts outside it bend less the further out they are.' }, { type: 'buttons', items: areaBtns(o) }]),
    ] }, o.mode === 'sphere' ? null : softSection(o)].filter(Boolean),
  });
  /** New columns or rows: the grid starts straight again (its old shapes don't fit). */
  function resize(g, c, r) { c = U.clamp(c, 1, 12); r = U.clamp(r, 1, 12); if (c === (g.cols || 3) && r === (g.rows || 3)) return; g.cols = c; g.rows = r; delete g.rest; g.warp = new Array(N(g) * 2).fill(0); delete (g.tracks || {}).warp; (g.drv || []).forEach(L => L.states.forEach(s => delete s.p.warp)); SB.toast('The grid is straight again: its points changed.'); }
  const grids = () => tree.all().filter(o => o.type === 'warp');
  /** The grid a layer bends with: o.warp for a layer; for a warp riding on another warp, o.ride (its own o.warp holds its points). */
  const linkOf = o => !o ? null : o.type === 'warp' ? o.ride || null : typeof o.warp === 'string' ? o.warp : null;
  /** Every warp a layer bends with, in order: o.warp, then o.warps (a warp layer: the one it rides on). */
  const linksOf = o => !o ? [] : o.type === 'warp' ? (o.ride ? [o.ride] : []) : [...new Set([typeof o.warp === 'string' ? o.warp : null, ...(Array.isArray(o.warps) ? o.warps : [])].filter(Boolean))];
  const attached = g => tree.all().filter(o => linksOf(o).includes(g.id));
  const canBend = o => o && o.type !== 'null' && o.type !== 'rig' && o.type !== 'group' && o.type !== 'particles' && o.type !== 'audio' && SB.types.get(o.type).visual;
  /** The grids a grid rides on: g's grid, that one's grid… (a warp attached to another warp moves and bends with it). */
  function chainOf(g) { const out = [], seen = new Set(); for (let x = g && g.ride && tree.find(g.ride); x && x.type === 'warp' && !seen.has(x.id); x = x.ride && tree.find(x.ride)) { seen.add(x.id); out.push(x); } return out; }
  function attach(o, g) {
    if (!canBend(o)) return SB.toast('Drawings, shapes, text, pictures, pixel art and other warps can bend with a grid.'), false;
    if (o === g || (o.type === 'warp' && (g === o || chainOf(g).includes(o)))) return SB.toast(`${o.name} can’t ride on ${g.name}: ${g.name} already rides on it.`), false;
    if (o.type === 'warp') { o.ride = g.id; return true; }
    const L = linksOf(o); if (L.includes(g.id)) return true; if (L.length >= 8) return SB.toast(`${o.name} already bends with 8 warps.`), false;
    if (!o.warp || typeof o.warp !== 'string') o.warp = g.id; else o.warps = [...(o.warps || []), g.id]; // another warp: on top of the ones it has
    return true;
  }
  /** Stop o bending with g (no g: with every warp). */
  function detach(o, g) {
    if (o.type === 'warp') { delete o.ride; return; }
    if (!g) { delete o.warp; delete o.warps; return; }
    const id = g.id || g, rest = linksOf(o).filter(x => x !== id); delete o.warp; delete o.warps;
    if (rest.length) { o.warp = rest[0]; if (rest.length > 1) o.warps = rest.slice(1); }
  }
  /** Is Attach layers on for grid g? */
  const attaching = g => !!(g && S.picking && S.picking.warpOf === g.id);
  /** Attach layers: click layers to bend them with g (a linked one is let go when clicked). It stays on after each click,
      until you click Attach layers again, Done, Esc or a right-click. */
  function pickLayers(g) {
    if (attaching(g)) { SB.picker.cancel(); return; }
    SB.picker.start({ warpOf: g.id, keep: true, doneLabel: 'Done', title: `Click layers to bend them with ${g.name} (a linked one 🔗 is let go). It stays on: Done when you finish.`,
      test: o => canBend(o) && o !== g && !(o.type === 'warp' && chainOf(g).includes(o)),
      note: o => linksOf(o).includes(g.id) ? { icon: 'link', text: `${o.name}: bends with ${g.name} (click to let go)` } : { text: `${o.name}: click to bend it with ${g.name}` },
      cancelled: () => { if (tree.find(g.id)) tree.select([g.id]); SB.invalidate('inspector', 'ctxbar'); },
      done: ({ o }) => { if (linksOf(o).includes(g.id)) { detach(o, g); SB.toast(`${o.name} no longer bends with ${g.name}.`); } else if (attach(o, g)) SB.toast(`${o.name} bends with ${g.name}${o.type === 'warp' ? ' (and carries what bends with it)' : ''}. Click another, or Done.`); SB.commit(); SB.invalidate('inspector', 'ctxbar', 'timeline'); } });
    SB.invalidate('inspector', 'ctxbar');
  }
  /** Does o bend with a grid whose shape changes (keys or a controller), itself or one of the grids it rides on? */
  // ---------- physics (soft body): when the warp moves (with a bone it follows, a group, its own keys), its points lag
  // behind, swing past and settle, and sag with gravity, so whatever bends with it jiggles like jelly, hair or a tail.
  // g.soft = { on, follow, hold, wobble, gravity, angle }; g.softW[i]: how free each point is (0: pinned, 1: free).
  // Simulated once per change over the screen's time (each point a spring to where the warp puts it, springs between
  // neighbours to keep the shape) and cached; any moment is read from it, so scrubbing and exports match playback.
  const SOFT = () => ({ on: true, follow: 0.45, hold: 0.6, wobble: 0.55, gravity: 0.15, angle: 90 });
  const softOn = g => !!(g && g.type === 'warp' && g.mode !== 'sphere' && g.soft && g.soft.on);
  const softP = (g, k) => (g.soft && g.soft[k] != null ? +g.soft[k] : SOFT()[k]);
  const softW = (g, i) => { const w = g.softW && g.softW[i]; return w == null ? 1 : U.clamp(+w, 0, 1); };
  /** Neighbouring points (a grid: across, down and both diagonals; a line: one after another): springs that keep the shape. */
  function softEdges(g) {
    const n = N(g), e = []; if (g.mode === 'custom') { for (let i = 0; i + 1 < n; i++) e.push([i, i + 1]); return e; }
    const c = g.cols || 3, r = g.rows || 3;
    for (let j = 0; j <= r; j++) for (let i = 0; i <= c; i++) { const k = j * (c + 1) + i; if (i < c) e.push([k, k + 1]); if (j < r) e.push([k, k + c + 1]); if (i < c && j < r) e.push([k, k + c + 2], [k + 1, k + c + 1]); }
    return e;
  }
  const drvSig = o => (o.drv || []).map(l => { const c = tree.find(l.ctrl); return c ? [l, c.x, c.y, c.rot, c.tracks, c._live] : 0; });
  function softSig(g) {
    const R = SB.rig, rg = g.bind && tree.find(g.bind.rig), pg = g.ride && tree.find(g.ride);
    return JSON.stringify([g.soft, g.softW, g.tracks, g.warp, g.x, g.y, g.rot, g.scale, g.scx, g.scy, g.ax, g.ay, g.start, g.dur, g.inPoint, g.bind, g.cols, g.rows, g.w, g.h, g.pts, g.rest, g.mode, drvSig(g), R.ancSig(g),
      rg ? [rg.bones, rg.tracks, rg.x, rg.y, rg.rot, rg.scale, rg.start, rg.phys, R.ancSig(rg), drvSig(rg)] : 0, pg ? [pg.tracks, pg.x, pg.y, pg.rot, pg.scale, R.ancSig(pg)] : 0, S.project.fps, S.project.duration]);
  }
  /** The simulation: for every frame, how far each point is from where the warp puts it (in its own space, already scaled by how free it is). */
  function softSim(g) {
    const fps = Math.max(1, S.project.fps || 24), n = Math.max(2, Math.ceil((S.project.duration || 1) * fps) + 1), M = N(g), out = new Float32Array(n * M * 2);
    const om = 2 * Math.PI * (0.3 + Math.pow(softP(g, 'follow'), 1.5) * 6), hold = softP(g, 'hold') * 3, zeta = 0.04 + (1 - softP(g, 'wobble')) * 0.9;
    const k1 = om * om, k2 = hold * k1, c1 = 2 * zeta * om, c2 = 2 * zeta * Math.sqrt(k2), E = softEdges(g), w = Array.from({ length: M }, (_, i) => softW(g, i));
    const sub = Math.max(4, Math.ceil(om * Math.sqrt(1 + 8 * hold) * 2.5 / fps)), dt = 1 / (fps * sub), an = softP(g, 'angle') * Math.PI / 180;
    const tgt = t => { if (!tree.inRange(g, t)) return null; const Mw = X.worldAt(g, t), d = offsets(g, tree.localTime(g, t)), a = new Float64Array(M * 2);
      for (let i = 0; i < M; i++) { const [x, y] = restPt(g, i), q = Mw.transformPoint(U.pt(x + (+d[i * 2] || 0), y + (+d[i * 2 + 1] || 0))); a[i * 2] = q.x; a[i * 2 + 1] = q.y; }
      return { a, Mi: Mw.inverse(), sc: Math.hypot(Mw.a, Mw.b) || 1 }; };
    let p = null, v = null, prev = null; const T = new Float64Array(M * 2), acc = new Float64Array(M * 2);
    for (let f = 0; f < n; f++) {
      const cur = tgt(f / fps); if (!cur) { p = null; prev = null; continue; } // off screen: it starts again, at rest, when it comes in
      const G = softP(g, 'gravity') * k1 * Math.max(g.w, g.h) * 0.5 * cur.sc, gx = Math.cos(an) * G, gy = Math.sin(an) * G; // 100 %: free points sag about half its size
      if (!p) { p = Float64Array.from(cur.a); v = new Float64Array(M * 2); for (let i = 0; i < M; i++) if (w[i] > 0) { p[i * 2] += gx / k1; p[i * 2 + 1] += gy / k1; } prev = cur; } // starts settled under gravity
      else for (let s = 1; s <= sub; s++) {
        const u = s / sub; for (let i = 0; i < M * 2; i++) T[i] = prev.a[i] + (cur.a[i] - prev.a[i]) * u;
        for (let i = 0; i < M * 2; i++) acc[i] = k1 * (T[i] - p[i]) - c1 * v[i] + (i % 2 ? gy : gx);
        if (k2) for (const [a, b] of E) for (let k = 0; k < 2; k++) { const ia = a * 2 + k, ib = b * 2 + k, e = k2 * ((p[ib] - p[ia]) - (T[ib] - T[ia])) + c2 * (v[ib] - v[ia]); acc[ia] += e; acc[ib] -= e; }
        for (let i = 0; i < M; i++) { if (w[i] <= 0) { p[i * 2] = T[i * 2]; p[i * 2 + 1] = T[i * 2 + 1]; v[i * 2] = v[i * 2 + 1] = 0; continue; }
          for (let k = 0; k < 2; k++) { v[i * 2 + k] += acc[i * 2 + k] * dt; p[i * 2 + k] += v[i * 2 + k] * dt; } }
      }
      prev = cur; const Mi = cur.Mi;
      for (let i = 0; i < M; i++) { const dx = (p[i * 2] - cur.a[i * 2]) * w[i], dy = (p[i * 2 + 1] - cur.a[i * 2 + 1]) * w[i], o = (f * M + i) * 2; out[o] = Mi.a * dx + Mi.c * dy; out[o + 1] = Mi.b * dx + Mi.d * dy; }
    }
    return { fps, n, M, out };
  }
  /** What the physics adds to each point at main time T (its own space), or null. */
  function softAt(g, T) {
    if (!softOn(g)) return null; const s = SB.rig.cached(g, ':soft', softSig, softSim); if (!s || s.M !== N(g)) return null;
    const fr = U.clamp(T * s.fps, 0, s.n - 1), f0 = Math.floor(fr), f1 = Math.min(s.n - 1, f0 + 1), u = fr - f0, m = s.M * 2, out = new Array(m);
    for (let i = 0; i < m; i++) out[i] = s.out[f0 * m + i] * (1 - u) + s.out[f1 * m + i] * u; return out;
  }
  /** The points' offsets as they bend: the shape (keys, controllers) plus the physics. */
  const bendOffsets = (g, lt, T) => { const d = offsets(g, lt), s = softAt(g, T); return s && s.length === d.length ? d.map((v, i) => (+v || 0) + s[i]) : d; };
  /** Make the picked points freer or stiffer (0: pinned). */
  function setSoftW(g, ids, v, done) { const n = N(g), a = Array.from({ length: n }, (_, i) => softW(g, i)); for (const i of ids) if (i < n) a[i] = U.clamp(v, 0, 1); g.softW = a.every(x => x === 1) ? undefined : a.map(x => Math.round(x * 100) / 100); if (!g.softW) delete g.softW; done ? SB.commit() : SB.bump(); }
  /** Pin the top row (a grid) or the start (a line): hair, a tail, a flag. */
  function pinTop(g) { const n = N(g), ids = g.mode === 'custom' ? [0] : Array.from({ length: (g.cols || 3) + 1 }, (_, i) => i); g.softW = Array.from({ length: n }, (_, i) => ids.includes(i) ? 0 : 1); SB.commit(); }
  /** Panel section: Physics. */
  const softSection = o => ({ title: 'Physics', fields: [
    { k: 'softOn', label: 'Soft body', type: 'check', text: 'Jiggle and swing', get: g => softOn(g), set: (g, v) => { g.soft = Object.assign(SOFT(), g.soft || {}, { on: !!v }); },
      help: 'When the warp moves (with a bone it follows, a group, its own keys), its points lag behind, swing and settle, and sag with gravity: what bends with it moves like jelly, hair, a tail or a flag.' },
    ...(softOn(o) ? [
      { k: 'softFollow', label: 'Follow', type: 'range', min: 0, max: 100, step: 1, get: g => Math.round(softP(g, 'follow') * 100), set: (g, v) => { g.soft.follow = v / 100; }, help: 'How fast the points catch up: low is slow and floppy, high is quick and firm.' },
      { k: 'softHold', label: 'Keep shape', type: 'range', min: 0, max: 100, step: 1, get: g => Math.round(softP(g, 'hold') * 100), set: (g, v) => { g.soft.hold = v / 100; }, help: 'How much the points hold together in their shape: low is loose like jelly, high moves as one piece.' },
      { k: 'softWobble', label: 'Wobble', type: 'range', min: 0, max: 100, step: 1, get: g => Math.round(softP(g, 'wobble') * 100), set: (g, v) => { g.soft.wobble = v / 100; }, help: 'How much it swings past and bounces before it settles.' },
      { k: 'softGravity', label: 'Gravity', type: 'range', min: 0, max: 100, step: 1, get: g => Math.round(softP(g, 'gravity') * 100), set: (g, v) => { g.soft.gravity = v / 100; }, help: 'How much the free points sag (100 %: about half its size).' },
      { k: 'softAngle', label: 'Gravity angle', type: 'range', min: 0, max: 359, step: 1, get: g => Math.round(softP(g, 'angle')), set: (g, v) => { g.soft.angle = v; }, help: '90 pulls down, 270 up, 0 right, 180 left: wind, underwater, a fall.' },
      { type: 'note', text: 'Pick points on the stage and set how free they are with Dynamic in the bar: 0 % pins a point. Pinned points show a dark dot.' },
      { type: 'buttons', items: [{ label: o.mode === 'custom' ? 'Pin the start' : 'Pin the top row', title: 'For hair, a tail or a flag: pinned where it hangs from', run: g => pinTop(g) }, { label: 'Free every point', run: g => { delete g.softW; SB.commit(); } }] },
    ] : [])] });
  const gridMoves = g => softOn(g) || (g.mode === 'sphere' ? TR.animated(g, 'turnX') || TR.animated(g, 'turnY') || (g.drv || []).length > 0 || !!(g.turnX || g.turnY)
    : TR.animated(g, 'warp') || (g.drv || []).length > 0 || offsets(g, 0).some(v => Math.abs(v) > 0.01) || TR.anyKeys(g)); // the physics moves it too
  const moves = o => linksOf(o).some(id => { const g = tree.find(id); return g && g.type === 'warp' && [g, ...chainOf(g)].some(gridMoves); });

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
  // ---------- a custom warp (like Moho's Smart Warp mesh): points taken from lines you drew, anywhere. The bend goes smoothly
  // through every point (radial basis functions: an inverse multiquadric plus a constant, so moving all points together just
  // moves everything), and fades out away from the points' box.
  const rbfCache = new WeakMap();
  function rbfSolver(g) {
    const P = g.pts || [], key = P.length + ':' + P.map(q => q[0] + ',' + q[1]).join(';'); let c = rbfCache.get(g); if (c && c.key === key) return c;
    const n = P.length; let sum = 0;
    for (let i = 0; i < n; i++) { let m = Infinity; for (let j = 0; j < n; j++) if (i !== j) m = Math.min(m, Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1])); sum += isFinite(m) ? m : 100; }
    const s = Math.max(4, n ? sum / n : 100) * 1.5, s2 = s * s, k = (dx, dy) => s / Math.sqrt(dx * dx + dy * dy + s2); // 1 at a point, falling off over about s
    const m = n + 1, A = Array.from({ length: m }, () => new Float64Array(m)), piv = Array.from({ length: m }, (_, i) => i);
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] = k(P[i][0] - P[j][0], P[i][1] - P[j][1]); A[i][n] = 1; A[n][i] = 1; }
    for (let col = 0; col < m; col++) { // LU with partial pivoting (solved once; each new shape of the points is then quick)
      let p = col, mx = Math.abs(A[col][col]); for (let i = col + 1; i < m; i++) if (Math.abs(A[i][col]) > mx) { mx = Math.abs(A[i][col]); p = i; }
      if (p !== col) { [A[col], A[p]] = [A[p], A[col]]; [piv[col], piv[p]] = [piv[p], piv[col]]; }
      const dv = A[col][col] || 1e-12; for (let i = col + 1; i < m; i++) { const f = (A[i][col] /= dv); if (f) for (let j = col + 1; j < m; j++) A[i][j] -= f * A[col][j]; }
    }
    const solve = b => { const x = new Float64Array(m); for (let i = 0; i < m; i++) x[i] = b[piv[i]]; for (let i = 0; i < m; i++) for (let j = 0; j < i; j++) x[i] -= A[i][j] * x[j]; for (let i = m - 1; i >= 0; i--) { for (let j = i + 1; j < m; j++) x[i] -= A[i][j] * x[j]; x[i] /= A[i][i] || 1e-12; } return x; };
    const b = U.emptyBox(); P.forEach(q => U.growBox(b, q[0], q[1])); const big = Math.max(b.x1 - b.x0, b.y1 - b.y0), pad = Math.max(20, 0.15 * big), fadeR = Math.max(40, 0.35 * big);
    b.x0 -= pad; b.y0 -= pad; b.x1 += pad; b.y1 += pad; // what is near the lines follows them fully; further out the bend fades away
    c = { key, n, k, solve, b, fadeR, P }; rbfCache.set(g, c); return c;
  }
  function customField(g, d) {
    const R = rbfSolver(g), n = R.n; if (!n) return () => [0, 0];
    const bx = new Float64Array(n + 1), by = new Float64Array(n + 1); for (let i = 0; i < n; i++) { bx[i] = +d[i * 2] || 0; by[i] = +d[i * 2 + 1] || 0; }
    const wx = R.solve(bx), wy = R.solve(by), P = R.P, b = R.b, WM = painted(g), WA = WM && wmapArr(WM);
    return (gx, gy) => {
      const ox = gx < b.x0 ? b.x0 - gx : gx > b.x1 ? gx - b.x1 : 0, oy = gy < b.y0 ? b.y0 - gy : gy > b.y1 ? gy - b.y1 : 0;
      const fade = WM ? weightAt(WM, WA, gx, gy) : ox || oy ? Math.max(0, 1 - Math.hypot(ox, oy) / (+g.reach > 0 ? +g.reach : R.fadeR)) : 1; if (fade < 1e-4) return [0, 0];
      let x = wx[n], y = wy[n]; for (let i = 0; i < n; i++) { const w = R.k(gx - P[i][0], gy - P[i][1]); x += wx[i] * w; y += wy[i] * w; }
      return [x * fade, y * fade];
    };
  }
  function field(g, d) {
    if (g.mode === 'custom') return customField(g, d);
    const c = g.cols || 3, r = g.rows || 3, at = (ix, iy, k) => d[(U.clamp(iy, 0, r) * (c + 1) + U.clamp(ix, 0, c)) * 2 + k], bend = g.bend || 'smooth', smooth = bend === 'smooth';
    const R = hasRest(g) ? g.rest : null, rat = R ? (ix, iy, k) => +R[(U.clamp(iy, 0, r) * (c + 1) + U.clamp(ix, 0, c)) * 2 + k] || 0 : null;
    /** fn's values at (fu, fv), in cells: smooth (Catmull-Rom, through each point) or straight (bilinear in each cell). */
    const ip = (fn, fu, fv, k, sm) => { const i = Math.min(c - 1, Math.floor(fu)), j = Math.min(r - 1, Math.floor(fv)), tu = fu - i, tv = fv - j;
      if (!sm) return (fn(i, j, k) * (1 - tu) + fn(i + 1, j, k) * tu) * (1 - tv) + (fn(i, j + 1, k) * (1 - tu) + fn(i + 1, j + 1, k) * tu) * tv;
      const row = q => cr(fn(i - 1, q, k), fn(i, q, k), fn(i + 1, q, k), fn(i + 2, q, k), tu); return cr(row(j - 1), row(j), row(j + 1), row(j + 2), tv); };
    /** Where the grid's (fu, fv) sits at rest: the straight grid plus its reshaping (Edit grid). */
    const restAt = (fu, fv) => { const x = -g.w / 2 + g.w * fu / c, y = -g.h / 2 + g.h * fv / r; if (!R) return [x, y]; const cu = U.clamp(fu, 0, c), cv = U.clamp(fv, 0, r); return [x + ip(rat, cu, cv, 0, smooth), y + ip(rat, cu, cv, 1, smooth)]; };
    let persp = null, resid = null;
    if (bend === 'perspective') { // the corners make the tilt; what the inner points add is bent straight on top
      const corner = (ix, iy) => { const [x, y] = restPt(g, iy * (c + 1) + ix); return [x + at(ix, iy, 0), y + at(ix, iy, 1)]; };
      persp = squareToQuad([corner(0, 0), corner(c, 0), corner(c, r), corner(0, r)]);
      resid = (ix, iy, k) => { const [x, y] = restPt(g, iy * (c + 1) + ix), m = persp(ix / c, iy / r); return (k ? y + at(ix, iy, 1) - m[1] : x + at(ix, iy, 0) - m[0]); };
    }
    /** Where (fu, fv) is now, bent. */
    const now = (fu, fv) => { if (persp) { const m = persp(fu / c, fv / r); return [m[0] + ip(resid, fu, fv, 0, false), m[1] + ip(resid, fu, fv, 1, false)]; } const b0 = restAt(fu, fv); return [b0[0] + ip(at, fu, fv, 0, smooth), b0[1] + ip(at, fu, fv, 1, smooth)]; };
    const reach = +g.reach > 0 ? +g.reach : 0, WM = painted(g), WA = WM && wmapArr(WM); // a painted area decides where it bends
    const fn = (gx, gy) => {
      let fu = (gx + g.w / 2) / g.w * c, fv = (gy + g.h / 2) / g.h * r, fade = 1;
      if (R) for (let it = 0; it < 14; it++) { // a reshaped grid: find where the point sits in it (Newton's method)
        const p0 = restAt(fu, fv), ex = p0[0] - gx, ey = p0[1] - gy; if (ex * ex + ey * ey < 1e-4) break;
        const e = 1e-3, pu = restAt(fu + e, fv), pv = restAt(fu, fv + e), a = (pu[0] - p0[0]) / e, b = (pv[0] - p0[0]) / e, cc = (pu[1] - p0[1]) / e, dd = (pv[1] - p0[1]) / e, det = a * dd - b * cc; if (Math.abs(det) < 1e-9) break;
        let du = (dd * ex - b * ey) / det, dv = (a * ey - cc * ex) / det; const st = Math.hypot(du, dv); if (st > 1) { du /= st; dv /= st; } fu -= du; fv -= dv;
      }
      const ou = fu < 0 ? -fu : fu > c ? fu - c : 0, ov = fv < 0 ? -fv : fv > r ? fv - r : 0; // outside: the edge's bend, fading out (over one cell, or its Reach)
      if (WM) { fade = weightAt(WM, WA, gx, gy); if (fade < 1e-4) return [0, 0]; fu = U.clamp(fu, 0, c); fv = U.clamp(fv, 0, r); }
      else if (ou || ov) { fade = reach ? Math.max(0, 1 - Math.hypot(ou * g.w / c, ov * g.h / r) / reach) : Math.max(0, 1 - Math.hypot(ou, ov)); if (!fade) return [0, 0]; fu = U.clamp(fu, 0, c); fv = U.clamp(fv, 0, r); }
      const q = now(fu, fv), b0 = restAt(fu, fv); return [(q[0] - b0[0]) * fade, (q[1] - b0[1]) * fade];
    };
    fn.lattice = now; // the overlay draws the grid's lines through it
    return fn;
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
    const rx = Math.max(1, g.w / 2), ry = Math.max(1, g.h / 2), turn = ballTurn(ax, ay), WM = painted(g), WA = WM && wmapArr(WM);
    const on = (X, Y) => { let [x, y, z] = turn(X, Y, Math.sqrt(Math.max(0, 1 - X * X - Y * Y))); if (z < 0) { const l = Math.hypot(x, y) || 1; x /= l; y /= l; } return [x, y]; };
    return (gx, gy) => { const X = gx / rx, Y = gy / ry, r = Math.hypot(X, Y);
      if (r <= 1) { const [x, y] = on(X, Y), k = WM ? weightAt(WM, WA, gx, gy) : 1; return [(x * rx - gx) * k, (y * ry - gy) * k]; }
      const fade = WM ? weightAt(WM, WA, gx, gy) : Math.max(0, 1 - (r - 1) / (+g.reach > 0 ? +g.reach / ((rx + ry) / 2) : 1)); if (fade < 1e-4) return [0, 0]; /* outside the ball: fades over one radius, or its Reach */ const [x, y] = on(X / r, Y / r); return [(x - X / r) * rx * fade, (y - Y / r) * ry * fade]; };
  }
  /** The bend of grid g on stage points at main time T, k of it (then the bends of the grids g rides on, each by its own
      Follows %): (x, y) → [x, y], or null when nothing bends. */
  function worldBend(g, T, k = 1, seen = new Set()) {
    if (!g || g.type !== 'warp' || seen.has(g.id) || !tree.inRange(g, T)) return null; seen.add(g.id);
    let f = null; const lt = tree.localTime(g, T);
    if (k > 1e-3) { if (g.mode === 'sphere') f = sphereField(g, lt); else { const d = bendOffsets(g, lt, T); if (d.some(v => Math.abs(v) > 1e-3)) f = field(g, d); } } // the shape plus the physics
    const pg = g.ride && tree.find(g.ride), up = pg ? worldBend(pg, T, g.warpAmt == null ? 1 : U.clamp(+g.warpAmt || 0, 0, 1), seen) : null;
    if (!f && !up) return null; if (!f) return up;
    const Gw = X.worldAt(g, T), Gi = Gw.inverse();
    const own = (x, y) => { const q = Gi.transformPoint(U.pt(x, y)), dv = f(q.x, q.y), m = Gw.transformPoint(U.pt(q.x + dv[0] * k, q.y + dv[1] * k)); return [m.x, m.y]; };
    return up ? (x, y) => { const a = own(x, y); return up(a[0], a[1]); } : own;
  }
  /** How the grids g rides on bend it now (for drawing it and picking its points), or null. */
  const upBend = g => { const pg = g && g.ride && tree.find(g.ride); return pg ? worldBend(pg, S.time, g.warpAmt == null ? 1 : U.clamp(+g.warpAmt || 0, 0, 1)) : null; };
  /** For the scene: a map (x, y) → [x, y] in o's own space that bends it with its grid at main time T (null: no bend). */
  function mapFor(o, T, Mo, root) {
    if (o.type === 'warp') return null; const gs = linksOf(o).map(id => tree.find(id)).filter(g => g && g.type === 'warp'); if (!gs.length) return null;
    const k = o.warpAmt == null ? 1 : U.clamp(+o.warpAmt || 0, 0, 1); if (k < 1e-3) return null;
    const bs = gs.map(g => worldBend(g, T, k)).filter(Boolean); if (!bs.length) return null; // several warps: one after another
    const Wb = bs.length === 1 ? bs[0] : (x, y) => { let q = [x, y]; for (const b of bs) q = b(q[0], q[1]); return q; };
    const Lw = root.inverse().multiply(Mo), Li = Lw.inverse();
    return (x, y) => { const s = Lw.transformPoint(U.pt(x, y)), m = Wb(s.x, s.y), b = Li.transformPoint(U.pt(m[0], m[1])); return [b.x, b.y]; };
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
  const zeros = g => new Array(N(g) * 2).fill(0);
  const ptsNow = g => { const d = resting(g) ? zeros(g) : bendOffsets(g, tree.localTime(g), S.time), M = X.world(g), up = upBend(g), out = []; for (let i = 0; i < N(g); i++) { const [x, y] = restPt(g, i); let p = M.transformPoint(U.pt(x + d[i * 2], y + d[i * 2 + 1])); if (up) { const q = up(p.x, p.y); p = U.pt(q[0], q[1]); } out.push(p); } return out; };
  SB.overlays.extra.push(O => {
    const vis = tree.all().filter(g => g.type === 'warp' && !tree.hidden(g) && tree.inRange(g) && (S.showWarp !== false || g === sel())); if (!vis.length || S.exporting) return;
    const c = O.c, dp = O.dpr; c.save();
    for (const g of vis) {
      if (g.mode === 'sphere') { drawBall(O, g, g === sel()); if (g === sel()) { drawArea(O, g); drawBox(O, g); } continue; }
      const on = g === sel(), PC = resting(g) ? REST : COL, P = ptsNow(g), cols = g.cols || 3, rows = g.rows || 3, at = (ix, iy) => O.P(P[iy * (cols + 1) + ix].x, P[iy * (cols + 1) + ix].y);
      c.strokeStyle = on ? PC : 'rgba(123,92,255,.35)'; c.lineWidth = (on ? 1.5 : 1) * dp; c.setLineDash(on ? [] : [4 * dp, 4 * dp]);
      // the lines follow the bend (curved when it is Smooth), so the grid looks the way the layers bend
      const d = resting(g) ? zeros(g) : bendOffsets(g, tree.localTime(g), S.time), f = field(g, d), M = X.world(g), SUB = (g.bend || 'smooth') === 'smooth' ? 8 : 1;
      const up = upBend(g), on2 = (gx, gy) => { const v = f(gx, gy), q = M.transformPoint(U.pt(gx + v[0], gy + v[1])); if (up) { const r = up(q.x, q.y); return O.P(r[0], r[1]); } return O.P(q.x, q.y); };
      if (g.mode === 'custom') for (const ln of g.mesh || []) { c.beginPath(); for (let k = 0; k + 1 < ln.length; k += 2) { const [x, y] = on2(ln[k], ln[k + 1]); k ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      else { const lat = f.lattice, on3 = (fu, fv) => { const p = lat(fu, fv), q = M.transformPoint(U.pt(p[0], p[1])); if (up) { const r2 = up(q.x, q.y); return O.P(r2[0], r2[1]); } return O.P(q.x, q.y); };
        for (let iy = 0; iy <= rows; iy++) { c.beginPath(); for (let k = 0; k <= cols * SUB; k++) { const [x, y] = on3(k / SUB, iy); k ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
        for (let ix = 0; ix <= cols; ix++) { c.beginPath(); for (let k = 0; k <= rows * SUB; k++) { const [x, y] = on3(ix, k / SUB); k ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); } }
      c.setLineDash([]);
      if (on) { const ps = picked(g); for (let i = 0; i < P.length; i++) { const [x, y] = O.P(P[i].x, P[i].y), hot = S.warpHot === i, pk = ps.has(i); c.fillStyle = pk || hot ? PC : '#fff'; c.strokeStyle = pk ? '#fff' : PC; c.lineWidth = 2 * dp; c.beginPath(); c.arc(x, y, (pk || hot ? 6 : 5) * dp, 0, Math.PI * 2); c.fill(); c.stroke(); if (softOn(g) && softW(g, i) < 0.999) { c.fillStyle = '#24213F'; c.beginPath(); c.arc(x, y, (1.5 + 2.5 * (1 - softW(g, i))) * dp, 0, Math.PI * 2); c.fill(); } if (pk) { c.strokeStyle = PC; c.lineWidth = 1.5 * dp; c.beginPath(); c.arc(x, y, 8.5 * dp, 0, Math.PI * 2); c.stroke(); } } drawArea(O, g); drawBox(O, g); }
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
  }
  // ---------- every warp's box: the square handles resize it (Alt: from the middle, Shift: keep its shape), the round
  // handle above it or the box's edge moves it. A grid or a line warp scales its bend with it.
  const REST = '#F08A24'; // the line at rest (Edit line)
  /** Its box in its own space: around the points at rest and where they are now (a line warp's lines too); a sphere's w × h. */
  function innerBox(g) {
    if (g.mode === 'sphere') return { x0: -g.w / 2, y0: -g.h / 2, x1: g.w / 2, y1: g.h / 2 };
    const b = U.emptyBox(), d = resting(g) ? null : offsets(g, tree.localTime(g));
    for (let i = 0; i < N(g); i++) { const [x, y] = restPt(g, i); U.growBox(b, x, y); if (d) U.growBox(b, x + d[i * 2], y + d[i * 2 + 1]); }
    if (g.mode === 'custom') (g.mesh || []).forEach(l => { for (let i = 0; i + 1 < l.length; i += 2) U.growBox(b, l[i], l[i + 1]); });
    return U.boxOk(b) ? b : { x0: -10, y0: -10, x1: 10, y1: 10 };
  }
  /** The box as drawn: a little bigger than its points (14 px on screen) so its handles don't sit on them. */
  function boxOf(g) {
    const M = X.world(g), sc = Math.hypot(M.a, M.b) || 1, b = innerBox(g), p = g.mode === 'sphere' ? 0 : 14 / (SB.view.k() * sc);
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, hx = (b.x1 - b.x0) / 2 + p, hy = (b.y1 - b.y0) / 2 + p;
    const at = (u, v) => M.transformPoint(U.pt(cx + u * hx, cy + v * hy));
    const top = at(0, -1), mid = at(0, 0), L = Math.hypot(top.x - mid.x, top.y - mid.y) || 1, up = 24 / SB.view.k(); // the move handle: above the top middle
    return { b, p, M, sc, cx, cy, hx, hy, at, mv: U.pt(top.x + (top.x - mid.x) / L * up, top.y + (top.y - mid.y) / L * up) };
  }
  function drawBox(O, g) {
    const c = O.c, dp = O.dpr, B = boxOf(g), P = (u, v) => { const q = B.at(u, v); return O.P(q.x, q.y); };
    c.save(); c.strokeStyle = 'rgba(123,92,255,.6)'; c.lineWidth = dp; c.setLineDash([3 * dp, 3 * dp]); c.beginPath(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], k) => { const [x, y] = P(u, v); k ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.stroke(); c.setLineDash([]);
    const [tx, ty] = P(0, -1), [mx, my] = O.P(B.mv.x, B.mv.y); c.beginPath(); c.moveTo(tx, ty); c.lineTo(mx, my); c.stroke();
    for (const [u, v] of BOX) { const [x, y] = P(u, v), r = 4.5 * dp; c.fillStyle = '#fff'; c.strokeStyle = COL; c.lineWidth = 1.5 * dp; c.beginPath(); c.rect(x - r, y - r, r * 2, r * 2); c.fill(); c.stroke(); }
    const r = 8 * dp; c.fillStyle = COL; c.beginPath(); c.arc(mx, my, r, 0, Math.PI * 2); c.fill(); // move: a round handle with four arrows
    c.strokeStyle = '#fff'; c.lineWidth = 1.4 * dp; c.beginPath(); const a = 4.5 * dp, t = 1.8 * dp;
    c.moveTo(mx - a, my); c.lineTo(mx + a, my); c.moveTo(mx, my - a); c.lineTo(mx, my + a);
    for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ex = mx + ux * a, ey = my + uy * a; c.moveTo(ex - ux * t - uy * t, ey - uy * t - ux * t); c.lineTo(ex, ey); c.lineTo(ex - ux * t + uy * t, ey - uy * t + ux * t); }
    c.stroke(); c.restore();
  }
  const BOX = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  /** How far past its box a warp bends things, fading to nothing (its Reach, else the usual: one cell, one radius…). */
  const reachOf = g => +g.reach > 0 ? +g.reach : g.mode === 'sphere' ? (Math.max(1, g.w / 2) + Math.max(1, g.h / 2)) / 2 : g.mode === 'custom' ? rbfSolver(g).fadeR : Math.min(g.w / (g.cols || 3), g.h / (g.rows || 3));
  /** The area it reaches, in its own space: { x0, y0, x1, y1 } (a sphere: an ellipse in that box), and where the ◇ sits. */
  function reachBox(g) {
    const rc = reachOf(g);
    if (g.mode === 'sphere') { const rx = Math.max(1, g.w / 2), ry = Math.max(1, g.h / 2), k = 1 + rc / ((rx + ry) / 2); return { ell: true, x0: -rx * k, y0: -ry * k, x1: rx * k, y1: ry * k, hx: rx * k, hy: 0, edge: rx }; }
    const b = g.mode === 'custom' ? rbfSolver(g).b : { x0: -g.w / 2, y0: -g.h / 2, x1: g.w / 2, y1: g.h / 2 };
    return { x0: b.x0 - rc, y0: b.y0 - rc, x1: b.x1 + rc, y1: b.y1 + rc, hx: b.x1 + rc, hy: (b.y0 + b.y1) / 2, edge: b.x1 };
  }
  // ---------- the painted area (Paint area): where the warp bends, painted like weights (full: all of its bend, none: no
  // bend), in the warp's own space: g.wmap = { x0, y0, w, h, cols, rows, d: one byte a cell, base64 }. Without one it fades
  // out past its box as usual; with one, the paint decides (also past the box).
  const WCACHE = new WeakMap();
  function wmapArr(m) { let a = WCACHE.get(m); if (a) return a; const bin = atob(m.d || ''), n = m.cols * m.rows; a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = i < bin.length ? bin.charCodeAt(i) / 255 : 0; WCACHE.set(m, a); return a; }
  function wmapPack(a) { let t = ''; for (let i = 0; i < a.length; i++) t += String.fromCharCode(Math.round(U.clamp(a[i], 0, 1) * 255)); return btoa(t); }
  const painted = g => g && g.wmap && g.wmap.cols ? g.wmap : null;
  /** How much of the bend the area gives at (x, y) of the warp's own space: 0…1 (outside the painted rectangle: 0). */
  function weightAt(m, a, x, y) {
    const u = (x - m.x0) / m.w * m.cols - 0.5, v = (y - m.y0) / m.h * m.rows - 0.5; if (u < -0.5 || v < -0.5 || u > m.cols - 0.5 || v > m.rows - 0.5) return 0;
    const i0 = Math.floor(u), j0 = Math.floor(v), tu = u - i0, tv = v - j0, at = (i, j) => a[U.clamp(j, 0, m.rows - 1) * m.cols + U.clamp(i, 0, m.cols - 1)];
    return (at(i0, j0) * (1 - tu) + at(i0 + 1, j0) * tu) * (1 - tv) + (at(i0, j0 + 1) * (1 - tu) + at(i0 + 1, j0 + 1) * tu) * tv;
  }
  /** The usual fade (no painted area): 1 inside, fading out past the box. */
  function baseFade(g) {
    const rc = +g.reach > 0 ? +g.reach : 0;
    if (g.mode === 'sphere') { const rx = Math.max(1, g.w / 2), ry = Math.max(1, g.h / 2); return (x, y) => { const r = Math.hypot(x / rx, y / ry); return r <= 1 ? 1 : Math.max(0, 1 - (r - 1) / (rc ? rc / ((rx + ry) / 2) : 1)); }; }
    if (g.mode === 'custom') { const R = rbfSolver(g), b = R.b; return (x, y) => { const ox = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0, oy = y < b.y0 ? b.y0 - y : y > b.y1 ? y - b.y1 : 0; return ox || oy ? Math.max(0, 1 - Math.hypot(ox, oy) / (rc || R.fadeR)) : 1; }; }
    const c = g.cols || 3, r = g.rows || 3; return (x, y) => { const fu = (x + g.w / 2) / g.w * c, fv = (y + g.h / 2) / g.h * r, ou = fu < 0 ? -fu : fu > c ? fu - c : 0, ov = fv < 0 ? -fv : fv > r ? fv - r : 0; return ou || ov ? (rc ? Math.max(0, 1 - Math.hypot(ou * g.w / c, ov * g.h / r) / rc) : Math.max(0, 1 - Math.hypot(ou, ov))) : 1; };
  }
  /** A new painted area: around what the warp reaches now (and a third as much again around it), filled with the usual fade. */
  function newArea(g) {
    const R = reachBox(g), mx = (R.x1 - R.x0) * 0.35, my = (R.y1 - R.y0) * 0.35, x0 = R.x0 - mx, y0 = R.y0 - my, w = R.x1 - R.x0 + 2 * mx, h0 = R.y1 - R.y0 + 2 * my;
    const cols = w >= h0 ? 64 : Math.max(8, Math.round(64 * w / h0)), rows = h0 > w ? 64 : Math.max(8, Math.round(64 * h0 / w)), f = baseFade(g), a = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) a[j * cols + i] = f(x0 + (i + 0.5) * w / cols, y0 + (j + 0.5) * h0 / rows);
    const m = { x0: U.r1(x0), y0: U.r1(y0), w: U.r1(w), h: U.r1(h0), cols, rows, d: wmapPack(a) }; WCACHE.set(m, a); return m;
  }
  const paintingArea = g => !!(g && S.warpPaint === g.id);
  const wpb = () => (S.wpBrush = Object.assign({ size: 80, str: 0.5, mode: 'add' }, S.wpBrush || {}));
  let areaPreview = null; // the area shown before the first stroke (not saved until you paint)
  function setPainting(g, on) {
    S.warpPaint = on && g ? g.id : null; areaPreview = on && g && !painted(g) ? newArea(g) : null; if (on) S.warpRest = null;
    if (on && g) { tree.select([g.id]); S.warpPaint = g.id; if (S.tool !== 'select') SB.tool.set('select'); SB.toast('Paint where the warp bends: Add paints it in, Remove takes it out (Alt: the other one). Done when finished.'); }
    SB.invalidate('ctxbar', 'inspector'); SB.dirty();
  }
  SB.on('select', () => { const g = tree.sel(); if (S.warpPaint && !(g && g.id === S.warpPaint)) { S.warpPaint = null; areaPreview = null; } });
  /** Drag to paint: soft round dabs (Size in screen pixels), each moving the cells toward all (Add) or none (Remove) by Strength. */
  function paintDrag(g, P, e) {
    const old = g.wmap, base = painted(g) || areaPreview || newArea(g), a = Float32Array.from(wmapArr(base)), m = Object.assign({}, base); WCACHE.set(m, a);
    const M = X.world(g), Minv = M.inverse(), sc = Math.hypot(M.a, M.b) || 1, B = wpb(), target = (B.mode === 'remove') !== !!(e && e.altKey) ? 0 : 1;
    const rad = B.size / 2 / (SB.view.k() * sc), cw = m.w / m.cols, ch = m.h / m.rows;
    const dab = (x, y) => { const i0 = Math.max(0, Math.floor((x - rad - m.x0) / cw)), i1 = Math.min(m.cols - 1, Math.floor((x + rad - m.x0) / cw)), j0 = Math.max(0, Math.floor((y - rad - m.y0) / ch)), j1 = Math.min(m.rows - 1, Math.floor((y + rad - m.y0) / ch));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = m.x0 + (i + 0.5) * cw - x, dy = m.y0 + (j + 0.5) * ch - y, u = Math.hypot(dx, dy) / rad; if (u >= 1) continue; const f = (1 - u * u) * (1 - u * u) * B.str, k = j * m.cols + i; a[k] += (target - a[k]) * f; } };
    let last = Minv.transformPoint(U.pt(P.x, P.y)); g.wmap = m; areaPreview = null; dab(last.x, last.y); SB.bump();
    return { kind: 'warpPaint', moved: true,
      move(P2) { const q = Minv.transformPoint(U.pt(P2.x, P2.y)), L = Math.hypot(q.x - last.x, q.y - last.y), step = Math.max(rad / 3, 1e-3); if (L < step) return;
        for (let t = step; t <= L; t += step) dab(last.x + (q.x - last.x) * t / L, last.y + (q.y - last.y) * t / L); last = q; SB.bump(); },
      up() { m.d = wmapPack(a); SB.commit(); }, cancel() { if (old) g.wmap = old; else delete g.wmap; SB.bump(); } };
  }
  /** While painting: the area tinted (deeper where it bends more), its rectangle, and the brush's circle. */
  function drawArea(O, g) {
    if (!paintingArea(g)) return; const m = painted(g) || areaPreview; if (!m) return; const a = wmapArr(m), c = O.c, M = X.world(g);
    const cv = document.createElement('canvas'); cv.width = m.cols; cv.height = m.rows; const cx = cv.getContext('2d'), im = cx.createImageData(m.cols, m.rows);
    for (let k = 0; k < a.length; k++) { im.data[k * 4] = 123; im.data[k * 4 + 1] = 92; im.data[k * 4 + 2] = 255; im.data[k * 4 + 3] = Math.round(U.clamp(a[k], 0, 1) * 120); } cx.putImageData(im, 0, 0);
    const P = (x, y) => { const q = M.transformPoint(U.pt(x, y)); return O.P(q.x, q.y); }, [ax, ay] = P(m.x0, m.y0), [bx, by] = P(m.x0 + m.w, m.y0), [qx, qy] = P(m.x0, m.y0 + m.h);
    c.save(); c.imageSmoothingEnabled = true; c.setTransform((bx - ax) / m.cols, (by - ay) / m.cols, (qx - ax) / m.rows, (qy - ay) / m.rows, ax, ay); c.drawImage(cv, 0, 0); c.restore();
    c.save(); c.strokeStyle = 'rgba(123,92,255,.55)'; c.lineWidth = O.dpr; c.setLineDash([3 * O.dpr, 3 * O.dpr]); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineTo(bx + qx - ax, by + qy - ay); c.lineTo(qx, qy); c.closePath(); c.stroke(); c.restore();
    if (S.hover) { const [hx, hy] = O.P(S.hover.x, S.hover.y), B = wpb(); c.save(); c.strokeStyle = '#fff'; c.lineWidth = 3 * O.dpr; c.beginPath(); c.arc(hx, hy, B.size / 2 * O.dpr, 0, Math.PI * 2); c.stroke(); c.strokeStyle = B.mode === 'remove' ? '#E5484D' : COL; c.lineWidth = 1.5 * O.dpr; c.stroke(); c.restore(); }
  }
  /** The bar while painting the area. */
  function paintBar(g) {
    const B = wpb(), set = (k, v) => { S.wpBrush = Object.assign({}, B, { [k]: v }); if (SB.prefs && SB.prefs.save) SB.prefs.save(); SB.invalidate('ctxbar'); SB.dirty(); };
    const fillAll = v => { const m = painted(g) || areaPreview || newArea(g), a = new Float32Array(m.cols * m.rows).fill(v), n = Object.assign({}, m, { d: wmapPack(a) }); WCACHE.set(n, a); g.wmap = n; areaPreview = null; SB.commit(); };
    return [h('span.lbl', null, h('b', null, 'Paint area')),
      W.seg(B.mode, [['add', 'Add', 'Paint the bend in (also past the box)'], ['remove', 'Remove', 'Take the bend out (Alt while you paint: the other one)']], v => set('mode', v)),
      W.popSlider('Size', B.size, { min: 8, max: 600, unit: ' px', title: 'Brush size on the screen', input: v => { B.size = v; SB.dirty(); }, change: v => set('size', v) }),
      W.popSlider('Strength', Math.round(B.str * 100), { min: 5, max: 100, unit: '%', title: 'How much each dab adds or takes away', input: v => { B.str = v / 100; }, change: v => set('str', v / 100) }),
      W.btn('All', () => fillAll(1), { cls: 'sm ghost', title: 'Fill the whole area: it bends everything in its rectangle' }),
      W.btn('None', () => fillAll(0), { cls: 'sm ghost', title: 'Clear the whole area: then paint only where it should bend' }),
      painted(g) ? W.btn('Usual area', () => { delete g.wmap; areaPreview = newArea(g); SB.commit(); }, { cls: 'sm ghost', title: 'Forget the painting: it fades out past its box as usual' }) : null,
      W.btn('Done', () => setPainting(g, false), { cls: 'sm primary', title: 'Back to bending the warp' })].filter(Boolean);
  }
  /** Panel buttons: paint the area, and forget it. */
  const areaBtns = o => [{ label: paintingArea(o) ? 'Done painting the area' : 'Paint the area…', icon: 'brush', primary: paintingArea(o), run: g => setPainting(g, !paintingArea(g)) }].concat(painted(o) ? [{ label: 'Usual area', title: 'Forget the painting: it fades out past its box', run: g => { delete g.wmap; SB.commit(); } }] : []);
  /** A handle of g's box under P: { move } or { hd: [-1|0|1, -1|0|1] }, or null. */
  function boxHit(g, P, e) {
    const B = boxOf(g), tol = ((e && e.pointerType === 'touch') ? 16 : 9) / SB.view.k();
    if (Math.hypot(B.mv.x - P.x, B.mv.y - P.y) < tol * 1.4) return { move: true, B };
    let best = null, bd = tol; for (const [u, v] of BOX) { const q = B.at(u, v), d = Math.hypot(q.x - P.x, q.y - P.y); if (d < bd) { bd = d; best = [u, v]; } }
    return best ? { hd: best, B } : null;
  }
  /** Is P on the box's edge (drag it there to move the warp)? */
  function onBorder(g, P, e) {
    const B = boxOf(g), l = B.M.inverse().transformPoint(U.pt(P.x, P.y)), tol = ((e && e.pointerType === 'touch') ? 12 : 6) / (SB.view.k() * B.sc);
    const u = Math.abs(l.x - B.cx), v = Math.abs(l.y - B.cy); if (u > B.hx + tol || v > B.hy + tol) return false;
    return Math.abs(u - B.hx) < tol || Math.abs(v - B.hy) < tol;
  }
  /** Every stored shape of g's points (its value, its keys, its controller states): [holder, key, copy of the array]. */
  function shapesOf(g) {
    const out = []; if (Array.isArray(g.warp)) out.push([g, 'warp', g.warp.slice()]);
    ((g.tracks || {}).warp || []).forEach(k => { if (Array.isArray(k.v)) out.push([k, 'v', k.v.slice()]); });
    (g.drv || []).forEach(L => (L.states || []).forEach(st => { if (st.p && Array.isArray(st.p.warp)) out.push([st.p, 'warp', st.p.warp.slice()]); }));
    return out;
  }
  const reshape = (list, fn) => list.forEach(([o, k, a]) => { o[k] = fn(a); });
  /** A line warp's size: around its points and lines. */
  function fitWH(g) { const b = innerBox(Object.assign({}, g, { mode: 'custom', tracks: null, warp: null })); g.w = Math.max(10, Math.round(b.x1 - b.x0)); g.h = Math.max(10, Math.round(b.y1 - b.y0)); }
  /** Drag a box handle: the opposite side stays put (Alt: the middle; Shift: keeps its proportions). The bend scales with it. */
  function boxResize(g, hd, B) {
    const [sx, sy] = hd, M = B.M, Minv = M.inverse(), b = B.b, p = B.p, Pinv = X.parentWorld(g).inverse(), W0 = b.x1 - b.x0, H0 = b.y1 - b.y0;
    const shapes = g.mode === 'sphere' ? [] : shapesOf(g), wm0 = painted(g), rest0 = Array.isArray(g.rest) ? g.rest.slice() : null, pts0 = g.mode === 'custom' ? U.deep(g.pts || []) : null, mesh0 = g.mode === 'custom' ? U.deep(g.mesh || []) : null, w0 = g.w, h0 = g.h;
    const apply = (fx, fy, ax, ay) => {
      reshape(shapes, a => a.map((v, i) => U.r1((+v || 0) * (i % 2 ? fy : fx))));
      if (wm0) { const cx0 = g.mode === 'custom' ? ax : 0, cy0 = g.mode === 'custom' ? ay : 0, n = Object.assign({}, wm0, { x0: U.r1(cx0 + (wm0.x0 - cx0) * fx), y0: U.r1(cy0 + (wm0.y0 - cy0) * fy), w: U.r1(wm0.w * fx), h: U.r1(wm0.h * fy) }); WCACHE.set(n, wmapArr(wm0)); g.wmap = n; } // the painted area scales with it (a grid or sphere: around its middle, which moves with it)
      if (g.mode === 'custom') {
        g.pts = pts0.map(q => [U.r1(ax + (q[0] - ax) * fx), U.r1(ay + (q[1] - ay) * fy)]);
        g.mesh = mesh0.map(l => l.map((v, i) => U.r1(i % 2 ? ay + (v - ay) * fy : ax + (v - ax) * fx)));
        g.w = Math.max(10, Math.round(w0 * fx)); g.h = Math.max(10, Math.round(h0 * fy));
      } else { // a grid and a sphere sit around their middle: change the size, and move the middle (a grid's reshaping scales too)
        if (rest0 && g.mode !== 'sphere') g.rest = rest0.map((v, i) => U.r1(v * (i % 2 ? fy : fx)));
        const c = Pinv.transformPoint(M.transformPoint(U.pt(ax - ax * fx, ay - ay * fy)));
        TR.setMany(g, { w: Math.max(10, Math.round(w0 * fx)), h: Math.max(10, Math.round(h0 * fy)), x: U.r1(c.x), y: U.r1(c.y) });
      }
    };
    return { kind: 'warpBox', moved: false,
      move(P2, e2) { const l = Minv.transformPoint(U.pt(P2.x, P2.y)), alt = e2 && e2.altKey; let fx = 1, fy = 1, ax = B.cx, ay = B.cy;
        if (sx && W0 > 2) { if (!alt) ax = sx > 0 ? b.x0 : b.x1; const edge = l.x - sx * p; fx = Math.max(0.05, alt ? Math.abs(edge - B.cx) * 2 / W0 : sx * (edge - ax) / W0); }
        if (sy && H0 > 2) { if (!alt) ay = sy > 0 ? b.y0 : b.y1; const edge = l.y - sy * p; fy = Math.max(0.05, alt ? Math.abs(edge - B.cy) * 2 / H0 : sy * (edge - ay) / H0); }
        if (e2 && e2.shiftKey) { const f = sx && sy ? Math.max(fx, fy) : sx ? fx : fy; fx = fy = f; } // keep its shape (the other way grows around its middle)
        apply(fx, fy, ax, ay); this.moved = true; SB.bump(); SB.fields.refresh(); },
      up() { if (this.moved) SB.commit(); }, cancel() { if (this.moved) SB.revert(); } };
  }
  /** Drag the move handle or the box's edge: the warp moves (Shift: only across or only up and down). */
  function boxMove(g, P) {
    const Pinv = X.parentWorld(g).inverse(), lt = tree.localTime(g), x0 = +TR.value(g, 'x', lt) || 0, y0 = +TR.value(g, 'y', lt) || 0, a = Pinv.transformPoint(U.pt(P.x, P.y));
    return { kind: 'warpMove', moved: false,
      move(P2, e2) { const q = Pinv.transformPoint(U.pt(P2.x, P2.y)); let dx = q.x - a.x, dy = q.y - a.y; if (e2 && e2.shiftKey) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
        TR.setMany(g, { x: U.r1(x0 + dx), y: U.r1(y0 + dy) }); this.moved = true; SB.bump(); SB.fields.refresh(); },
      up() { if (this.moved) SB.commit(); }, cancel() { if (this.moved) SB.revert(); } };
  }

  // ---------- a line warp at rest (Edit line): move where its points sit when nothing is bent, add and remove points
  const resting = g => !!(g && g.mode !== 'sphere' && S.warpRest === g.id); // a line warp or a grid, edited at rest
  function setResting(g, on) { S.warpRest = on && g ? g.id : null; if (on) S.warpPaint = null; S.warpHot = null; if (g) S.warpSel = { g: g.id, set: new Set() }; SB.invalidate('ctxbar', 'inspector'); SB.dirty();
    if (on && g) SB.toast(g.mode === 'custom' ? 'Drag the points to move the line where it sits at rest. Double-click to add a point. Done when finished.' : 'Drag the points to reshape the grid where it sits at rest (fit it to the drawing). Done when finished.'); }
  SB.on('select', () => { const g = tree.sel(); if (S.warpRest && !(g && g.id === S.warpRest)) S.warpRest = null; });
  /** A smooth line through points [[x, y], …] (Catmull-Rom), as flat [x, y, …]: how a pen line looks. */
  function curveThrough(P, steps = 12) {
    if (P.length < 2) return P.length ? [P[0][0], P[0][1]] : []; const out = [P[0][0], P[0][1]], n = P.length;
    for (let i = 0; i + 1 < n; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n - 1, i + 2)];
      for (let k = 1; k <= steps; k++) { const t = k / steps; out.push(cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t)); } }
    return out;
  }
  const penMesh = g => [curveThrough(g.pts || []).map(U.r1)];
  /** Drag picked points of a line warp at rest: a pen line is redrawn through them, a drawn line bends along with them. */
  function restDrag(g, P, ps, i) {
    if (g.mode !== 'custom') return gridRestDrag(g, P, ps, i);
    const Minv = X.world(g).inverse(), l0 = Minv.transformPoint(U.pt(P.x, P.y)), pts0 = U.deep(g.pts || []), mesh0 = U.deep(g.mesh || []), pen = g.line === 'pen', base = { mode: 'custom', pts: pts0 };
    const soft = U.clamp(S.warpSoft ?? 0, 0, 1), R = soft * Math.max(g.w, g.h) * 1.2, moving = [...ps];
    const wts = pts0.map((q, j) => { if (ps.has(j)) return 1; if (!R) return 0; let w = 0; for (const m of moving) { const u = Math.hypot(q[0] - pts0[m][0], q[1] - pts0[m][1]) / R; if (u < 1) w = Math.max(w, (1 - u * u) * (1 - u * u)); } return w; });
    S.warpHot = i;
    return { kind: 'warpRest', moved: false,
      move(P2, e2) { const l = Minv.transformPoint(U.pt(P2.x, P2.y)); let dx = l.x - l0.x, dy = l.y - l0.y; if (e2 && e2.shiftKey) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
        const d = []; wts.forEach(w => d.push(dx * w, dy * w));
        g.pts = pts0.map((q, j) => [U.r1(q[0] + d[j * 2]), U.r1(q[1] + d[j * 2 + 1])]);
        if (pen) g.mesh = penMesh(g);
        else { const f = customField(base, d); g.mesh = mesh0.map(ln => { const out = ln.slice(); for (let k = 0; k + 1 < ln.length; k += 2) { const v = f(ln[k], ln[k + 1]); out[k] = U.r1(ln[k] + v[0]); out[k + 1] = U.r1(ln[k + 1] + v[1]); } return out; }); }
        this.moved = true; SB.bump(); },
      up() { S.warpHot = null; if (this.moved) { fitWH(g); SB.commit(); } else SB.dirty(); }, cancel() { S.warpHot = null; if (this.moved) SB.revert(); } };
  }
  /** Drag picked points of a grid at rest: they move in g.rest (the grid's own shape before any bend). */
  function gridRestDrag(g, P, ps, i) {
    const Minv = X.world(g).inverse(), l0 = Minv.transformPoint(U.pt(P.x, P.y)), n = N(g), rest0 = Array.from({ length: n * 2 }, (_, k) => +((g.rest || [])[k]) || 0), pts0 = Array.from({ length: n }, (_, j) => restPt(g, j));
    const soft = U.clamp(S.warpSoft ?? 0, 0, 1), R = soft * Math.max(g.w, g.h) * 1.2, moving = [...ps];
    const wts = pts0.map((q, j) => { if (ps.has(j)) return 1; if (!R) return 0; let w = 0; for (const m of moving) { const u = Math.hypot(q[0] - pts0[m][0], q[1] - pts0[m][1]) / R; if (u < 1) w = Math.max(w, (1 - u * u) * (1 - u * u)); } return w; });
    S.warpHot = i;
    return { kind: 'warpRest', moved: false,
      move(P2, e2) { const l = Minv.transformPoint(U.pt(P2.x, P2.y)); let dx = l.x - l0.x, dy = l.y - l0.y; if (e2 && e2.shiftKey) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
        g.rest = rest0.map((v, k) => U.r1(v + (k % 2 ? dy : dx) * wts[k >> 1])); this.moved = true; SB.bump(); },
      up() { S.warpHot = null; if (this.moved) SB.commit(); else SB.dirty(); }, cancel() { S.warpHot = null; if (this.moved) SB.revert(); } };
  }
  let lastTap = { t: 0, x: 0, y: 0 };
  const dblTap = P => { const now = performance.now(), hit2 = now - lastTap.t < 400 && Math.hypot(P.x - lastTap.x, P.y - lastTap.y) < 10 / SB.view.k(); lastTap = hit2 ? { t: 0, x: 0, y: 0 } : { t: now, x: P.x, y: P.y }; return hit2; };
  /** Add a point to a line warp where P is: on a pen line between the two points it is nearest to (or past an end); its bend there stays. */
  function addPoint(g, P) {
    const pts = g.pts || []; if (pts.length >= 120) return SB.toast('A line warp has 120 points at most.');
    const l = X.world(g).inverse().transformPoint(U.pt(P.x, P.y)), q = [U.r1(l.x), U.r1(l.y)]; let at = pts.length;
    if (g.line === 'pen' && pts.length >= 2) { let bd = Infinity;
      for (let j = 0; j + 1 < pts.length; j++) { const [ax, ay] = pts[j], [bx, by] = pts[j + 1], vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1, t = ((q[0] - ax) * vx + (q[1] - ay) * vy) / L2, tc = U.clamp(t, 0, 1), d = Math.hypot(ax + vx * tc - q[0], ay + vy * tc - q[1]);
        if (d < bd) { bd = d; at = j === 0 && t < 0 ? 0 : j === pts.length - 2 && t > 1 ? pts.length : j + 1; } } }
    const n = N(g); for (const [o, k, a] of shapesOf(g)) { const v = customField(g, a)(q[0], q[1]), b = a.slice(0, n * 2); while (b.length < n * 2) b.push(0); b.splice(at * 2, 0, U.r1(v[0]), U.r1(v[1])); o[k] = b; }
    pts.splice(at, 0, q); g.pts = pts; if (g.line === 'pen') g.mesh = penMesh(g); fitWH(g); S.warpSel = { g: g.id, set: new Set([at]) }; SB.commit(); SB.toast(`Point ${at + 1} added.`);
  }
  function removePts(g, set) {
    const n = N(g); if (n - set.size < 2) return SB.toast('A line warp needs 2 points at least.');
    reshape(shapesOf(g), a => { const out = []; for (let i = 0; i < n; i++) if (!set.has(i)) out.push(+a[i * 2] || 0, +a[i * 2 + 1] || 0); return out; });
    g.pts = g.pts.filter((_, i) => !set.has(i)); if (g.line === 'pen') g.mesh = penMesh(g); fitWH(g); S.warpSel = { g: g.id, set: new Set() }; SB.commit(); SB.toast(`${set.size} point${set.size > 1 ? 's' : ''} removed.`);
  }
  const hit = (g, P, e) => { const k = SB.view.k(), tol = ((e && e.pointerType === 'touch') ? 18 : 10) / k; let best = -1, bd = tol; ptsNow(g).forEach((q, i) => { const d = Math.hypot(q.x - P.x, q.y - P.y); if (d < bd) { bd = d; best = i; } }); return best; };
  /** The points picked on grid g (a Set of point numbers; empty when another grid's points were picked). */
  const picked = g => S.warpSel && S.warpSel.g === g.id ? S.warpSel.set : new Set();
  const setPicked = (g, set) => { S.warpSel = { g: g.id, set }; SB.invalidate('ctxbar'); SB.dirty(); };
  /** Point i's name: its column and row, counted from 1 (top left). */
  const ptName = (g, i) => { if (g.mode === 'custom') return `Point ${i + 1}`; const c = (g.cols || 3) + 1; return `Col ${i % c + 1}, row ${Math.floor(i / c) + 1}`; };
  if (SB.select) SB.select.pre.push((P, e) => {
    const g = sel(); if (!g || tree.locked(g)) return false;
    if (paintingArea(g)) { SB.tool.drag = paintDrag(g, P, e); return true; } // Paint area: every drag paints
    const bh = boxHit(g, P, e); if (bh) { SB.tool.drag = bh.move ? boxMove(g, P) : boxResize(g, bh.hd, bh.B); return true; } // its box: resize or move it
    if (g.mode === 'sphere') { // the box's edge moves it; drag inside the ball to turn it (Shift: one way only)
      if (onBorder(g, P, e)) { SB.tool.drag = boxMove(g, P); return true; }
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
      if (onBorder(g, P, e)) { SB.tool.drag = boxMove(g, P); return true; }
      const other = resting(g) ? null : SB.select.pick(P, e.ctrlKey || e.metaKey); if (other && other !== g) return false; // editing the line: clicks stay on it
      const pts = ptsNow(g), pad = 40 / SB.view.k(), bb = U.emptyBox(); pts.forEach(q => U.growBox(bb, q.x, q.y));
      if (P.x < bb.x0 - pad || P.x > bb.x1 + pad || P.y < bb.y0 - pad || P.y > bb.y1 + pad) return false;
      if (resting(g) && g.mode === 'custom' && dblTap(P)) { addPoint(g, P); return true; } // a line at rest: a double-click adds a point
      const add = e.shiftKey || e.ctrlKey || e.metaKey, base = add ? new Set(picked(g)) : new Set();
      SB.tool.drag = { kind: 'marquee', P0: P, P1: null,
        move(P2) { this.P1 = P2; const r = { x0: Math.min(P.x, P2.x), y0: Math.min(P.y, P2.y), x1: Math.max(P.x, P2.x), y1: Math.max(P.y, P2.y) }, set = new Set(base); pts.forEach((q, j) => { if (q.x >= r.x0 && q.x <= r.x1 && q.y >= r.y0 && q.y <= r.y1) set.add(j); }); setPicked(g, set); },
        up() { if (!this.P1) setPicked(g, base); SB.dirty(); }, cancel() { setPicked(g, base); } };
      return true;
    }
    // Shift (or Ctrl) and a click: add the point, or take it out; a click on a picked point drags all the picked ones
    const ps = new Set(picked(g)), was = ps.has(i), add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (add) { if (was) ps.delete(i); else ps.add(i); } else if (!was) { ps.clear(); ps.add(i); }
    setPicked(g, ps); if (!ps.has(i)) return true; if (resting(g)) { SB.tool.drag = restDrag(g, P, ps, i); return true; } const moving = [...ps]; // Shift-click that let it go: nothing to drag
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
        h('button.warp-size.warp-ball', { type: 'button', title: 'Click points over the layers, like the Pen: a smooth line goes through them, and its points bend them (like Moho’s Smart Warp). A drawing you pick turns into the warp instead', onclick: () => fin({ custom: true, how: 'pen' }), html: '<svg viewBox="0 0 40 40" width="44" height="44"><path d="M6 30C10 12 18 8 24 16S34 26 34 10" fill="none" stroke="currentColor" stroke-width="1.6"/><g fill="currentColor"><circle cx="6" cy="30" r="2.4"/><circle cx="17" cy="11" r="2.4"/><circle cx="26" cy="18" r="2.4"/><circle cx="34" cy="10" r="2.4"/></g></svg><span>Line (pen)</span>' }),
        h('button.warp-size.warp-ball', { type: 'button', title: 'Draw a line over the layers with a drag, like a brush: points along it bend them', onclick: () => fin({ custom: true, how: 'free' }), html: '<svg viewBox="0 0 40 40" width="44" height="44"><path d="M5 28c4-3 5-12 10-13s5 9 10 8 6-12 10-14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg><span>Line (freehand)</span>' }),
        h('div.sheet-actions', null, h('button.btn.ghost', { type: 'button', onclick: () => fin(null) }, 'Cancel'), h('button.btn.primary', { type: 'button', onclick: () => pick(U.clamp(Math.round(+cols.value || 3), 1, 12), U.clamp(Math.round(+rows.value || 3), 1, 12)) }, 'Make it'))], { onClose: () => fin(null), size: 'sm' });
    });
  }
  /** A new grid: around forO (a layer, or a list of layers: one grid covering them all, every one attached), or in the middle. */
  SB.add.warp = async (forO, size) => {
    const list = (Array.isArray(forO) ? forO : forO ? [forO] : []).filter(canBend); forO = list[0] || null;
    size = size || await askSize(); if (!size) return null;
    if (size.custom) { // your own lines: from the drawing you picked, or draw them now on a new drawing, then right-click › Use as a custom warp
      if (forO && forO.type === 'draw' && (forO.frames || []).some(f => (f.strokes || []).length)) return fromDrawing(forO);
      drawLine(list, size.how); return null; // put the line now, over the layers it bends
    }
    const p = S.project, o = tree.make('warp', { name: size.sphere ? 'Sphere warp' : 'Warp grid', start: 0, dur: p.duration, cols: size.cols, rows: size.rows }); o.warp = new Array(N(o) * 2).fill(0);
    if (size.sphere) { o.mode = 'sphere'; o.turnX = 0; o.turnY = 0; }
    const bb = U.emptyBox(); for (const x of list) { const t = SB.scene.box(x); if (t && t.aabb) { U.growBox(bb, t.aabb.x0, t.aabb.y0); U.growBox(bb, t.aabb.x1, t.aabb.y1); } }
    if (list.length && U.boxOk(bb)) { const pad = 0.08, L0 = tree.listOf(forO), par = tree.parentOf(forO), PI = par ? X.world(par).inverse() : null, c = PI ? PI.transformPoint(U.pt((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2)) : { x: (bb.x0 + bb.x1) / 2, y: (bb.y0 + bb.y1) / 2 }, k = PI ? Math.hypot(PI.a, PI.b) : 1;
      const grow = size.sphere ? 1.12 : 1 + pad; o.x = Math.round(c.x); o.y = Math.round(c.y); o.w = Math.round((bb.x1 - bb.x0) * grow * k); o.h = Math.round((bb.y1 - bb.y0) * grow * k); void L0; }
    const L = forO ? tree.listOf(forO) : tree.rootList(), last = list.filter(x => tree.listOf(x) === L).reduce((m, x) => Math.max(m, L.indexOf(x)), forO ? L.indexOf(forO) : L.length - 1);
    L.splice(last + 1, 0, o); tree.reindex(); SB.commit(); // behind what it bends, so clicking those still picks them
    if (list.length) { list.forEach(x => attach(x, o)); SB.commit(); } SB.tool.set('select'); tree.select([o.id]); SB.toast(o.mode === 'sphere' ? `${list.length ? (list.length > 1 ? list.length + ' layers turn' : forO.name + ' turns') : 'Attach layers (Attach layers…); they turn'} with the sphere: drag inside it to turn it.` : list.length > 1 ? `${list.length} layers bend with the grid: drag its points.` : forO ? `${forO.name} bends with the grid: drag its points.` : 'Drag the grid’s points. Attach layers in the panel (Attach layers…).'); return o;
  };
  /** Make a custom warp from points and lines given in the space of list L (parent space), put it in L at index at. */
  function buildCustom(ptsP, meshP, name, L, at) {
    let pts = []; for (const q of ptsP) if (!pts.some(r => Math.hypot(r[0] - q[0], r[1] - q[1]) < 3)) pts.push(q);
    if (!pts.length) return null; if (pts.length > 120) { const all = pts, step = all.length / 120; pts = Array.from({ length: 120 }, (_, i) => all[Math.floor(i * step)]); }
    const b = U.emptyBox(); pts.forEach(q => U.growBox(b, q[0], q[1])); meshP.forEach(l => { for (let i = 0; i + 1 < l.length; i += 2) U.growBox(b, l[i], l[i + 1]); });
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, r1 = v => Math.round(v * 10) / 10;
    const g = tree.make('warp', { name, start: 0, dur: S.project.duration });
    Object.assign(g, { mode: 'custom', pts: pts.map(q => [r1(q[0] - cx), r1(q[1] - cy)]), mesh: meshP.map(l => l.map((v, i) => r1(v - (i % 2 ? cy : cx)))), x: r1(cx), y: r1(cy), rot: 0, scale: 1, ax: 0, ay: 0,
      w: Math.max(10, Math.round(b.x1 - b.x0)), h: Math.max(10, Math.round(b.y1 - b.y0)) });
    g.warp = new Array(g.pts.length * 2).fill(0); L.splice(U.clamp(at, 0, L.length), 0, g); tree.reindex(); return g;
  }
  /** Points along a line (flat [x, y, …]): about one every 60 px (at least 3, up to 17), the ends included. */
  function spread(line) {
    const L = [0]; for (let i = 2; i + 1 < line.length; i += 2) L.push(L[L.length - 1] + Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]));
    const len = L[L.length - 1], n = Math.max(2, Math.min(16, Math.round(len / 60))), out = [];
    for (let k = 0; k <= n; k++) { const want = len * k / n; let j = L.findIndex(v => v >= want - 1e-6); if (j < 0) j = L.length - 1; out.push([line[j * 2], line[j * 2 + 1]]); }
    return out;
  }
  /** Line warp: put a line over the layers; its points bend them, like a spine. how: 'pen' (click its points, a smooth line
      goes through them; drag a point to move it; double-click, Enter or Make it to finish; Backspace takes the last one
      back) or 'free' (press, drag, let go). targets: the layers to attach (the ones you right-clicked). Esc or Cancel stops. */
  function drawLine(targets, how) {
    targets = [].concat(targets || []).filter(canBend); const wrap = U.$('#stageWrap'); if (!wrap) return;
    how = how === 'free' ? 'free' : 'pen';
    U.$$('.warp-draw').forEach(e => e.remove()); SB.picker && SB.picker.active() && SB.picker.cancel();
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), mk = (t, c) => { const e = document.createElementNS(NS, t); e.setAttribute('class', c); svg.appendChild(e); return e; };
    const ghost = mk('polyline', 'wd-ghost'), under = mk('polyline', 'wd-under'), path = mk('polyline', 'wd-line'), dots = mk('g', 'wd-dots'); // under: a white edge, so the line shows on any color
    let free = null, scr = [], anc = [], dragI = -1, hover = null, last = { t: 0, x: 0, y: 0 };
    const rel = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const stop = () => { el.remove(); removeEventListener('keydown', key, true); };
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); SB.toast('Line warp cancelled.'); }
      else if (how === 'pen' && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); finish(); }
      else if (how === 'pen' && (e.key === 'Backspace' || e.key === 'Delete')) { e.preventDefault(); e.stopPropagation(); anc.pop(); draw(); }
    };
    const who = targets.length ? ` over ${targets.length > 1 ? targets.length + ' layers' : targets[0].name}` : '';
    const hint = h('span.wd-hint'), makeBtn = W.btn('Make it', () => finish(), { cls: 'sm primary', title: 'Make the warp from these points (or double-click, or Enter)' });
    const modes = W.seg(how, [['pen', 'Pen'], ['free', 'Freehand']], v => { how = v; el.dataset.how = v; modes.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', ['pen', 'free'][i] === v)); anc = []; free = null; scr = []; hover = null; draw(); });
    const el = h('div.warp-draw', null, svg, h('div.wd-bar', { onpointerdown: e => e.stopPropagation() }, h('span', { html: SB.icon('warp') }), modes, hint, makeBtn, W.btn('Cancel', () => stop(), { cls: 'sm ghost' })));
    el.dataset.how = how;
    function draw() {
      if (how === 'pen') {
        const S2 = anc.map(a => a.s), line = curveThrough(S2, 10), pairs = []; for (let i = 0; i + 1 < line.length; i += 2) pairs.push(line[i].toFixed(1) + ',' + line[i + 1].toFixed(1));
        path.setAttribute('points', pairs.join(' ')); under.setAttribute('points', pairs.join(' ')); ghost.setAttribute('points', hover && anc.length && dragI < 0 ? `${S2[S2.length - 1].join(',')} ${hover.join(',')}` : '');
        dots.replaceChildren(...anc.map((a, i) => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', a.s[0]); c.setAttribute('cy', a.s[1]); c.setAttribute('r', 5.5); c.setAttribute('class', 'wd-dot' + (i === 0 ? ' first' : '')); return c; }));
        hint.textContent = anc.length ? `${anc.length} point${anc.length > 1 ? 's' : ''}. Click to add more, drag one to move it. Double-click, Enter or Make it to finish; Backspace takes the last one back.` : `Click the line’s points${who}, like the Pen: a smooth line goes through them.`;
        makeBtn.hidden = false; makeBtn.disabled = anc.length < 2;
      } else {
        path.setAttribute('points', scr.map(q => q.join(',')).join(' ')); under.setAttribute('points', path.getAttribute('points')); ghost.setAttribute('points', ''); dots.replaceChildren();
        hint.textContent = `Draw the warp line${who}: press, drag, let go.`; makeBtn.hidden = true;
      }
    }
    wrap.appendChild(el); addEventListener('keydown', key, true); draw();
    el.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.button > 0 || e.target.closest('.wd-bar')) return; e.preventDefault(); el.setPointerCapture(e.pointerId); const s0 = rel(e);
      if (how === 'pen') {
        const now = performance.now(), tol = e.pointerType === 'touch' ? 16 : 9;
        if (anc.length >= 2 && now - last.t < 400 && Math.hypot(s0[0] - last.x, s0[1] - last.y) < 8) { last = { t: 0, x: 0, y: 0 }; return finish(); } // a double-click: done
        last = { t: now, x: s0[0], y: s0[1] };
        let j = -1, bd = tol; anc.forEach((a, i) => { const d = Math.hypot(a.s[0] - s0[0], a.s[1] - s0[1]); if (d < bd) { bd = d; j = i; } });
        if (j < 0) { anc.push({ P: SB.view.toProj(e), s: s0 }); j = anc.length - 1; } dragI = j; draw(); return;
      }
      const P = SB.view.toProj(e); free = [P.x, P.y]; scr = [s0]; draw(); });
    el.addEventListener('pointermove', e => { e.stopPropagation(); const s0 = rel(e);
      if (how === 'pen') { if (dragI >= 0) { anc[dragI] = { P: SB.view.toProj(e), s: s0 }; if (Math.hypot(s0[0] - last.x, s0[1] - last.y) > 8) last.t = 0; } else hover = s0; draw(); return; }
      if (!free) return; const lp = scr[scr.length - 1]; if (Math.hypot(s0[0] - lp[0], s0[1] - lp[1]) < 3) return; const P = SB.view.toProj(e); free.push(P.x, P.y); scr.push(s0); draw(); });
    el.addEventListener('pointerleave', () => { hover = null; if (how === 'pen') draw(); });
    el.addEventListener('pointerup', e => { e.stopPropagation();
      if (how === 'pen') { dragI = -1; draw(); return; }
      if (!free) return; const line = free; free = null; let len = 0; for (let i = 2; i < line.length; i += 2) len += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
      if (len < 20 / (SB.view.k ? SB.view.k() : 1)) { scr = []; draw(); return SB.toast('Draw a longer line (press, drag, let go).'); }
      stop(); make('free', line);
    });
    function finish() { if (anc.length < 2) return SB.toast('Put at least 2 points.'); const flat = []; anc.forEach(a => flat.push(a.P.x, a.P.y)); stop(); make('pen', flat); }
    /** The warp from the line (flat [x, y, …] on the stage), behind what it bends so clicking those still picks them. */
    function make(kind, line) {
      const lead = targets[0], L = lead ? tree.listOf(lead) : tree.rootList(), par = lead ? tree.parentOf(lead) : (S.ctx ? tree.find(S.ctx) : null), PI = par ? X.world(par).inverse() : new DOMMatrix();
      const lineP = []; for (let i = 0; i + 1 < line.length; i += 2) { const q = PI.transformPoint(U.pt(line[i], line[i + 1])); lineP.push(q.x, q.y); }
      const at = lead ? targets.filter(x => tree.listOf(x) === L).reduce((m, x) => Math.max(m, L.indexOf(x)), L.indexOf(lead)) + 1 : L.length;
      const name = targets.length === 1 ? `${targets[0].name} line warp` : 'Line warp'; let g;
      if (kind === 'pen') { const pts = []; for (let i = 0; i + 1 < lineP.length; i += 2) pts.push([lineP[i], lineP[i + 1]]); g = buildCustom(pts, [curveThrough(pts)], name, L, at); if (g) { g.line = 'pen'; g.mesh = penMesh(g); } }
      else { const thin = lineP.length > 400 ? lineP.filter((v, i) => Math.floor(i / 2) % Math.ceil(lineP.length / 400) === 0 || i >= lineP.length - 2) : lineP; g = buildCustom(spread(lineP), [thin], name, L, at); if (g) g.line = 'free'; }
      if (!g) return;
      targets.forEach(x => attach(x, g)); SB.commit(); SB.tool.set('select'); tree.select([g.id]);
      SB.toast(`${g.name}: ${g.pts.length} points${targets.length ? `, ${targets.length > 1 ? targets.length + ' layers bend' : targets[0].name + ' bends'} with it` : ''}. Drag the points to bend; Edit line moves it at rest; the box moves and sizes it.`);
    }
  }
  /** A custom warp from a drawing's lines (the frame showing): a pen path gives its anchor points, a brush line points spread
      along it; the lines show as the warp's shape. The drawing is replaced by the warp (undo brings it back). */
  function fromDrawing(o) {
    if (!o || o.type !== 'draw') { SB.toast('Right-click a drawing whose lines should become the warp.'); return null; }
    const fr = o.frames[SB.frames.index(o, tree.localTime(o))] || o.frames[0], strokes = ((fr && fr.strokes) || []).filter(st => !st.er);
    if (!strokes.length) { SB.toast('Draw the warp’s lines first (the Pen or any brush), then use them as a custom warp.'); return null; }
    const par = tree.parentOf(o), toPar = (par ? X.world(par).inverse() : new DOMMatrix()).multiply(X.world(o)), P = (x, y) => { const q = toPar.transformPoint(U.pt(x, y)); return [q.x, q.y]; };
    const bez = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
    const ctrl = [], mesh = [], thin = l => { if (l.length <= 400) return l; const out = [], step = Math.ceil(l.length / 400) * 2; for (let i = 0; i < l.length; i += step) out.push(l[i], l[i + 1]); out.push(l[l.length - 2], l[l.length - 1]); return out; };
    for (const st of strokes) {
      if (st.subs) for (const sub of st.subs) { // a path: a start point, then (control 1, control 2, end) per curve
        const p = sub.p || []; if (p.length < 2) continue; const line = [...P(p[0], p[1])]; ctrl.push(P(p[0], p[1]));
        for (let i = 2; i + 5 < p.length; i += 6) { const x0 = p[i - 2], y0 = p[i - 1]; for (let k = 1; k <= 12; k++) { const t = k / 12; line.push(...P(bez(x0, p[i], p[i + 2], p[i + 4], t), bez(y0, p[i + 1], p[i + 3], p[i + 5], t))); } ctrl.push(P(p[i + 4], p[i + 5])); }
        if (sub.cl) line.push(line[0], line[1]); mesh.push(thin(line));
      }
      else if (st.pts && st.pts.length >= 4) { // a brush line: points spread along it (about one every 60 px, up to 17)
        const q = st.pts, line = [], L = [0];
        for (let i = 0; i + 1 < q.length; i += 2) { line.push(...P(q[i], q[i + 1])); if (i) L.push(L[L.length - 1] + Math.hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1])); }
        mesh.push(thin(line)); const len = L[L.length - 1], n = Math.max(1, Math.min(16, Math.round(len / 60)));
        for (let k = 0; k <= n; k++) { const want = len * k / n; let j = L.findIndex(v => v >= want - 1e-6); if (j < 0) j = L.length - 1; ctrl.push(P(q[j * 2], q[j * 2 + 1])); }
      }
    }
    const L0 = tree.listOf(o), at = L0.indexOf(o); L0.splice(at, 1);
    const g = buildCustom(ctrl, mesh, (o.name || 'Drawing') + ' warp', L0, at); if (!g) { L0.splice(at, 0, o); tree.reindex(); SB.toast('Those lines have no points to use.'); return null; }
    SB.commit(); SB.tool.set('select'); tree.select([g.id]);
    SB.toast(`${g.name}: ${g.pts.length} points from your lines. Attach layers (Attach layers…), then drag the points to bend them; key it to animate. Undo brings the drawing back.`);
    return g;
  }
  SB.bars = SB.bars || {};
  SB.warpBar = o => paintingArea(o) ? paintBar(o) : resting(o) ? restBar(o) : o.mode === 'sphere' ? [h('span.lbl', null, h('b', null, 'Sphere warp')),
    W.popSlider('Turn ↔', Math.round(turnsOf(o, tree.localTime(o))[0]), { min: -89, max: 89, unit: '°', title: 'Turn it left (minus) or right', input: v => { TR.set(o, 'turnX', v); SB.bump(); }, change: () => SB.commit() }),
    W.popSlider('Turn ↕', Math.round(turnsOf(o, tree.localTime(o))[1]), { min: -89, max: 89, unit: '°', title: 'Turn it up (minus) or down', input: v => { TR.set(o, 'turnY', v); SB.bump(); }, change: () => SB.commit() }),
    W.btn(attaching(o) ? 'Attaching… stop' : 'Attach layers…', () => pickLayers(o), { cls: 'sm' + (attaching(o) ? ' primary' : ''), icon: 'link', title: attaching(o) ? 'Click to stop attaching' : 'Click layers to turn them with this sphere (it stays on until you click this again or Done)' }),
    W.btn('Front', () => { TR.setMany(o, { turnX: 0, turnY: 0 }); SB.commit(); }, { cls: 'sm ghost', title: 'Face the front again (a key here when it is keyed)' }),
    W.btn('Paint area', () => setPainting(o, true), { cls: 'sm ghost', icon: 'brush', title: 'Paint where the warp bends and where it doesn’t' }),
    h('span.lbl', null, 'Drag inside it to turn it (Shift: one way only); drag the box’s handles to resize it (Alt: from the middle, Shift: keep its shape).')]
    : [h('span.lbl', null, h('b', null, o.mode === 'custom' ? 'Custom warp' : 'Warp grid')),
    W.popSlider('Soft', Math.round((S.warpSoft ?? 0) * 100), { min: 0, max: 100, unit: '%', title: 'Soft: dragging a point moves the points around it too (0: only that point)', input: v => S.warpSoft = v / 100 }),
    W.btn(attaching(o) ? 'Attaching… stop' : 'Attach layers…', () => pickLayers(o), { cls: 'sm' + (attaching(o) ? ' primary' : ''), icon: 'link', title: attaching(o) ? 'Click to stop attaching' : 'Click layers (or other warps) to bend them with this grid (it stays on until you click this again or Done)' }),
    W.btn('Reset', () => { TR.set(o, 'warp', new Array(N(o) * 2).fill(0)); SB.commit(); }, { cls: 'sm ghost', title: 'Straighten the grid (a key here when it is keyed)' }),
    o.mode === 'custom' ? W.btn('Edit line', () => setResting(o, true), { cls: 'sm ghost', icon: 'edit', title: 'Move the line’s points where they sit at rest (when nothing is bent), add points (double-click) or remove them' })
      : W.btn('Edit grid', () => setResting(o, true), { cls: 'sm ghost', icon: 'edit', title: 'Move the grid’s points where they sit at rest (when nothing is bent): fit the grid around the drawing' }),
    W.btn('Paint area', () => setPainting(o, true), { cls: 'sm ghost', icon: 'brush', title: 'Paint where the warp bends and where it doesn’t' }),
    h('span.vsep'), ...pickedBar(o)];
  /** The bar while a line warp is edited at rest. */
  function restBar(g) {
    const ps = picked(g), n = ps.size;
    if (g.mode !== 'custom') return [h('span.lbl', null, h('b', { style: `color:${REST}` }, 'Editing the grid at rest')),
      W.popSlider('Soft', Math.round((S.warpSoft ?? 0) * 100), { min: 0, max: 100, unit: '%', title: 'Soft: dragging a point moves the points around it too (0: only that point)', input: v => S.warpSoft = v / 100 }),
      h('span.lbl', null, n ? `${n} point${n > 1 ? 's' : ''} picked.` : 'Drag points to reshape the grid where it sits when nothing is bent (fit it around the drawing).'),
      W.btn('Straighten', () => { delete g.rest; SB.commit(); }, { cls: 'sm ghost', title: 'Back to an even, straight grid at rest' }),
      W.btn('Done', () => setResting(g, false), { cls: 'sm primary', title: 'Back to bending the grid' })];
    return [h('span.lbl', null, h('b', { style: `color:${REST}` }, 'Editing the line at rest')),
      W.popSlider('Soft', Math.round((S.warpSoft ?? 0) * 100), { min: 0, max: 100, unit: '%', title: 'Soft: dragging a point moves the points around it too (0: only that point)', input: v => S.warpSoft = v / 100 }),
      h('span.lbl', null, n ? `${n} point${n > 1 ? 's' : ''} picked.` : 'Drag points to move the line where it sits when nothing is bent. Double-click to add a point; pick points to remove them.'),
      ...(n ? [W.btn(n > 1 ? `Remove ${n} points` : 'Remove the point', () => removePts(g, new Set(ps)), { cls: 'sm ghost', icon: 'x' })] : []),
      W.btn('Done', () => setResting(g, false), { cls: 'sm primary', title: 'Back to bending the line' })];
  }
  /** The bar's part for the picked points: how many, all or none, and move them by a number. */
  function pickedBar(g) {
    const ps = picked(g), n = ps.size, all = W.btn('All points', () => setPicked(g, new Set(Array.from({ length: N(g) }, (_, i) => i))), { cls: 'sm ghost', title: 'Pick every point of the grid' });
    if (!n) return [h('span.lbl', null, 'Drag a point. Shift-click or drag a box to pick several; Shift while dragging: only across or up and down.'), all];
    const d = offsets(g, tree.localTime(g)), one = n === 1 ? [...ps][0] : -1;
    const fx = (k, lbl) => one >= 0 ? h('label.lbl', null, lbl + ' ', W.num(U.r1(d[one * 2 + k]), { step: 1, label: lbl, change: v => { const e = d.slice(); e[one * 2 + k] = U.r1(v); TR.set(g, 'warp', e); SB.commit(); } }))
      : h('label.lbl', { title: `Move the ${n} points by this much` }, `Move ${lbl} by `, W.num(0, { step: 1, label: lbl, change: v => { if (v) nudge(g, k ? 0 : v, k ? v : 0); } }));
    const avgW = [...ps].reduce((q, i) => q + softW(g, i), 0) / n;
    const dyn = softOn(g) ? W.popSlider('Dynamic', Math.round(avgW * 100), { min: 0, max: 100, unit: '%', title: 'How free the picked points are in the physics: 100 % swing freely, 0 % pinned', input: v => setSoftW(g, ps, v / 100, false), change: v => setSoftW(g, ps, v / 100, true) }) : null;
    return [h('span.lbl', { title: one >= 0 ? `${ptName(g, one)}: how far it is from the straight grid` : '' }, h('b', null, one >= 0 ? ptName(g, one) : `${n} points`)), fx(0, 'x'), fx(1, 'y'), dyn, all, W.btn('None', () => setPicked(g, new Set()), { cls: 'sm ghost', title: 'Let the picked points go' })].filter(Boolean);
  }
  // panel: a layer that bends with a grid says so, and how much it follows (100 % = all of the bend, 0 % = none)
  SB.inspector.top.push(o => {
    const gs = linksOf(o).map(id => tree.find(id)).filter(g => g && g.type === 'warp'); if (!gs.length) return null; const h = U.h, W = SB.w;
    const sel = g => tree.selected().filter(x => linksOf(x).includes(g.id)), all = () => tree.selected().filter(x => linksOf(x).length).concat(o);
    const set = (v, done) => { all().forEach(x => { if (v >= 100) delete x.warpAmt; else x.warpAmt = v / 100; }); done ? SB.commit() : SB.bump(); };
    const rng = W.range(Math.round((o.warpAmt == null ? 1 : o.warpAmt) * 100), { min: 0, max: 100, label: 'Follows %', input: v => set(v, false), change: v => set(v, true) });
    const row = g => h('div.fxitem', null, h('div.hd', null,
      h('button.linkbtn', { type: 'button', title: 'Select this warp', onclick: () => tree.select([g.id]) }, h('span', { html: SB.icon('warp') }), `Bends with ${g.name}`),
      W.iconBtn('x', `Stop bending with ${g.name}`, () => { sel(g).concat(o).forEach(x => detach(x, g)); SB.commit(); }, 'sm')));
    return SB.fields.section('Warp', [...gs.map(row),
      gs.length > 1 ? h('p.hint', null, 'Its warps bend it one after another, top first.') : null,
      W.row('Follows', rng, W.info(['How much of the warps’ bend this layer follows: 100 % all of it, 50 % half, 0 % none.', 'For depth: give layers further back less (a far mountain 30 %, a near tree 100 %) and one warp moves them like layers at different distances.'], 'Follows'))].filter(Boolean),
      { key: 'warpl', badge: gs.length > 1 ? h('span.badge', null, String(gs.length)) : o.warpAmt != null && o.warpAmt < 1 ? h('span.badge', null, `${Math.round(o.warpAmt * 100)} %`) : null });
  });
  SB.warp = { softAt, softOn, bendOffsets, setSoftW, pinTop, setPainting, paintingArea, painted, weightAt, wmapArr, field, linksOf, hasRest, reachOf, setResting, resting, boxOf, addPoint, removePts, attach, detach, grids, attached, moves, mapFor, toolMap, offsets, pickLayers, canBend, pointList, withPt, ptName, N, fromDrawing, drawLine, chainOf, attaching, linkOf };
})(window.SB);

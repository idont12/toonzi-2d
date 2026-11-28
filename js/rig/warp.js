/* Warp grid (like Moho's Smart Warp): a grid layer you bend point by point; the layers attached to it bend along with it.
   Key the grid at different times (Auto key, or K) or give a controller points with different grid shapes, and every
   attached layer (drawings, shapes, text, pictures, pixel art) morphs with it, without redrawing anything.
     o.cols, o.rows    cells across and down (cols+1 × rows+1 points);  o.w, o.h  its size (in its own space, centered)
     'warp'            the points' offsets [dx0, dy0, dx1, dy1, …] (row by row, in its own space): keyable, and a
                       controller's points can each hold a different grid (it blends between them)
     layer.warp        the id of the grid a layer bends with
   On the stage: select the grid and drag its points (Soft moves the points around too). The grid itself never shows in
   videos or exports. Game engines: an attached layer whose grid moves goes frame by frame (marked yellow).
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
    props: () => [['warp', 'Grid shape']],
    sections: o => [{ title: 'Warp grid', fields: [
      { type: 'note', text: `${attached(o).length ? attached(o).map(x => x.name).join(', ') : 'Nothing'} bends with it.` },
      { type: 'buttons', items: [{ label: 'Attach layers…', icon: 'link', primary: !attached(o).length, run: g => pickLayers(g) }, { label: 'Reset the shape here', run: g => { TR.set(g, 'warp', new Array(N(g) * 2).fill(0)); SB.commit(); } }] },
      { k: 'cols', label: 'Columns', type: 'num', min: 1, max: 12, step: 1, help: 'Cells across. Changing it straightens the grid.', set: (g, v) => resize(g, Math.round(v), g.rows || 3) },
      { k: 'rows', label: 'Rows', type: 'num', min: 1, max: 12, step: 1, set: (g, v) => resize(g, g.cols || 3, Math.round(v)) },
      { k: 'w', label: 'Width', type: 'num', min: 10, max: 8000, step: 1 }, { k: 'h', label: 'Height', type: 'num', min: 10, max: 8000, step: 1, help: 'Size it to cover what bends: parts outside it bend less the further out they are.' },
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
  const moves = o => { const g = o && o.warp && tree.find(o.warp); return !!g && (TR.animated(g, 'warp') || (g.drv || []).length > 0 || offsets(g, 0).some(v => Math.abs(v) > 0.01)); };

  // ---------- the bend: Catmull-Rom across the grid's offsets (smooth, and exactly through each point)
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  function field(g, d) {
    const c = g.cols || 3, r = g.rows || 3, at = (ix, iy, k) => d[(U.clamp(iy, 0, r) * (c + 1) + U.clamp(ix, 0, c)) * 2 + k];
    return (gx, gy) => {
      let fu = (gx + g.w / 2) / g.w * c, fv = (gy + g.h / 2) / g.h * r, fade = 1;
      const ou = fu < 0 ? -fu : fu > c ? fu - c : 0, ov = fv < 0 ? -fv : fv > r ? fv - r : 0; // outside: the edge's offset, fading out over one cell
      if (ou || ov) { fade = Math.max(0, 1 - Math.hypot(ou, ov)); if (!fade) return [0, 0]; fu = U.clamp(fu, 0, c); fv = U.clamp(fv, 0, r); }
      const i = Math.min(c - 1, Math.floor(fu)), j = Math.min(r - 1, Math.floor(fv)), tu = fu - i, tv = fv - j, out = [0, 0];
      for (let k = 0; k < 2; k++) { const row = q => cr(at(i - 1, q, k), at(i, q, k), at(i + 1, q, k), at(i + 2, q, k), tu); out[k] = cr(row(j - 1), row(j), row(j + 1), row(j + 2), tv) * fade; }
      return out;
    };
  }
  /** For the scene: a map (x, y) → [x, y] in o's own space that bends it with its grid at main time T (null: no bend). */
  function mapFor(o, T, Mo, root) {
    const g = o.warp && tree.find(o.warp); if (!g || !tree.inRange(g, T)) return null;
    const d = offsets(g, tree.localTime(g, T)); if (!d.some(v => Math.abs(v) > 1e-3)) return null;
    const f = field(g, d), Gw = X.worldAt(g, T), Gi = Gw.inverse(), Lw = root.inverse().multiply(Mo), Li = Lw.inverse();
    return (x, y) => { const s = Lw.transformPoint(U.pt(x, y)), q = Gi.transformPoint(s), dv = f(q.x, q.y), m = Gw.transformPoint(U.pt(q.x + dv[0], q.y + dv[1])), b = Li.transformPoint(m); return [b.x, b.y]; };
  }
  SB.scene.warper = mapFor;

  // ---------- on the stage: the grid, its points (drag them), and Soft
  const sel = () => { const o = tree.sel(); return o && o.type === 'warp' && tree.inRange(o) && !tree.hidden(o) && !S.playing ? o : null; };
  const ptsNow = g => { const d = offsets(g, tree.localTime(g)), M = X.world(g), out = []; for (let i = 0; i < N(g); i++) { const [x, y] = restPt(g, i), p = M.transformPoint(U.pt(x + d[i * 2], y + d[i * 2 + 1])); out.push(p); } return out; };
  SB.overlays.extra.push(O => {
    const vis = tree.all().filter(g => g.type === 'warp' && !tree.hidden(g) && tree.inRange(g) && (S.showWarp !== false || g === sel())); if (!vis.length || S.exporting) return;
    const c = O.c, dp = O.dpr; c.save();
    for (const g of vis) {
      const on = g === sel(), P = ptsNow(g), cols = g.cols || 3, rows = g.rows || 3, at = (ix, iy) => O.P(P[iy * (cols + 1) + ix].x, P[iy * (cols + 1) + ix].y);
      c.strokeStyle = on ? COL : 'rgba(123,92,255,.35)'; c.lineWidth = (on ? 1.5 : 1) * dp; c.setLineDash(on ? [] : [4 * dp, 4 * dp]);
      for (let iy = 0; iy <= rows; iy++) { c.beginPath(); for (let ix = 0; ix <= cols; ix++) { const [x, y] = at(ix, iy); ix ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      for (let ix = 0; ix <= cols; ix++) { c.beginPath(); for (let iy = 0; iy <= rows; iy++) { const [x, y] = at(ix, iy); iy ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      c.setLineDash([]);
      if (on) for (let i = 0; i < P.length; i++) { const [x, y] = O.P(P[i].x, P[i].y), hot = S.warpHot === i; c.fillStyle = hot ? COL : '#fff'; c.strokeStyle = COL; c.lineWidth = 2 * dp; c.beginPath(); c.arc(x, y, (hot ? 6 : 5) * dp, 0, Math.PI * 2); c.fill(); c.stroke(); }
    }
    c.restore();
  });
  const hit = (g, P, e) => { const k = SB.view.k(), tol = ((e && e.pointerType === 'touch') ? 18 : 10) / k; let best = -1, bd = tol; ptsNow(g).forEach((q, i) => { const d = Math.hypot(q.x - P.x, q.y - P.y); if (d < bd) { bd = d; best = i; } }); return best; };
  if (SB.select) SB.select.pre.push((P, e) => {
    const g = sel(); if (!g || tree.locked(g)) return false; const i = hit(g, P, e); if (i < 0) return false;
    const Minv = X.world(g).inverse(), lt = tree.localTime(g), d0 = offsets(g, lt).slice(), l0 = Minv.transformPoint(U.pt(P.x, P.y)), soft = U.clamp(S.warpSoft ?? 0, 0, 1), R = soft * Math.max(g.w, g.h) * 1.2;
    const [rx, ry] = restPt(g, i), wts = []; for (let j = 0; j < N(g); j++) { if (j === i) { wts.push(1); continue; } if (!R) { wts.push(0); continue; } const [qx, qy] = restPt(g, j), u = Math.hypot(qx - rx, qy - ry) / R; wts.push(u >= 1 ? 0 : (1 - u * u) * (1 - u * u)); }
    S.warpHot = i;
    SB.tool.drag = { kind: 'warpPt', moved: false,
      move(P2) { const l = Minv.transformPoint(U.pt(P2.x, P2.y)), dx = l.x - l0.x, dy = l.y - l0.y, d = d0.slice(); for (let j = 0; j < wts.length; j++) if (wts[j]) { d[j * 2] = U.r1(d0[j * 2] + dx * wts[j]); d[j * 2 + 1] = U.r1(d0[j * 2 + 1] + dy * wts[j]); } TR.set(g, 'warp', d); this.moved = true; SB.bump(); },
      up() { S.warpHot = null; if (this.moved) SB.commit(); else SB.dirty(); }, cancel() { S.warpHot = null; if (this.moved) SB.revert(); } };
    return true;
  });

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
        h('div.sheet-actions', null, h('button.btn.ghost', { type: 'button', onclick: () => fin(null) }, 'Cancel'), h('button.btn.primary', { type: 'button', onclick: () => pick(U.clamp(Math.round(+cols.value || 3), 1, 12), U.clamp(Math.round(+rows.value || 3), 1, 12)) }, 'Make it'))], { onClose: () => fin(null), size: 'sm' });
    });
  }
  /** A new grid: around forO (a layer, or a list of layers: one grid covering them all, every one attached), or in the middle. */
  SB.add.warp = async (forO, size) => {
    const list = (Array.isArray(forO) ? forO : forO ? [forO] : []).filter(canBend); forO = list[0] || null;
    size = size || await askSize(); if (!size) return null;
    const p = S.project, o = tree.make('warp', { name: 'Warp grid', start: 0, dur: p.duration, cols: size.cols, rows: size.rows }); o.warp = new Array(N(o) * 2).fill(0);
    const bb = U.emptyBox(); for (const x of list) { const t = SB.scene.box(x); if (t && t.aabb) { U.growBox(bb, t.aabb.x0, t.aabb.y0); U.growBox(bb, t.aabb.x1, t.aabb.y1); } }
    if (list.length && U.boxOk(bb)) { const pad = 0.08, L0 = tree.listOf(forO), par = tree.parentOf(forO), PI = par ? X.world(par).inverse() : null, c = PI ? PI.transformPoint(U.pt((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2)) : { x: (bb.x0 + bb.x1) / 2, y: (bb.y0 + bb.y1) / 2 }, k = PI ? Math.hypot(PI.a, PI.b) : 1;
      o.x = Math.round(c.x); o.y = Math.round(c.y); o.w = Math.round((bb.x1 - bb.x0) * (1 + pad) * k); o.h = Math.round((bb.y1 - bb.y0) * (1 + pad) * k); void L0; }
    const L = forO ? tree.listOf(forO) : tree.rootList(), last = list.filter(x => tree.listOf(x) === L).reduce((m, x) => Math.max(m, L.indexOf(x)), forO ? L.indexOf(forO) : L.length - 1);
    L.splice(last + 1, 0, o); tree.reindex(); SB.commit(); // behind what it bends, so clicking those still picks them
    if (list.length) { list.forEach(x => attach(x, o)); SB.commit(); } SB.tool.set('select'); tree.select([o.id]); SB.toast(list.length > 1 ? `${list.length} layers bend with the grid: drag its points.` : forO ? `${forO.name} bends with the grid: drag its points.` : 'Drag the grid’s points. Attach layers in the panel (Attach layers…).'); return o;
  };
  SB.bars = SB.bars || {};
  SB.warpBar = o => [h('span.lbl', null, h('b', null, 'Warp grid')),
    W.popSlider('Soft', Math.round((S.warpSoft ?? 0) * 100), { min: 0, max: 100, unit: '%', title: 'Soft: dragging a point moves the points around it too (0: only that point)', input: v => S.warpSoft = v / 100 }),
    W.btn('Attach layers…', () => pickLayers(o), { cls: 'sm', icon: 'link', title: 'Click layers to bend them with this grid' }),
    W.btn('Reset', () => { TR.set(o, 'warp', new Array(N(o) * 2).fill(0)); SB.commit(); }, { cls: 'sm ghost', title: 'Straighten the grid (a key here when it is keyed)' }),
    h('span.lbl', null, 'Drag its points; key them over time, or give a controller points with different shapes.')];
  SB.warp = { attach, detach, grids, attached, moves, mapFor, offsets, pickLayers, canBend };
})(window.SB);

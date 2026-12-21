/* Shape objects: shapes drawn into a drawing (no layer of their own), that stay shapes until you edit their points.
   A shape object is a path part of a drawing frame (a stroke with b: 1) that also carries what made it:
     s.sh = { k: kind, w, h, r: roundness (% of the short side, 0–50), n: points/sides, ir: a star's depth (0.05–0.95),
              m: [a, b, c, d, e, f] (where it sits: shape space → the drawing's space), sig }
   Its outline (s.subs) is made from those (regen). Moving, scaling or turning it (the frame box, dragging it, flipping) moves
   m along with the points (paths.js transformStroke), so it stays a shape. Edit one of its points and it is a plain path
   from then on (sig no longer matches its points). Select it with Edit points (double-click it with Select): small diamonds
   next to it change its roundness and a star's depth, like Illustrator's live corners or PowerPoint's yellow handles; the bar
   changes its kind and number of points. Shape layers (type 'shape') become drawings with one shape object (fromLayer). */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, G = SB.paths, tree = SB.tree;
  const KINDS = { rect: 'Rectangle', ellipse: 'Circle', polygon: 'Polygon', star: 'Star', arrow: 'Arrow', line: 'Line', bubble: 'Speech bubble' };
  const OLD = { round: 'rect', triangle: 'polygon' }; // shape layer kinds → shape object kinds
  const DIAMOND = '#F5A524';

  const sigOf = subs => (subs || []).map(sb => sb.p.length + ':' + Math.round(sb.p.reduce((a, v, i) => a + v * ((i % 7) + 1), 0) * 10)).join('|');
  G.shSig = sigOf;
  /** Is s a shape object still (not edited point by point since)? */
  const is = s => !!(s && s.b && s.sh && s.sh.sig === sigOf(s.subs));
  /** A closed outline through pts (flat x,y list) with each corner rounded by rr (in the shape's units). */
  function roundPoly(pts, rr) {
    const n = pts.length / 2; if (!(rr > 0.01) || n < 3) return G.poly(pts, true);
    const V = i => [pts[((i + n) % n) * 2], pts[((i + n) % n) * 2 + 1]], cut = [];
    for (let i = 0; i < n; i++) {
      const [px, py] = V(i - 1), [vx, vy] = V(i), [nx, ny] = V(i + 1), lp = Math.hypot(px - vx, py - vy) || 1, ln = Math.hypot(nx - vx, ny - vy) || 1, d = Math.min(rr, lp / 2, ln / 2);
      cut.push({ a: [vx + (px - vx) / lp * d, vy + (py - vy) / lp * d], b: [vx + (nx - vx) / ln * d, vy + (ny - vy) / ln * d], v: [vx, vy] });
    }
    const p = [U.r2(cut[0].a[0]), U.r2(cut[0].a[1])], k = 0.55;
    for (let i = 0; i < n; i++) {
      const c = cut[i], nx = cut[(i + 1) % n];
      p.push(U.r2(c.a[0] + (c.v[0] - c.a[0]) * k), U.r2(c.a[1] + (c.v[1] - c.a[1]) * k), U.r2(c.b[0] + (c.v[0] - c.b[0]) * k), U.r2(c.b[1] + (c.v[1] - c.b[1]) * k), U.r2(c.b[0]), U.r2(c.b[1])); // the round corner
      p.push(U.r2(c.b[0]), U.r2(c.b[1]), U.r2(nx.a[0]), U.r2(nx.a[1]), U.r2(nx.a[0]), U.r2(nx.a[1])); // the straight side to the next corner
    }
    return { cl: 1, p };
  }
  const sides = sh => U.clamp(Math.round(sh.n || (sh.k === 'star' ? 5 : 3)), 3, 60);
  const starPts = sh => { const n = sides(sh), ir = U.clamp(sh.ir ?? (n === 5 ? 0.45 : U.clamp(0.62 - 0.3 / n, 0.35, 0.6)), 0.05, 0.95), a = []; for (let i = 0; i < 2 * n; i++) { const t = -Math.PI / 2 + i * Math.PI / n, r = i % 2 ? ir : 1; a.push(Math.cos(t) * r, Math.sin(t) * r); } return G.fitBox(a, sh.w, sh.h); };
  const cornerPts = sh => sh.k === 'polygon' ? G.polygon(Math.max(1, sh.w), Math.max(1, sh.h), sides(sh)) : sh.k === 'star' ? starPts(sh) : sh.k === 'arrow' ? G.arrow(sh.w, sh.h) : null;
  const rrOf = sh => Math.min(Math.abs(sh.w), Math.abs(sh.h)) * U.clamp(sh.r || 0, 0, 50) / 100;
  /** The outline in shape space (centered on 0, 0). */
  function outline(sh) {
    const w = Math.max(1, sh.w), h = Math.max(1, sh.h), x = -w / 2, y = -h / 2, rr = rrOf(sh);
    switch (sh.k) {
      case 'rect': return [rr > 0.01 ? G.roundRect(x, y, w, h, rr) : G.poly([x, y, x + w, y, x + w, y + h, x, y + h], true)];
      case 'ellipse': return [G.ellipse(0, 0, w / 2, h / 2)];
      case 'polygon': case 'star': case 'arrow': return [roundPoly(cornerPts(sh), rr)];
      case 'line': return [G.poly([x, 0, w / 2, 0], false)];
      case 'bubble': return G.shape('bubble', w, h);
    }
    return [G.poly([x, y, x + w, y, x + w, y + h, x, y + h], true)];
  }
  const mat = sh => new DOMMatrix(sh.m || [1, 0, 0, 1, 0, 0]);
  /** Remake s's outline from its shape settings. */
  function regen(s) {
    const M = mat(s.sh), tp = p => { const o = []; for (let i = 0; i + 1 < p.length; i += 2) { const q = M.transformPoint(U.pt(p[i], p[i + 1])); o.push(U.r2(q.x), U.r2(q.y)); } return o; };
    s.subs = outline(s.sh).map(sb => { const n = { p: tp(sb.p) }; if (sb.cl) n.cl = sb.cl; return n; });
    s.sh.sig = sigOf(s.subs); G.touch(s); return s;
  }
  /** A new shape object: kind k, w × h, placed by matrix M (shape space → drawing space), with a fill (or a line's color and width). */
  function make(k, w, h, M, look = {}) {
    const line = k === 'line', sh = { k, w: U.r1(w), h: U.r1(h), r: look.r ?? 0, m: M ? [M.a, M.b, M.c, M.d, M.e, M.f].map(v => U.r3(v)) : [1, 0, 0, 1, 0, 0] };
    if (k === 'polygon' || k === 'star') sh.n = look.n || (k === 'star' ? 5 : 3);
    const s = { b: 1, subs: [], c: look.stroke || (line ? look.fill : '#24213F'), s: line ? (look.strokeW || 8) : (look.strokeW || 0), lj: 'round', sh };
    if (!line && look.fill !== null) s.fc = look.fill || '#7B5CFF';
    return regen(s);
  }
  /** After a stroke moved by M (paths.js transformStroke, the frame box, or a drag): its shape moves along. Scaling changes its
      width and height (so round corners stay round and a star keeps its points), turning and flipping turn it; then it is remade. */
  function moved(s, M) {
    if (!s.sh) return; const n = M.multiply(mat(s.sh)), sx = Math.hypot(n.a, n.b) || 1, det = n.a * n.d - n.b * n.c, sy = det / sx;
    const ang = Math.atan2(n.b, n.a) * 180 / Math.PI, R = new DOMMatrix().translate(n.e, n.f).rotate(ang).scale(1, sy < 0 ? -1 : 1);
    const sh = s.sh = Object.assign({}, s.sh, { m: [R.a, R.b, R.c, R.d, R.e, R.f].map(v => U.r3(v)) });
    if (Math.abs(sx - 1) > 1e-6 || Math.abs(Math.abs(sy) - 1) > 1e-6) { sh.w = U.r1(Math.max(1, sh.w * sx)); if (sh.k !== 'line') sh.h = U.r1(Math.max(1, sh.h * Math.abs(sy))); }
    regen(s);
  }

  // ---------- a shape layer becomes a drawing with a shape object (each frame its own, from frames.js shp)
  const SHAPE_PROPS = ['w', 'h', 'radius', 'fill', 'stroke', 'strokeW'];
  /** Can shape layer o become a drawing? Not while its size, corners or colors are animated (those keys need a layer). */
  const convertible = o => o && o.type === 'shape' && !SHAPE_PROPS.some(id => SB.tracks.animated(o, id));
  function fromLayer(o) {
    if (!convertible(o)) return false;
    const pick = v => ({ shape: v.shape, w: v.w, h: v.h, radius: v.radius, sides: v.sides, fill: v.fill, fillOn: v.fillOn, stroke: v.stroke, strokeW: v.strokeW });
    const now = pick(o), src = o.frames && o.frames.length ? o.frames : [{ strokes: [] }];
    o.frames = src.map((fr, i) => {
      const v = Object.assign({}, now, i !== o._sfi && fr.shp ? fr.shp : null), k = OLD[v.shape] || v.shape || 'rect';
      const s = make(KINDS[k] ? k : 'rect', v.w || 100, v.h || 100, null, { r: v.shape === 'round' ? (v.radius ?? 18) : 0, n: v.sides, fill: v.fillOn === false ? null : v.fill, stroke: v.stroke, strokeW: v.strokeW });
      if (k === 'line') { s.c = v.stroke || v.fill; s.s = Math.max(1, v.strokeW || 6); delete s.fc; }
      const f = Object.assign({}, fr, { strokes: [s].concat(fr.strokes || []) }); delete f.shp; return f;
    });
    ['shape', 'w', 'h', 'radius', 'sides', 'fill', 'fillOn', 'stroke', 'strokeW', 'pxArt', '_sfi'].forEach(k => delete o[k]);
    o.type = 'draw'; if (!o.play) o.play = 'library'; return true;
  }
  /** Every shape layer that can become a drawing does (all screens and the Library). Returns how many. */
  function migrateAll() {
    let n = 0; const walk = l => { for (const o of l || []) { if (fromLayer(o)) n++; if (o.children) walk(o.children); } };
    SB.screens.sync(); SB.screens.list().forEach(sc => walk(sc.id === S.scr ? S.objects : sc.objects)); (S.doc.rigs || []).forEach(e => walk(e.objects));
    if (n) tree.reindex(); return n;
  }
  // shapes made by anything (examples, templates, older code) become drawings at the next undo step
  SB.beforeCommit.push(() => { let n = 0; (function w(l) { for (const o of l) { if (o.type === 'shape' && fromLayer(o)) n++; if (o.children) w(o.children); } })(S.objects); if (n) tree.reindex(); });

  // ---------- diamonds: roundness and a star's depth, dragged on the stage
  /** The diamonds of shape object s, in shape space: [{ id, at: [x, y], set(lx, ly) }]. */
  function handles(s) {
    const sh = s.sh, w = Math.max(1, sh.w), h = Math.max(1, sh.h), short = Math.min(w, h), rr = rrOf(sh), out = [];
    const setR = d => { sh.r = U.r1(U.clamp(d / short * 100, 0, 50)); };
    if (sh.k === 'rect') out.push({ id: 'r', tip: 'Roundness', at: [-w / 2 + Math.max(rr, short * 0.06), -h / 2], set: lx => setR(lx + w / 2) }); // on the top side, as far in from the corner as it is round
    const P = cornerPts(sh);
    if (P) { // the first corner (the top), pulled toward the middle by the roundness
      const vx = P[0], vy = P[1], L = Math.hypot(vx, vy) || 1, ux = -vx / L, uy = -vy / L, d = Math.max(rr, short * 0.06);
      out.push({ id: 'r', tip: 'Roundness', at: [vx + ux * d, vy + uy * d], set: (lx, ly) => setR(Math.max(0, (lx - vx) * ux + (ly - vy) * uy)) });
    }
    if (sh.k === 'star' && P) { // a star's first inner corner: closer to the middle = deeper points
      const ix = P[2], iy = P[3], L = Math.hypot(ix, iy) || 1, ir0 = U.clamp(sh.ir ?? (sides(sh) === 5 ? 0.45 : U.clamp(0.62 - 0.3 / sides(sh), 0.35, 0.6)), 0.05, 0.95);
      out.push({ id: 'ir', tip: 'Depth of the points', at: [ix, iy], set: (lx, ly) => { const along = (lx * ix + ly * iy) / L; sh.ir = U.r2(U.clamp(ir0 * along / L, 0.05, 0.95)); } });
    }
    return out;
  }
  /** The drawing and its selected shape objects on the frame shown (Edit points), or null. */
  function picked() {
    if (S.tool !== 'points' || S.playing || S.selPts.length) return null; const o = tree.sel(); if (!o || o.type !== 'draw' || tree.locked(o)) return null;
    const fr = SB.frames.current(o); if (!fr) return null; const list = fr.strokes.filter(s => S.selStrokes.has(s) && is(s)); if (!list.length) return null;
    return { o, fr, list, sp: SB.tool.space(o) };
  }
  const stageOf = (t, s, at) => { const q = t.sp.M.multiply(mat(s.sh)).transformPoint(U.pt(at[0], at[1])); return { x: q.x, y: q.y }; };
  function overlay(O) {
    const t = picked(); if (!t) return; const c = O.c, d = O.dpr, r = (matchMedia('(pointer:coarse)').matches ? 8 : 6) * d; c.save();
    for (const s of t.list) for (const hd of handles(s)) {
      const [x, y] = O.P(...Object.values(stageOf(t, s, hd.at)));
      c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); c.fillStyle = DIAMOND; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5 * d; c.stroke();
    }
    c.restore();
  }
  /** For Edit points' down: a diamond under P starts its drag. Returns true when it took the click. */
  function down(P, e) {
    const t = picked(); if (!t) return false; const tol = ((e && e.pointerType === 'touch') ? 18 : 10) / SB.view.k();
    for (const s of t.list) for (const hd of handles(s)) {
      const q = stageOf(t, s, hd.at); if (Math.hypot(P.x - q.x, P.y - q.y) > tol) continue;
      const before = U.deep(s.sh), inv = t.sp.M.multiply(mat(s.sh)).inverse();
      SB.tool.drag = { kind: 'liveshape', moved: false,
        move(P1) { const l = inv.transformPoint(U.pt(P1.x, P1.y)); const h = handles(s).find(x => x.id === hd.id); if (!h) return; h.set(l.x, l.y); regen(s); SB.raster.refreshFills(t.fr, new Set([s]), true); this.moved = true; SB.bump(); SB.invalidate('ctxbar'); },
        up() { if (this.moved) { SB.raster.refreshFills(t.fr, new Set([s]), false); SB.commit(); } },
        cancel() { s.sh = before; regen(s); SB.bump(); } };
      return true;
    }
    return false;
  }
  function cursor(P) { const t = picked(); if (!t) return null; const tol = 10 / SB.view.k(); for (const s of t.list) for (const hd of handles(s)) { const q = stageOf(t, s, hd.at); if (Math.hypot(P.x - q.x, P.y - q.y) < tol) return 'pointer'; } return null; }
  /** The Edit points bar, with one shape object selected: its kind, points, roundness and depth, and "Make it a path". */
  function bar() {
    const t = picked(); if (!t || t.list.length !== 1) return []; const s = t.list[0], sh = s.sh, W = SB.w, h = U.h;
    const set = fn => { fn(sh); regen(s); SB.raster.refreshFills(t.fr, new Set([s]), false); SB.commit(); SB.invalidate('ctxbar'); };
    return [h('span.lbl', null, h('b', null, KINDS[sh.k] || 'Shape')),
      W.select(sh.k, Object.entries(KINDS).filter(([k]) => k !== 'bubble' || sh.k === 'bubble'), v => set(x => { x.k = v; if ((v === 'polygon' || v === 'star') && !x.n) x.n = v === 'star' ? 5 : 3; if (v === 'line') { s.c = s.fc || s.c; s.s = Math.max(4, s.s || 8); delete s.fc; } else if (!s.fc && sh.k === 'line') { s.fc = s.c; s.s = 0; } }), 'Kind of shape'),
      sh.k === 'polygon' || sh.k === 'star' ? W.num(sides(sh), { min: 3, max: 60, step: 1, label: sh.k === 'star' ? 'Points' : 'Corners', change: v => set(x => { x.n = U.clamp(Math.round(v), 3, 60); }) }) : null,
      sh.k !== 'ellipse' && sh.k !== 'line' && sh.k !== 'bubble' ? W.popSlider('Round', sh.r || 0, { min: 0, max: 50, step: 1, unit: '%', title: 'Roundness of its corners (or drag the orange diamond)', input: v => { sh.r = v; regen(s); SB.bump(); }, change: () => { SB.raster.refreshFills(t.fr, new Set([s]), false); SB.commit(); } }) : null,
      sh.k === 'star' ? W.popSlider('Depth', Math.round((1 - (sh.ir ?? 0.45)) * 100), { min: 5, max: 95, step: 1, unit: '%', title: 'How deep its points go (or drag the inner diamond)', input: v => { sh.ir = U.r2(1 - v / 100); regen(s); SB.bump(); }, change: () => SB.commit() }) : null,
      W.btn('Make it a path', () => { delete s.sh; SB.commit(); SB.invalidate('ctxbar'); SB.toast('It is a plain path now: move its points freely.'); }, { cls: 'sm ghost', title: 'Stop it being a shape: edit it point by point' }), h('span.vsep')].filter(Boolean);
  }

  SB.liveShape = { KINDS, OLD, is, make, regen, moved, handles, overlay, down, cursor, bar, fromLayer, convertible, migrateAll, outline };
})(window.SB);

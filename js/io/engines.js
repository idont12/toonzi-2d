/* What Unity and Godot exports share: the chosen screens sampled frame by frame into one scene.
   Every screen becomes one animation (clip) of the same character, so layers are matched across
   screens by their link (o.link: kept when a screen is duplicated or a saved rig is placed, see
   rigs library in js/rig/library.js), or by their id.

   SB.engines.collect(screens, { fps, prog, morphSteps, flat }) → G:   (morphSteps: in-between pictures per morph, js/io/bake.js;
     flat: every screen as a flipbook, one picture of the whole screen a frame, no rig, controllers or colliders)
     nodes   [{ key, name, kind, parent, o, … }] in tree order (front first), kinds:
               group   a group of layers
               layer   a picture layer: pics (one per drawing frame), mask { mode, visible } when it masks
                       its group, skin (bends with bones) or follow (joint key it rides on)
               rig     the rig;  joint  one bone (or one joint of a segmented bone), parent = joint or rig
               ctrl    a controller (an empty object in the engine)
               particles  a particles layer: ps = its settings (js/model/types/particles.js); the engine makes its own particle node
     clips   [{ name, n, dur, tracks: Map key → { W: [DOMMatrix stage px], a: [alpha], fi: [frame], on: [bool], em: [bool] (particles: Emitting) } }]
     order   leaf keys front to back;  warnings  Set of things that can't be carried
     baked   names of layers drawn frame by frame (opt.bakeFx: effects the engine can't do; opt.pixelFrames: a
             pixel art screen as one picture a frame, nd.pixel = keep its pixels sharp). They work, but a picture
             a frame is heavier and can't be changed in the engine, so the export marks them in yellow.
     still   names of layers whose still looks (an outline, shadow, glow… that doesn't change, opt.stillFx) are drawn
             into their sprite once: the layer keeps its bones, controllers and keys (nd.still: those effects).
     shaded  names of layers whose effects a shader does (opt.shaderFx: Change color, Black & white, Rainbow that change):
             nd.fx, and per frame track.fx = { tc, ta, tm, gray, hue }; the layer keeps its bones, controllers and keys.
     clip.pose (a controller's grid): also restW, rightW, downW (the controller at the middle, right and bottom spots), ri.
   Writers turn world matrices into local ones under whatever parent they choose. */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, B = SB.bake, tree = SB.tree, X = SB.xf;
  const keyOf = o => o.link || o.id;

  // animated lines baked as a loop of pictures: frame number LINE_BASE + drawing frame × 100 + step (opt.lineFrames steps at LRATE a second)
  const LINE_BASE = 1e9, LRATE = 12;
  const lineOf = f => f >= LINE_BASE ? { base: Math.floor((f - LINE_BASE) / 100), j: (f - LINE_BASE) % 100 } : null;
  /** A layer's drawing frame f as a picture in its own space (x0, y0: where its top-left sits; k: pixels per unit). */
  function raster(info, f) {
    const o = info.o, v = info.v, mo = info.morph && info.morph.fi === f ? info.morph : null, ln = mo ? null : lineOf(f), fr = mo ? { strokes: mo.strokes, noBase: !!mo.noBase } : o.frames[ln ? ln.base : f] || o.frames[0] || { strokes: [] }, def = SB.types.get(o.type);
    const b = mo ? SB.paths.bounds(mo.strokes) : SB.scene.bounds(v, info.lt, ln ? ln.base : f); if (!b || !isFinite(b.x0)) return null;
    // the box leaves outlines out (half a stroke past the edge, more at sharp corners): drawn with room around, then cut to what's drawn
    const sw = Math.max(+v.strokeW || 0, v.outline ? (v.fontSize || 40) * (v.outlineW ?? 14) / 100 : 0, ...(fr.strokes || []).map(q => +q.s || 0)), pad = (ln ? 8 : 2) + Math.ceil(2 * sw), x0 = Math.floor(b.x0 - pad), y0 = Math.floor(b.y0 - pad), w = Math.ceil(b.x1 + pad) - x0, h = Math.ceil(b.y1 + pad) - y0;
    const k = Math.min(2, 2048 / Math.max(w, h)), cv = U.h('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }), c = cv.getContext('2d', { willReadFrequently: true });
    c.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); const st = SB.fx.state(v, info.lt, SB.tracks.transform(o, info.lt), { noFx: true });
    if (def.draw) def.draw.call(def, c, v, fr, st, {}); SB.strokes.draw(c, fr.strokes, ln ? { T: ln.j / LRATE * (v.lnSp ?? 1), amt: v.lnAmt ?? 1 } : {});
    const label = mo ? mo.label : ln ? `${ln.base + 1} line ${ln.j + 1}` : null, cut = sw > 0 && !ln ? cropped(cv, k, x0, y0, 1) : null;
    if (cut) { delete cut.hash; return Object.assign(cut, { f, label }); }
    return { cv, x0, y0, w: cv.width / k, h: cv.height / k, k, f, label };
  }
  const dataBytes = url => { const b = atob(url.split(',')[1]), out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; };
  const png = pic => pic.bytes || (pic.bytes = dataBytes(pic.cv.toDataURL('image/png')));

  // ---------- frame by frame: a layer with effects, or a whole pixel art screen, as one picture per frame
  const BAKE_BASE = 2e9, PIXEL_KEY = 'toonzi-pixel-art', FLAT_KEY = 'toonzi-frames';
  /** Effects on o that the game engines can't do (they are drawn into the pictures when baked). */
  const warpMoves = o => !!(o.type !== 'warp' && o.warp && SB.warp && SB.warp.moves(o));
  const fxBad = (o, t = 'game', live = false) => o.type === 'adjust' ? [] : (o.effects || []).filter(e => { const d = SB.effects.get(e.type); return e.on !== false && d && SB.targets && !SB.targets.fxOk(t, d); }).map(e => SB.effects.get(e.type).label).concat(!live && warpMoves(o) ? ['Warp grid'] : []); // bending with a warp: frame by frame (live: a mesh that bends, see warpMesh)
  /** Still looks: effects that never change (Looks, not keyed), drawn into the layer's own picture (opt.stillFx). */
  const STILL_NO = ['duplicate']; // a grid of copies sits in the parent's space: not one sprite
  const varies = (o, e) => Object.keys(o.tracks || {}).some(k => k.startsWith('fx:' + e.id + ':') && k !== 'fx:' + e.id + ':on' && new Set(o.tracks[k].map(q => JSON.stringify(q.v))).size > 1)
    || ((o.tracks || {})['fx:' + e.id + ':on'] || []).some(q => q.v === false);
  /** Can o's effects the engine can't do all go onto its sprite? (a layer, not a group or mask; every one a still look) */
  const fxStill = (o, t = 'game', live = false) => {
    if (o.type === 'group' || o.type === 'particles' || o.isMask || o.type === 'video' || o.type === 'audio' || (!live && warpMoves(o))) return false;
    const bad = (o.effects || []).filter(e => { const d = SB.effects.get(e.type); return e.on !== false && d && SB.targets && !SB.targets.fxOk(t, d); });
    return bad.length > 0 && bad.every(e => { const d = SB.effects.get(e.type); return d.cat === 'static' && !STILL_NO.includes(d.id) && !(d.moves && d.moves(e)) && !varies(o, e); });
  };
  /** Effects the engines can draw with a small shader on the layer's own sprite (Unity, Godot), so the layer keeps its bones,
      controllers and keys: Change color (one), Black & white, Rainbow. */
  const SHADER_FX = ['recolor', 'grayscale', 'rainbow'];
  const badFx = (o, t) => (o.effects || []).filter(e => { const d = SB.effects.get(e.type); return e.on !== false && d && SB.targets && !SB.targets.fxOk(t, d); });
  /** o's effects as a shader (opt.shaderFx): when every effect the engine can't do is one of SHADER_FX (once each) and one of
      them changes over time (still ones go onto the sprite once instead). Returns their labels, or null. */
  const fxShader = (o, t = 'game', live = false) => {
    if (o.type === 'group' || o.type === 'particles' || o.isMask || o.type === 'video' || o.type === 'audio' || (!live && warpMoves(o)) || (SB.text && SB.text.keyed(o))) return null;
    const bad = badFx(o, t); if (!bad.length || !bad.every(e => SHADER_FX.includes(e.type)) || SHADER_FX.some(k => bad.filter(e => e.type === k).length > 1)) return null;
    if (fxStill(o, t, live)) return null; return bad.map(e => SB.effects.get(e.type).label);
  };
  /** What the shader needs at one frame, from the layer's render state: Change color (color, amount, mode 0 fill / 1 tint / 2 multiply), gray, hue (degrees). */
  const fxVals = st => { const t = (st.tints || [])[0], hm = (st.filters || []).map(x => /^hue-rotate\((-?[\d.]+)deg\)/.exec(x)).find(Boolean);
    return { tc: t ? t.color : null, ta: t ? U.clamp(t.amt, 0, 1) : 0, tm: t ? ({ fill: 0, tint: 1, multiply: 2 })[t.mode] ?? 0 : null, gray: (st.filters || []).some(x => /^grayscale\(/.test(x)) ? 1 : 0, hue: hm ? +hm[1] : 0 }; };
  const hashOf = (d) => { let a = 2166136261, b = 0; for (let i = 0; i < d.length; i += 4) { a = Math.imul(a ^ (d[i] | d[i + 1] << 8 | d[i + 2] << 16 | d[i + 3] << 24), 16777619); b = (b + a) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
  const work = U.h('canvas', { width: 2, height: 2 });
  /** What a canvas holds, cut to what's drawn: a picture { cv, x0, y0, w, h, k } in stage units (ox, oy: where the canvas' corner sits), or null. */
  function cropped(cv, k, ox, oy, margin = 0) {
    const W = cv.width, H = cv.height, d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) { const r = y * W * 4; for (let x = 0; x < W; x++) if (d[r + x * 4 + 3] > 2) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } }
    if (x1 < 0) return null; if (margin) { x0 = Math.max(0, x0 - margin); y0 = Math.max(0, y0 - margin); x1 = Math.min(W - 1, x1 + margin); y1 = Math.min(H - 1, y1 + margin); } // a clear pixel around: no smeared edges when scaled
    const w = x1 - x0 + 1, h = y1 - y0 + 1, out = U.h('canvas', { width: w, height: h }), c = out.getContext('2d', { willReadFrequently: true });
    c.drawImage(cv, x0, y0, w, h, 0, 0, w, h);
    return { cv: out, x0: ox + x0 / k, y0: oy + y0 / k, w: w / k, h: h / k, k, hash: hashOf(c.getImageData(0, 0, w, h).data) + ':' + x0 + ',' + y0 };
  }
  /** Add a frame's picture to a node (the same picture again is reused): its frame number. */
  function keep(nd, pic) {
    nd.bh = nd.bh || new Map(); if (nd.bh.has(pic.hash)) return nd.bh.get(pic.hash);
    const f = BAKE_BASE + nd.pics.length; pic.f = f; pic.label = 'frame ' + (nd.pics.length + 1); nd.pics.push(pic); nd.bh.set(pic.hash, f); return f;
  }
  /** A layer's picture with its still looks drawn in (outline, shadow, glow…), in its own space like raster(). */
  function rasterStill(info, f) {
    const base = raster(info, f); if (!base) return null;
    const o = info.o, v = info.v, looks = (v.effects || []).filter(e => { const d = SB.effects.get(e.type); return e.on !== false && d && d.cat === 'static' && !STILL_NO.includes(d.id) && !(d.moves && d.moves(e)); });
    if (!looks.length) return base;
    const pad = Math.ceil(Math.max(base.w, base.h) * 0.25 + 80), k = Math.min(base.k, 4096 / (Math.max(base.w, base.h) + 2 * pad)), W = Math.max(1, Math.round((base.w + 2 * pad) * k)), H = Math.max(1, Math.round((base.h + 2 * pad) * k));
    const src = U.h('canvas', { width: W, height: H }), sc = src.getContext('2d'); sc.imageSmoothingEnabled = true; sc.drawImage(base.cv, pad * k, pad * k, base.w * k, base.h * k);
    const st = SB.fx.state(Object.assign({}, v, { effects: looks }), info.lt, SB.tracks.transform(o, info.lt), { sc: k }); st.opacity = 1; st.blend = 'normal';
    const out = U.h('canvas', { width: W, height: H }), oc = out.getContext('2d', { willReadFrequently: true });
    SB.scene.composite(oc, src, st, k, st.glowColor || '#FFD84D', false);
    const pic = cropped(out, k, base.x0 - pad, base.y0 - pad); if (!pic) return base;
    delete pic.hash; pic.f = f; pic.label = base.label; return pic;
  }
  /** One layer (with its effects, its children for a group) at time T, drawn where it sits on the stage (info from B.walk).
      pm: its parent's matrix, pt: the parent's clock. Only the part of the stage around it is drawn (effects cost by area). */
  function bakeLayer(o, T, pm, pt, info) {
    const pr = S.project, k = Math.min(2, 2048 / Math.max(pr.w, pr.h)), m = 0.5;
    let x0 = -pr.w * m, y0 = -pr.h * m, x1 = pr.w * (1 + m), y1 = pr.h * (1 + m);
    const b = info && !(o.effects || []).some(e => e.type === 'duplicate') ? SB.scene.bounds(info.v, info.lt, info.fi) : null;
    if (b && isFinite(b.x0) && info.M) {
      const P = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => info.M.transformPoint(new DOMPoint(x, y)));
      let ax = Math.min(...P.map(q => q.x)), ay = Math.min(...P.map(q => q.y)), bx = Math.max(...P.map(q => q.x)), by = Math.max(...P.map(q => q.y)); const pad = 0.3 * Math.max(bx - ax, by - ay) + 100;
      x0 = Math.max(x0, ax - pad); y0 = Math.max(y0, ay - pad); x1 = Math.min(x1, bx + pad); y1 = Math.min(y1, by + pad); if (x1 <= x0 || y1 <= y0) return null;
    }
    const W = Math.max(1, Math.ceil((x1 - x0) * k)), H = Math.max(1, Math.ceil((y1 - y0) * k));
    if (work.width !== W || work.height !== H) { work.width = W; work.height = H; }
    const c = work.getContext('2d', { willReadFrequently: true }); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H);
    const root = new DOMMatrix([k, 0, 0, k, -x0 * k, -y0 * k]); SB.stamp++;
    SB.scene.renderList(c, [o], pt, root.multiply(pm || new DOMMatrix()), { T, root }, k, 0);
    return cropped(work, k, x0, y0);
  }
  /** The whole pixel art screen at time T, at its pixel size (no background). */
  function bakePixels(T) {
    const pr = S.project, z = SB.pixel.size(), k = z.w / pr.w; if (work.width !== z.w || work.height !== z.h) { work.width = z.w; work.height = z.h; }
    const c = work.getContext('2d', { willReadFrequently: true }); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, z.w, z.h);
    SB.scene.render(c, T, k, { noBg: true }); return cropped(work, k, 0, 0);
  }
  /** The whole screen at time T (no background), k pixels per stage pixel, cut to what's drawn (opt.flat: a flipbook). */
  function bakeScreen(T, k) {
    const pr = S.project, W = Math.max(1, Math.round(pr.w * k)), H = Math.max(1, Math.round(pr.h * k)); if (work.width !== W || work.height !== H) { work.width = W; work.height = H; }
    const c = work.getContext('2d', { willReadFrequently: true }); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H);
    SB.scene.render(c, T, k, { noBg: true }); return cropped(work, k, 0, 0);
  }

  async function collect(screens, opt) {
    const fps = opt.fps, nodes = [], byKey = new Map(), clips = [], warnings = new Set(), names = new Map(), baked = new Set(), stilled = new Set(), shaded = new Set(), warped = new Set();
    const PH = SB.physics, physics = opt.physics === 'engine' && PH && !opt.flat ? { gravity: 1800, edges: 'none', w: screens[0].proj.w, h: screens[0].proj.h, keys: new Set(), notes: new Set() } : null; // the engine's own physics (opt.physics 'engine')
    /** A drawing with animated lines (opt.lineFrames): its frame fi at lt is one of a loop of pictures. */
    const lineFi = (o, fi, lt) => (o.expLine ?? opt.lineFrames) > 0 && o.type === 'draw' && fi < B.MORPH_BASE && SB.lineMotion && SB.lineMotion(o) ? LINE_BASE + fi * 100 + Math.floor(lt * LRATE + 1e-4) % (o.expLine ?? opt.lineFrames) : fi;
    const unique = (nm, kind) => { const base = (nm || kind).replace(/[\/\\:."]/g, ' ').trim() || kind; let n = base, i = 2; const used = names.get(kind) || new Set(); names.set(kind, used); while (used.has(n)) n = `${base} ${i++}`; used.add(n); return n; };
    const add = (key, props) => { let nd = byKey.get(key); if (!nd) { nd = Object.assign({ key }, props); nd.name = unique(nd.name, nd.kind === 'joint' ? 'bone' : 'node'); byKey.set(key, nd); nodes.push(nd); } return nd; };
    // one animation per screen, or per action when a rig in it has actions (js/rig/actions.js)
    SB.screens.sync(); const jobs = [], used = new Set();
    for (const s of screens) { const vs = SB.actions ? SB.actions.variants(s.objects, s.proj) : []; if (!vs.length) jobs.push({ s, name: s.name, dur: s.proj.duration }); else vs.forEach(v => jobs.push({ s, name: v.act.name, dur: v.dur, rigId: v.rigId, actId: v.act.id })); }
    jobs.forEach(j => { let nm = j.name; if (used.has(nm)) nm = `${j.name} (${j.s.name})`; let k = 2; while (used.has(nm)) nm = `${j.name} ${k++}`; used.add(nm); j.name = nm; });
    // controllers that drive something: a grid of poses (the controller at each spot of its box or line), so the
    // game engines can show in their editor what moving the controller does (Unity and Godot preview scripts)
    if (opt.poses !== false && !opt.flat) { const posed = new Set(); for (const s of screens) { const all = tree.all(s.objects || []);
      for (const c of all) { if (c.type !== 'null' || posed.has(keyOf(c))) continue; const links = all.flatMap(o => (o.drv || []).filter(l => l.ctrl === c.id)); if (!links.length) continue;
        const mo = c.ctype === 'custom' && c.lock ? c.lock : c.ctype || 'xy'; if (mo === 'free') continue; posed.add(keyOf(c));
        const nx = mo === 'y' ? 1 : 9, ny = mo === 'x' ? 1 : 9, rw = c.rw ?? c.range ?? 100, rh = c.rh ?? c.range ?? 100;
        jobs.push({ s, name: `${c.name} poses`, dur: nx * ny / fps, pose: { ctrlId: c.id, key: keyOf(c), mode: mo, nx, ny, rw, rh, circle: c.ctype === 'custom' && c.cshape === 'circle',
          add: links.every(l => (l.space || 'global') === 'local'),
          // per driven layer: its changes add on top of its animation (local links) / it jumps between points (Snap)
          addIds: all.filter(o => (o.drv || []).some(l => l.ctrl === c.id && (l.space || 'global') === 'local')).map(o => o.id),
          snapIds: all.filter(o => (o.drv || []).some(l => l.ctrl === c.id && l.blend === 'hold')).map(o => o.id) } }); } } } // add: its changes go on top of the animation (js/rig/controls.js), not instead of it
    const total = jobs.reduce((a, j) => a + Math.max(1, Math.round(j.dur * fps)), 0); let done = 0;
    for (const job of jobs) {
      const s = job.s, label = job.name, n = Math.max(1, Math.round(job.dur * fps)), clip = { name: job.name, n, dur: n / fps, w: s.proj.w, h: s.proj.h, tracks: new Map(), screen: s.id, action: job.actId || null, pose: job.pose || null }; clips.push(clip);
      await SB.exporter.onScreen(s, () => SB.actions && job.rigId ? SB.actions.during(job.rigId, job.actId, body) : body());
      async function body() {
        // keys for this screen: a link used twice (a pasted copy) falls back to the layer's id
        const kmap = new Map(), seen = new Set(); for (const o of tree.all()) { let k = keyOf(o); if (seen.has(k)) k = o.id; seen.add(k); kmap.set(o.id, k); }
        const K = o => kmap.get(o.id), rigs = SB.rig ? SB.rig.rigs() : [], ctrls = tree.all().filter(o => o.type === 'null');
        const track = key => { let t = clip.tracks.get(key); if (!t) clip.tracks.set(key, t = { W: [], a: [], fi: [], on: [] }); return t; };
        let prev = null; // the leaf drawn just before, to slot layers new in this screen into the order
        // the engine's own physics: bodies it can simulate are sampled without the simulation here (their keyframes only)
        const bodies = new Map(); PH && (PH.bypass = null);
        if (physics) { physics.gravity = s.proj.gravity ?? S.project.gravity ?? 1800; for (const o of tree.all()) { const k = PH.engineKind(o); if (!k) continue; if (k.why) { physics.notes.add(`${o.name} (${k.why})`); continue; } bodies.set(o.id, k); if (k.mode === 'body') { const e = (o.phys && o.phys.edges) || 'floor'; physics.edges = e === 'box' || physics.edges === 'box' ? 'box' : e === 'floor' || physics.edges === 'floor' ? 'floor' : physics.edges; } }
          PH.bypass = new Set([...bodies].filter(([, k]) => k.mode === 'body').map(([id]) => id)); }
        // the rope of a layer hanging from a bone: a thin picture stretched from the bone to the layer, drawn under it
        const rope = (o, info, key, T, nd, i) => {
          const P = SB.physics; if (!P || !o.phys || o.phys.mode !== 'hang' || o.phys.drawRope === false || !P.active(o)) return;
          const A = P.hangAnchor(o, T); if (!A) return; const tr = SB.tracks.transform(o, tree.localTime(o, T)), Pt = X.worldAt(tree.parentOf(o), T).transformPoint(new DOMPoint(tr.x, tr.y));
          const dx = Pt.x - A.x, dy = Pt.y - A.y, len = Math.hypot(dx, dy) || 1e-3, rk = key + '#rope';
          if (!byKey.has(rk)) { const cv = U.h('canvas', { width: 4, height: 4 }), c = cv.getContext('2d'); c.fillStyle = o.phys.ropeColor || '#24213F'; c.fillRect(0, 0, 4, 4); add(rk, { kind: 'layer', name: o.name + ' rope', parent: nd.parent, o, pics: [{ cv, x0: 0, y0: -0.5, w: 1, h: 1, k: 4, f: 0 }], first: info, prevLeaf: key }); }
          const t = track(rk); t.W[i] = new DOMMatrix([dx, dy, -dy / len * 3, dx / len * 3, A.x, A.y]); t.a[i] = info.alpha; t.fi[i] = 0; t.on[i] = info.visible; prev = rk;
        };
        // a pose grid: the controller sits at each spot in turn (row by row, top first), at the screen's start
        const pc = job.pose && tree.find(job.pose.ctrlId), keepC = pc && { live: pc._live };
        if (job.pose && !pc) return;
        // a pixel art screen, frame by frame: one picture of the whole screen a frame, sharp pixels (opt.pixelFrames);
        // any screen with opt.flat: a flipbook, one picture a frame, nothing else (no rig, controllers or colliders)
        const pix = !!(SB.pixel && SB.pixel.on()) && (opt.pixelFrames || opt.flat);
        if (!pc && (pix || opt.flat)) {
          const key = pix ? PIXEL_KEY : FLAT_KEY, name = pix ? 'Pixel art' : 'Frames', pr = S.project, k = Math.min(opt.flatScale || 1, 2048 / Math.max(pr.w, pr.h));
          const nd = add(key, { kind: 'layer', name, parent: null, o: { id: key, name, type: pix ? 'pixels' : 'draw', frames: [] }, pics: [], first: null, pixel: pix || undefined, baked: true, flat: !!opt.flat }), t = track(key);
          if (pix && !opt.flat) baked.add(`${s.name} (pixel art screen)`);
          for (let i = 0; i < n; i++) {
            if (S.cancelExport) throw 'cancel'; if (i % 6 === 0 && opt.prog) { opt.prog(0.7 * (done + i) / total, `${label}: frame ${i + 1} of ${n}`); await U.sleep(0); }
            const pic = pix ? bakePixels(i / fps) : bakeScreen(i / fps, k); t.W[i] = new DOMMatrix(); t.a[i] = 1; t.on[i] = !!pic; t.fi[i] = pic ? keep(nd, pic) : (t.fi[i - 1] ?? BAKE_BASE);
          }
          return;
        }
        try {
        for (let i = 0; i < n; i++) {
          if (S.cancelExport) throw 'cancel'; if (i % 6 === 0 && opt.prog) { opt.prog(0.7 * (done + i) / total, `${label}: frame ${i + 1} of ${n}`); await U.sleep(0); }
          const T = pc ? 0 : i / fps;
          if (pc) { const P = job.pose, col = i % P.nx, row = Math.floor(i / P.nx), u = P.nx > 1 ? -1 + 2 * col / (P.nx - 1) : 0, v = P.ny > 1 ? -1 + 2 * row / (P.ny - 1) : 0;
            pc._live = { x: (pc.rx ?? pc.x) + u * P.rw, y: (pc.ry ?? pc.y) + v * P.rh }; SB.bump(); } // like dragging it (js/rig/controls.js)
          const under = new Set(), gm = new Map(); // layers inside a baked group (drawn with it); each group's matrix and clock
          B.walk(T, info => {
            const o = info.o, key = K(o), def = SB.types.get(o.type);
            if (info.parent && under.has(info.parent.id)) { under.add(o.id); return; }
            if (o.type === 'video' || o.type === 'audio') { warnings.add('Video and sound'); return; }
            const live = !!opt.warpLive, tk = SB.text.keyed(o), shade = !tk && opt.shaderFx && fxShader(o, 'game', live), still = !tk && !shade && opt.stillFx && fxStill(o, 'game', live), bake = !still && !shade && !o.isMask && o.type !== 'particles' && ((opt.bakeFx && fxBad(o, 'game', live).length > 0) || (opt.bakeWarps && !live && warpMoves(o)) || tk); // text whose words or number change: frame by frame
            if (o.type === 'group') { gm.set(o.id, { M: info.M, t: o.seq ? info.lt + (o.inPoint || 0) : o.start + info.lt }); if (bake) under.add(o.id); }
            let nd = byKey.get(key);
            if (!nd) {
              const parent = info.parent ? K(info.parent) : null;
              nd = add(key, { kind: bake ? 'layer' : o.type === 'group' ? 'group' : o.type === 'particles' ? 'particles' : 'layer', name: o.name, parent, o, pics: [], first: null, baked: bake || undefined });
              if (nd.kind === 'particles') { nd.ps = SB.particles.settings(o, info.lt); nd.prevLeaf = prev; if (SB.particles.keyed(o)) warnings.add('Keyframed particle settings (they export with their value at the start)'); }
              if (still && !nd.baked) { nd.still = fxBad(o, 'game', live); stilled.add(`${o.name} (${nd.still.join(', ')})`); }
              if (shade && !nd.baked && nd.kind === 'layer') { nd.fx = shade; shaded.add(`${o.name} (${shade.join(', ')})`); } // a shader on its sprite: per frame values in track.fx
              const bk = bodies.get(o.id); if (bk && !nd.baked && (nd.kind === 'layer' || nd.kind === 'group') && !nd.mask) { // a body or surface the engine simulates: its collision shape and settings
                const p = Object.assign(PH.DEFAULT(), o.phys); nd.body = { mode: bk.mode, moving: !!bk.moving, poly: (PH.hull(o, info.lt) || []).slice(), weight: p.weight, mass: PH.massOf(p), sleep: !!bk.sleep, falls: !(bk.sleep && p.fall === false), bounce: p.bounce, friction: p.friction, drag: p.drag, vx: bk.sleep ? 0 : p.vx || 0, vy: bk.sleep ? 0 : p.vy || 0, spin: bk.sleep ? 0 : p.spin || 0 }; physics.keys.add(key); }
              if (nd.baked) { nd.prevLeaf = prev; baked.add(`${o.name} (${fxBad(o, 'game', live).concat(tk ? ['text that changes'] : []).join(', ')})`); }
              else if (nd.kind === 'layer') {
                if (o.isMask) nd.mask = { mode: o.isMask, visible: !!o.maskVisible };
                if (o.bind && o.bind.mode === 'follow' && o.bind.rig) { const r = tree.find(o.bind.rig); if (r) nd.follow = `${K(r)}/${o.bind.bone}/0`; }
                if (o.bind && o.bind.mode === 'deform') nd.bend = true;
                else if (live && !o.isMask && warpMoves(o)) { nd.warpLive = true; warped.add(o.name); } // a live warp: a mesh whose points are keyed (warpMesh)
                nd.prevLeaf = prev;
              }
            }
            if (nd.baked) { // drawn with its effects where it sits on the stage, so its track is the stage itself
              const t = track(key), p = info.parent && gm.get(info.parent.id), own = U.clamp(info.st.opacity, 0, 1), pic = info.visible ? bakeLayer(o, T, p && p.M, p ? p.t : T, info) : null;
              t.W[i] = new DOMMatrix(); t.a[i] = own > 0.001 ? U.clamp(info.alpha / own, 0, 1) : 0; t.on[i] = !!pic; t.fi[i] = pic ? keep(nd, pic) : (t.fi[i - 1] ?? BAKE_BASE);
              if (pic && !nd.first) nd.first = info; prev = key; return;
            }
            // animated lines (opt.lineFrames): the drawing becomes a loop of that many pictures
            if (nd.kind === 'layer' && !info.morph) info.fi = lineFi(o, info.fi, info.lt);
            const t = track(key); t.W[i] = info.M; t.a[i] = info.alpha; t.fi[i] = info.fi; t.on[i] = info.visible; if (nd.fx) (t.fx || (t.fx = []))[i] = fxVals(info.st);
            if (nd.kind === 'particles') { (t.em || (t.em = []))[i] = SB.particles.emitting(o, info.lt); prev = key; return; } // the engine makes them itself: a particle node with the same settings; em: Emitting, frame by frame
            if (nd.kind === 'layer') {
              prev = key;
              if (info.visible) { if (!nd.first) nd.first = info; if (!nd.pics.some(p => p.f === info.fi)) { const pic = (nd.still ? rasterStill : raster)(info, info.fi); if (pic) nd.pics.push(pic); } }
              if (nd.warpLive) (t.wf || (t.wf = []))[i] = SB.warp.mapFor(o, T, info.M, new DOMMatrix()) || 0; // this frame's bend in its own space (0: none); the mesh is fitted to them after
              rope(o, info, key, T, nd, i);
              if (!nd.still && !nd.fx) (o.effects || []).forEach(e => { const d = SB.effects.get(e.type); if (e.on !== false && d && SB.targets && !SB.targets.fxOk('game', d)) warnings.add(`The ${d.label} effect`); });
              if (o.blend && o.blend !== 'normal') warnings.add('Blend modes');
              if (o.isMask === 'out') warnings.add('Masks that show the outside (Godot clips to the inside only)');
            }
            void def;
          }, { morphSteps: opt.morphSteps || 0 });
          for (const r of rigs) {
            const rk = K(r), W = X.worldAt(r, T), P = SB.rig.poseAt(r, T);
            add(rk, { kind: 'rig', name: r.name, parent: tree.parentOf(r) ? K(tree.parentOf(r)) : null, o: r });
            const rt = track(rk); rt.W[i] = W; rt.a[i] = 1; rt.on[i] = true;
            const ends = new Map();
            for (const b of r.bones) {
              const q = P[b.id]; if (!q) continue; const frames = q.ch ? SB.rig.bbFrames(q) : [q.m];
              let parentKey = b.parent && ends.has(b.parent) ? ends.get(b.parent) : rk;
              frames.forEach((m, k) => {
                const jk = `${rk}/${b.id}/${k}`;
                add(jk, { kind: 'joint', name: frames.length > 1 ? `${b.name} ${k + 1}` : b.name, parent: parentKey, rig: rk, bone: b.id, joint: k, joints: frames.length, len: frames.length > 1 ? (k < frames.length - 1 ? b.len / (frames.length - 1) : b.len / (frames.length - 1)) : b.len, o: r });
                const jt = track(jk); jt.W[i] = W.multiply(new DOMMatrix(m)); jt.a[i] = 1; jt.on[i] = true; parentKey = jk;
              });
              ends.set(b.id, parentKey);
            }
          }
          for (const c of ctrls) { const ck = K(c); add(ck, { kind: 'ctrl', name: c.name, parent: tree.parentOf(c) ? K(tree.parentOf(c)) : null, o: c }); const ct = track(ck); ct.W[i] = X.worldAt(c, T); ct.a[i] = 1; ct.on[i] = true; }
        }
        } finally { if (pc) { if (keepC.live) pc._live = keepC.live; else delete pc._live; SB.bump(); } if (PH) PH.bypass = null; }
        // morphs: every in-between picture shows, each at its own moment, however few frames a second the export has
        // (track.fev: [time, frame] at each change; the writers key the picture from it)
        if (!pc) for (const o of tree.all()) { const msteps = o.expMorph ?? opt.morphSteps; if (!(msteps > 0)) continue; /* a layer can set its own count */
          if ((o.type !== 'draw' && o.type !== 'shape') || !o.frames || o.frames.length < 2) continue;
          const key = K(o), t = clip.tracks.get(key), nd = byKey.get(key); if (!t || !nd || nd.kind !== 'layer' || nd.skin || nd.baked) continue;
          const ev = []; let fine = false;
          for (let i = 0; i < n; i++) {
            ev.push([i / fps, t.fi[i]]); if (i === n - 1 || !t.on[i]) continue;
            const ch = T => { const c = SB.frames.change(o, tree.localTime(o, T)); return c && c.mode === 'morph'; };
            if (!ch(i / fps) && !ch((i + 1) / fps) && !ch((i + 0.5) / fps)) continue;
            let last = t.fi[i]; const SUB = Math.max(8, msteps * 4);
            for (let q = 1; q < SUB; q++) {
              const T = (i + q / SUB) / fps, lt = tree.localTime(o, T), ms = B.morphShown(o, lt, msteps); if (!ms) continue;
              const fi = ms.strokes ? ms.fi : lineFi(o, ms.fi, lt); if (fi === last) continue; // a plain frame keeps the animated-line loop numbering
              last = fi; ev.push([T, fi]); fine = true;
              const rs = nd.still ? rasterStill : raster;
              if (!ms.strokes && !nd.pics.some(p => p.f === fi)) { const pic = rs({ o, v: SB.scene.viewOf(o, lt), lt, morph: null }, fi); if (pic) nd.pics.push(pic); }
              if (ms.strokes && !nd.pics.some(p => p.f === ms.fi)) { const pic = rs({ o, v: SB.scene.viewOf(o, lt), lt, morph: ms }, ms.fi); if (pic) nd.pics.push(pic); }
            }
          }
          if (fine) t.fev = ev.filter((e, k) => k === 0 || e[1] !== ev[k - 1][1]);
        }
        // the controller's own place at the middle spot and at the right and bottom spots: the writers' rest and box size (in its parent's space)
        if (pc) { const P = job.pose, ct = clip.tracks.get(P.key), at = (cx, cy) => ct && ct.W[cy * P.nx + cx], cx = (P.nx - 1) >> 1, cy = (P.ny - 1) >> 1;
          P.ri = cy * P.nx + cx; P.restW = at(cx, cy); P.rightW = P.nx > 1 ? at(P.nx - 1, cy) : null; P.downW = P.ny > 1 ? at(cx, P.ny - 1) : null; }
        if (pc) [...clip.tracks.keys()].forEach(k => { const nd = byKey.get(k); if (nd && nd.kind === 'ctrl') clip.tracks.delete(k); }); // the poses never move the controllers themselves
        // bending layers: their mesh and weights, bound where the layer sits at the start
        for (const nd of nodes) if (nd.bend && !nd.baked && !nd.skin && clip.tracks.has(nd.key) && tree.find(nd.o.id) === nd.o) nd.skin = skinOf(nd, clip.tracks.get(nd.key), K, warnings);
        for (const nd of nodes.slice()) if (nd.warpLive && nd.pics[0] && clip.tracks.has(nd.key)) warpMesh(nd, clip.tracks.get(nd.key), n, add, track, warnings, opt);
      }
      done += n;
    }
    // draw order: front to back, as first seen; layers new in a later screen go right after the layer drawn before them
    const order = [];
    for (const nd of nodes) if (nd.kind === 'layer' || nd.kind === 'particles') { const at = nd.prevLeaf ? order.indexOf(nd.prevLeaf) : -1; order.splice(at + 1, 0, nd.key); }
    // a layer that rides on a bone, or bends: only once it has a picture
    if (physics) physics.notes = [...physics.notes];
    return { fps, nodes, byKey, clips, order, warnings, baked: [...baked], still: [...stilled], shaded: [...shaded], warped: [...warped], w: screens[0].proj.w, h: screens[0].proj.h, png, physics, flat: !!opt.flat };
  }

  // ---------- live warps (opt.warpLive): the layer is one picture on a mesh that bends. The mesh is fitted to the bend: as
  // many cells as it takes for its flat triangles to stay within about a pixel of the real bend on every frame (finer for a
  // sphere's rim or a tight line bend), up to opt.warpCells along the long side. Each frame the mesh points go where the warp
  // puts them (track.wv, in the layer's own space), so any warp (grid, sphere, line, warps riding on warps) bends it in the
  // engine the way it bends here. opt.warpBones (Unity): every point is a bone of its own (weight 1) under a rig that follows
  // the layer, for Sprite Skin; else (Godot) nd.wpoly: the engine keys the polygon's points itself.
  /** A grid mesh over a picture (in the layer's own space) with its columns at xs and rows at ys (sorted, ends included). */
  function gridXY(pic, xs, ys) {
    const nx = xs.length - 1, ny = ys.length - 1, verts = [], uvs = [], tris = [], edges = [], at = (i, j) => j * (nx + 1) + i;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { verts.push([xs[i], ys[j]]); uvs.push([(xs[i] - pic.x0) / pic.w, (ys[j] - pic.y0) / pic.h]); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = at(i, j), b = a + 1, c = a + nx + 2, d = a + nx + 1; tris.push(a, b, c, a, c, d); }
    for (let i = 0; i < nx; i++) edges.push([at(i, 0), at(i + 1, 0)], [at(i, ny), at(i + 1, ny)]); for (let j = 0; j < ny; j++) edges.push([at(0, j), at(0, j + 1)], [at(nx, j), at(nx, j + 1)]);
    let step = Infinity; for (let i = 0; i < nx; i++) step = Math.min(step, xs[i + 1] - xs[i]); for (let j = 0; j < ny; j++) step = Math.min(step, ys[j + 1] - ys[j]);
    return { verts, uvs, tris, edges, nx, ny, xs, ys, cells: Math.max(nx, ny), step };
  }
  /** A grid mesh with even cells, cells along the long side. */
  function gridMesh(pic, cells) {
    const nx = pic.w >= pic.h ? cells : Math.max(2, Math.round(cells * pic.w / Math.max(1, pic.h))), ny = pic.h > pic.w ? cells : Math.max(2, Math.round(cells * pic.h / Math.max(1, pic.w)));
    return gridXY(pic, Array.from({ length: nx + 1 }, (_, i) => pic.x0 + pic.w * i / nx), Array.from({ length: ny + 1 }, (_, j) => pic.y0 + pic.h * j / ny));
  }
  /** How far (in the layer's units) each cell's flat triangles miss the real bend fb (at their middles and edge middles):
      the worst into errs[cell] (and the worst of all returned). */
  function meshErr(m, fb, errs, terrs) {
    const V = m.verts.map(([x, y]) => fb(x, y)); let worst = 0;
    for (let t = 0; t < m.tris.length; t += 3) {
      const ia = m.tris[t], ib = m.tris[t + 1], ic = m.tris[t + 2], A = m.verts[ia], Bv = m.verts[ib], C = m.verts[ic]; let e0 = 0;
      for (const [wa, wb, wc] of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
        const q = fb(A[0] * wa + Bv[0] * wb + C[0] * wc, A[1] * wa + Bv[1] * wb + C[1] * wc), lx = V[ia][0] * wa + V[ib][0] * wb + V[ic][0] * wc, ly = V[ia][1] * wa + V[ib][1] * wb + V[ic][1] * wc;
        e0 = Math.max(e0, Math.hypot(q[0] - lx, q[1] - ly));
      }
      if (errs) { const cell = Math.floor(t / 6); if (e0 > errs[cell]) errs[cell] = e0; } if (terrs && e0 > terrs[t / 3]) terrs[t / 3] = e0; if (e0 > worst) worst = e0;
    }
    return worst;
  }
  /** The mesh for a live-warped layer, fitted to its bends (up to 24 of its frames): a quadtree of squares over the picture
      that splits where its flat triangles still miss the bend by more than tol (along a sphere's rim, a tight curve of a
      line), as long as the mesh keeps within maxVerts points. A square with finer neighbours is fanned from its middle, so the
      mesh has no cracks. Judged by the 98th percentile of its triangles: right at a fold (where the picture turns behind a
      sphere) no flat triangle follows, so that alone doesn't make the rest finer. */
  function fitMesh(pic, fns, maxVerts, tol = 0.75) {
    const bends = fns.filter(Boolean), pick = bends.length > 24 ? Array.from({ length: 24 }, (_, k) => bends[Math.round(k * (bends.length - 1) / 23)]) : bends;
    const D = 6, S = 1 << D, base = Math.max(pic.w, pic.h) / 8, nx = Math.max(1, Math.round(pic.w / base)), ny = Math.max(1, Math.round(pic.h / base)); // base squares, each up to D splits
    const X0 = pic.x0, Y0 = pic.y0, ux = pic.w / (nx * S), uy = pic.h / (ny * S), GX = nx * S, GY = ny * S; // integer units → picture space
    let leaves = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) leaves.push({ x: i * S, y: j * S, s: S });
    const build = () => { // vertices: every leaf's corners; then each leaf's triangles
      const vid = new Map(), verts = [], key = (x, y) => y * (GX + 1) + x, V = (x, y) => { const k = key(x, y); let id = vid.get(k); if (id === undefined) { id = verts.length; vid.set(k, id); verts.push([X0 + x * ux, Y0 + y * uy]); } return id; };
      for (const L of leaves) { V(L.x, L.y); V(L.x + L.s, L.y); V(L.x + L.s, L.y + L.s); V(L.x, L.y + L.s); }
      const tris = [], owner = [];
      leaves.forEach((L, li) => {
        const ring = [], side = (x0, y0, dx, dy) => { for (let t = 0; t < L.s; t++) { const id = vid.get(key(x0 + dx * t, y0 + dy * t)); if (id !== undefined) ring.push(id); } };
        side(L.x, L.y, 1, 0); side(L.x + L.s, L.y, 0, 1); side(L.x + L.s, L.y + L.s, -1, 0); side(L.x, L.y + L.s, 0, -1); // around it: corners and any finer neighbours' points
        if (ring.length === 4) { tris.push(ring[0], ring[1], ring[2], ring[0], ring[2], ring[3]); owner.push(li, li); return; }
        const c = V(L.x + L.s / 2, L.y + L.s / 2); for (let k = 0; k < ring.length; k++) { tris.push(c, ring[k], ring[(k + 1) % ring.length]); owner.push(li); } // fanned from its middle
      });
      return { verts, tris, owner };
    };
    let M = build(), stat = { p98: 0, max: 0 };
    for (let round = 0; round < 10; round++) {
      const m = { verts: M.verts, tris: M.tris }, errs = new Float64Array(M.tris.length / 3); for (const fb of pick) meshErr(m, fb, null, errs);
      const sorted = Array.from(errs).sort((a, b) => a - b); stat = { p98: sorted[Math.floor(0.98 * (sorted.length - 1))] || 0, max: sorted[sorted.length - 1] || 0 };
      const le = new Float64Array(leaves.length); errs.forEach((e, t) => { const li = M.owner[t]; if (e > le[li]) le[li] = e; });
      const want = leaves.map((L, li) => [le[li], li]).filter(([e, li]) => e > tol && leaves[li].s > 1).sort((a, b) => b[0] - a[0]); if (!want.length) break;
      const split = new Set(); let room = maxVerts - M.verts.length; for (const [, li] of want) { if (room < 5) break; split.add(li); room -= 5; } // a split adds up to 5 points
      if (!split.size) break;
      leaves = leaves.flatMap((L, li) => { if (!split.has(li)) return [L]; const h = L.s / 2; return [{ x: L.x, y: L.y, s: h }, { x: L.x + h, y: L.y, s: h }, { x: L.x, y: L.y + h, s: h }, { x: L.x + h, y: L.y + h, s: h }]; });
      const next = build(); if (next.verts.length > maxVerts) { leaves = null; break; } M = next;
    }
    if (!leaves) { /* went over: M is the last mesh that fit */ }
    const verts = M.verts, uvs = verts.map(([x, y]) => [(x - X0) / pic.w, (y - Y0) / pic.h]), count = new Map(), ek = (a, b) => a < b ? a + ',' + b : b + ',' + a;
    for (let t = 0; t < M.tris.length; t += 3) for (const [a, b] of [[M.tris[t], M.tris[t + 1]], [M.tris[t + 1], M.tris[t + 2]], [M.tris[t + 2], M.tris[t]]]) count.set(ek(a, b), (count.get(ek(a, b)) || 0) + 1);
    const edges = [...count].filter(([, n]) => n === 1).map(([k]) => k.split(',').map(Number)); // its outline, for the engines' mesh editors
    let step = Infinity; for (const L of (leaves || [])) step = Math.min(step, L.s * Math.min(ux, uy)); if (!isFinite(step)) step = base / S;
    return { verts, uvs, tris: M.tris, edges, cells: Math.round(Math.max(pic.w, pic.h) / step), step, err: stat.p98, maxErr: stat.max };
  }
  /** One clip of a live warp: where the mesh points go each frame (track.wv); with opt.warpBones its rig and a bone per point. */
  function warpMesh(nd, tr, n, add, track, warnings, opt) {
    const W = filled(tr.W); if (!W[0]) return;
    if (!nd.wmesh) { const k = Math.hypot(W[0].a, W[0].b) || 1; nd.wmesh = fitMesh(nd.pics[0], tr.wf || [], opt.warpBones ? 600 : 2000, 0.75 / k); // tolerance in stage pixels
      const gid = SB.warp.linkOf(nd.o), g0 = gid && tree.find(gid), sphere = g0 && [g0, ...SB.warp.chainOf(g0)].some(x => x.mode === 'sphere'); // a sphere's fold: expected, see the export's Warps info
      if (nd.wmesh.err * k > 3 && !sphere) warnings.add(`${nd.o.name}: its warp bends more sharply than the engine’s mesh can follow exactly (look at it in the engine, or choose frame by frame for warps)`);
      if (nd.pics.length > 1) warnings.add(`${nd.o.name}: a layer with a live warp keeps its first drawing frame (choose frame by frame for warps to keep its drawings changing)`); }
    const m = nd.wmesh, wf = tr.wf || []; let last = null;
    tr.wv = []; for (let i = 0; i < n; i++) { const fb = wf[i] === undefined ? last : wf[i]; if (wf[i] !== undefined) last = wf[i]; tr.wv[i] = m.verts.map(([x, y]) => fb ? fb(x, y) : [x, y]); }
    delete tr.wf; // the bends belong to this screen: done with them
    if (!opt.warpBones) { if (!nd.wpoly) nd.wpoly = { verts: m.verts, uvs: m.uvs, tris: m.tris, pic: nd.pics[0], cells: m.cells }; return; }
    const rk = nd.key + '#warp';
    add(rk, { kind: 'rig', name: `${nd.name} warp`, parent: nd.parent, o: nd.o, warpOf: nd.key });
    const jk = m.verts.map((_, v) => { const k = `${rk}/${v}`; add(k, { kind: 'joint', name: `${nd.name} warp ${v + 1}`, parent: rk, rig: rk, bone: 'w' + v, joint: 0, joints: 1, len: Math.max(2, m.step * 0.4), o: nd.o }); return k; });
    const rt = track(rk); for (let i = 0; i < n; i++) { rt.W[i] = W[i]; rt.a[i] = 1; rt.on[i] = true; }
    jk.forEach((k, v) => { const jt = track(k); for (let i = 0; i < n; i++) { const q = tr.wv[i][v]; jt.W[i] = W[i].multiply(new DOMMatrix().translateSelf(q[0], q[1])); jt.a[i] = 1; jt.on[i] = true; } });
    if (!nd.skin) { const M0 = W[tr.on.findIndex(Boolean)] || W[0];
      nd.skin = { M0, verts: m.verts, uvs: m.uvs, tris: m.tris, edges: m.edges, joints: jk, binds: m.verts.map(([x, y]) => M0.multiply(new DOMMatrix().translateSelf(x, y))), weights: m.verts.map((_, v) => [[v, 1]]), pic: nd.pics[0], warp: true }; }
  }
  /** A grid over the picture, weighted like the stage weights it, for one bending layer. */
  function skinOf(nd, tr, K, warnings) {
    const o = nd.o, B0 = o.bind, pic = nd.pics[0]; if (!pic || !SB.rig) return null;
    const ids = SB.rig.bindBoneIds(B0); if (!ids.length) return null;
    const i0 = tr.W.findIndex(Boolean), M0 = tr.W[i0];
    if (tr.W.some(M => M && (Math.abs(M.e - M0.e) > 0.01 || Math.abs(M.f - M0.f) > 0.01 || Math.abs(M.a - M0.a) > 1e-4 || Math.abs(M.b - M0.b) > 1e-4))) warnings.add(`${o.name} moves on its own while bending (only its bones move it in the game engine)`);
    if (nd.pics.length > 1) warnings.add(`${o.name}: a bending layer keeps its first drawing frame`);
    const cells = Math.max(2, Math.min(24, Math.round(Math.max(pic.w, pic.h) / 32))), nx = cells, ny = Math.max(1, Math.round(cells * pic.h / Math.max(1, pic.w)));
    const verts = [], uvs = [], tris = [], edges = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { verts.push([pic.x0 + pic.w * i / nx, pic.y0 + pic.h * j / ny]); uvs.push([i / nx, j / ny]); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 2, d = a + nx + 1; tris.push(a, b, c, a, c, d); }
    const at = (i, j) => j * (nx + 1) + i; // outline, for the engines' mesh editors
    for (let i = 0; i < nx; i++) edges.push([at(i, 0), at(i + 1, 0)], [at(i, ny), at(i + 1, ny)]); for (let j = 0; j < ny; j++) edges.push([at(0, j), at(0, j + 1)], [at(nx, j), at(nx, j + 1)]);
    const segs = ids.map(k => B0.seg[k]), s2 = Math.pow(B0.soft || 60, 2), joints = [], jIndex = new Map(), binds = [];
    const jointOf = (rigO, bid, j, bind) => { const key = `${K(rigO)}/${bid}/${j}`; if (!jIndex.has(key)) { jIndex.set(key, joints.length); joints.push(key); binds.push(bind); } return jIndex.get(key); };
    const weights = verts.map(([x, y]) => {
      const p = M0.transformPoint(new DOMPoint(x, y)), W = SB.rig.weights(B0, ids, segs, p.x, p.y, s2), out = new Map();
      const put = (ji, w) => { if (w > 1e-4) out.set(ji, (out.get(ji) || 0) + w); };
      ids.forEach((bid, k) => {
        const r = SB.rig.boneOwner(B0, bid), b = SB.rig.boneById(r, bid), w = W[k]; if (!w || !b) return;
        const ns = SB.rig.nSegs(b), bindOf = j => { if (B0.bbf && B0.bbf[bid] && B0.bbf[bid][j]) return new DOMMatrix(B0.bbf[bid][j]); const F = new DOMMatrix(B0.inv[bid]).inverse(); return ns ? F.multiply(new DOMMatrix().translateSelf(b.len * j / ns, 0)) : F; };
        if (ns) { const g = B0.seg[bid], L2 = Math.max(1e-6, (g[2] - g[0]) ** 2 + (g[3] - g[1]) ** 2), u = U.clamp(((p.x - g[0]) * (g[2] - g[0]) + (p.y - g[1]) * (g[3] - g[1])) / L2, 0, 1) * ns, j = Math.min(ns - 1, Math.floor(u)), t = u - j;
          put(jointOf(r, bid, j, bindOf(j)), w * (1 - t)); put(jointOf(r, bid, j + 1, bindOf(j + 1)), w * t); }
        else put(jointOf(r, bid, 0, bindOf(0)), w);
      });
      const top = [...out].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, x) => a + x[1], 0) || 1; return top.map(([j, w]) => [j, w / sum]);
    });
    return { M0, verts, uvs, tris, edges, joints, binds, weights, pic };
  }

  /** 2D matrix helpers for the writers. */
  const local = (W, P) => P ? P.inverse().multiply(W) : W;
  /** Fill gaps (frames where a node is absent) with the nearest value so curves stay smooth. */
  const filled = arr => { const out = arr.slice(); let last = arr.find(Boolean); for (let i = 0; i < out.length; i++) { if (out[i]) last = out[i]; else out[i] = last; } return out; };
  /** Per-frame local values { x, y, rot, sx, sy } made continuous (new objects): a flip stays a negative scale instead of
      becoming a half turn (rot ± 180° with both scales negated is the same matrix), so engines never spin it in between. */
  function steady(L) {
    let prev = null; const wrap = a => ((a % 360) + 540) % 360 - 180;
    return L.map(l => { if (!l) return l; let q = l;
      if (prev) { const alt = { x: l.x, y: l.y, rot: wrap(l.rot + 180), sx: -l.sx, sy: -l.sy }, cost = c => Math.abs(wrap(c.rot - prev.rot)) + 30 * (Math.abs(c.sx - prev.sx) + Math.abs(c.sy - prev.sy)); if (cost(alt) < cost(l) - 1e-6) q = alt; }
      prev = q; return q; });
  }
  /** Frames i where a value jumps to frame i + 1 (a Hold key, a flip): much more than it moves around it. vals: arrays of numbers per frame; big: the least jump. */
  function jumps(vals, big) {
    const n = vals.length, d = i => i < 0 || i + 1 >= n ? 0 : Math.max(...vals[i].map((v, k) => Math.abs(vals[i + 1][k] - v))), out = new Set();
    for (let i = 0; i + 1 < n; i++) { const di = d(i); if (di > big && di > 4 * Math.max(d(i - 1), d(i + 1))) out.add(i); }
    return out;
  }
  /** simplify(), keeping both sides of every jump. */
  const keepJumps = (k, js) => js.size ? [...new Set(k.concat([...js].flatMap(i => [i, i + 1])))].sort((a, b) => a - b) : k;
  /** A picture's name: its frame number, or an in-between of a morph. */
  const picName = pic => pic.label || String(pic.f + 1);
  /** A layer's picture changes in a clip: [[time, frame], …] (exact morph in-betweens when there are, else one per frame change). */
  function picKeys(tr, n, fps) { if (!tr) return [[0, 0]]; if (tr.fev) return tr.fev; const out = []; for (let i = 0; i < n; i++) { const f = tr.fi[i] || 0; if (!out.length || out[out.length - 1][1] !== f) out.push([i / fps, f]); } return out; }
  /** Layers of these screens the export would draw frame by frame: [label] (for the export dialog's yellow note). */
  function bakeList(screens, opt, t = 'game') {
    const out = [];
    for (const s of screens) {
      if (opt.flat) continue; // a flipbook: chosen, nothing to warn about
      if (opt.pixelFrames && s.proj && s.proj.pixel && s.proj.pixel.on) { out.push(`${s.name} (pixel art screen)`); continue; }
      if (!opt.bakeFx) continue; (function w(list, inBaked) { for (const o of list || []) { const lv = !!opt.warpLive, bad = !inBaked && !o.isMask && o.type !== 'particles' && !(opt.stillFx && fxStill(o, t, lv)) && !(opt.shaderFx && t === 'game' && fxShader(o, t, lv)) ? fxBad(o, t, lv) : []; if (bad.length) out.push(`${o.name} (${bad.join(', ')})`); if (o.children) w(o.children, inBaked || bad.length > 0); } })(s.objects, false);
    }
    return [...new Set(out)];
  }
  /** Every layer of these screens using effects the format can't make itself, and how each goes:
      [{ screen, name, id, fx: [labels], fxs: [{ id, label }], how: 'sprite' (drawn onto its sprite once) | 'frames' (frame by frame) | 'out' (left out) }]. */
  function fxPlaces(screens, opt, t = 'game') {
    const out = [];
    for (const s of screens) {
      if (opt.flat || (opt.pixelFrames && s.proj && s.proj.pixel && s.proj.pixel.on)) continue; // the whole screen goes as pictures
      (function w(list, inBaked) { for (const o of list || []) {
        const lv = !!opt.warpLive, bad = !o.isMask && o.type !== 'particles' ? fxBad(o, t, lv) : [], shade = bad.length && opt.shaderFx && t === 'game' && fxShader(o, t, lv), still = bad.length && !shade && opt.stillFx && fxStill(o, t, lv), frames = !still && !shade && bad.length && opt.bakeFx;
        if (bad.length && !inBaked) out.push({ screen: s.name, name: o.name, id: o.id, fx: bad, fxs: (o.effects || []).filter(e => { const d = SB.effects.get(e.type); return e.on !== false && d && SB.targets && !SB.targets.fxOk(t, d); }).map(e => ({ id: e.id, label: SB.effects.get(e.type).label })), how: shade ? 'shader' : still ? 'sprite' : frames ? 'frames' : 'out' });
        if (o.children) w(o.children, inBaked || !!frames); } })(s.objects, false);
    }
    return out;
  }
  SB.engines = { gridMesh, gridXY, fitMesh, meshErr, collect, raster, rasterStill, local, filled, fxShader, SHADER_FX, steady, jumps, keepJumps, keyOf, picName, picKeys, fxBad, fxStill, fxPlaces, bakeList, bakeLayer, keep, LINE_BASE, BAKE_BASE, PIXEL_KEY, FLAT_KEY };
})(window.SB);

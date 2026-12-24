/* Frame-by-frame playback for drawings, text and images.
   o.frames: list of { strokes, name?, hold?, text?, mediaId? }
   o.play:   'loop' | 'once' | 'pingpong' | 'library' (library = pick a frame with keyframes on 'frame') */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, TR = SB.tracks, tree = SB.tree;
  SB.PLAY_MODES = { library: 'Hold', loop: 'Loop', once: 'Play once', pingpong: 'Ping-pong' }; // Hold: a frame shows until a Frame keyframe picks another (the frame library)

  /** Frame library: frames after `from` moved by d (a frame was added or deleted), so every keyframe keeps showing the same drawing. */
  function renumber(o, from, d) {
    const fix = v => v >= from ? Math.max(0, v + d) : v; remap(o, fix); if (d > 0 && o._sfi != null && o._sfi >= from) o._sfi += d; // a shape's frame on screen keeps its place
  }
  /** Frame numbers moved (map: old → new; call it after o.frames changed): keyframes, controller poses and timelines, and
      a frame switch's knob keep showing the same drawings, and a frame switch gets a point for each new frame. */
  function remap(o, map) {
    const fx = v => map(Math.round(v)); (o.tracks.frame || []).forEach(k => k.v = fx(k.v)); if (typeof o.frame === 'number') o.frame = fx(o.frame);
    for (const L of o.drv || []) { if (L.fswitch) continue; (L.states || []).forEach(s => { if (s.p && typeof s.p.frame === 'number') s.p.frame = fx(s.p.frame); }); [L.tracks, L.tracksY].forEach(T => T && T.frame && T.frame.forEach(k => k.v = fx(k.v))); }
    if (SB.frameSwitch && SB.frameSwitch.remap) tree.all().forEach(c => { if (c.type === 'null' && c.frameSwitch === o.id) SB.frameSwitch.remap(c, map); });
  }
  /** The controller that picks o's frame, if one does: { c, fs } (fs: it is o's frame switch). Its pick wins over keyframes. */
  function driver(o) {
    for (const L of o.drv || []) {
      const c = tree.find(L.ctrl); if (!c || c.type !== 'null') continue;
      if (L.fswitch || (L.states || []).some(s => s.p && s.p.frame !== undefined) || (L.tracks && L.tracks.frame) || (L.tracksY && L.tracksY.frame)) return { c, fs: L.fswitch ? c : null };
    }
    return null;
  }
  /** A controller picks o's frames: show frame i so it can be drawn on (it shows while you edit; when it plays, the controller picks). */
  function drivenShow(o, i, isNew) {
    const dv = driver(o); if (!dv) return false; const nm = (o.frames[i] && o.frames[i].name) || `Frame ${i + 1}`;
    if (dv.fs && S.autoKey && SB.frameSwitch.show) { SB.frameSwitch.show(dv.fs, i); S.frameOverride = null; SB.toast(`${nm}: ${dv.fs.name} is keyed to show it.${isNew ? ' Draw on it.' : ''}`); }
    else { S.frameOverride = { id: o.id, i }; SB.commit(); SB.toast(dv.fs ? `${isNew ? `New ${nm.toLowerCase()} is in ${dv.fs.name} too. ` : ''}Showing it so you can draw. To use it in the animation, move or key ${dv.fs.name} to it (or turn on Auto key).`
      : `Showing ${nm.toLowerCase()} so you can draw on it. ${dv.c.name} picks the frame when it plays: to use this one, record it in one of its poses.`); }
    SB.invalidate('frames', 'inspector', 'timeline'); SB.dirty(); return true;
  }
  /** Frame library: show frame i at the playhead. With Auto key on it gets a keyframe there, so you can draw on it right away. */
  function libShow(o, i) {
    const lt = tree.localTime(o); SB.time.pause(); if (drivenShow(o, i, true)) return;
    if (S.autoKey) { TR.put(o, 'frame', lt, i, 'hold'); S.frameOverride = null; SB.commit(); SB.toast(`New frame keyed at ${U.r2(S.time)}s. Keep drawing.`); }
    else if (!TR.animated(o, 'frame')) { TR.setBase(o, 'frame', i); S.frameOverride = null; SB.commit(); }
    else { const k = TR.keyAt(o.tracks.frame, lt); if (k) { k.v = i; S.frameOverride = null; } else S.frameOverride = { id: o.id, i }; SB.commit(); if (!k) SB.toast('Showing the new frame here. Press the keyframe button (or turn on Auto key) to keep it.'); }
    SB.invalidate('frames', 'inspector', 'timeline'); SB.dirty();
  }
  const F = SB.frames = {
    remap, driver, drivenShow,
    hold: f => Math.max(1, Math.round(f.hold || 1)),
    /** Total length in frame units when some frames are held longer, else 0. */
    units(o) { let t = 0, any = false; for (const f of o.frames) { const h = F.hold(f); if (h > 1) any = true; t += h; } return any ? t : 0; },
    unitToFrame(o, u) { for (let i = 0; i < o.frames.length; i++) { const h = F.hold(o.frames[i]); if (u < h) return i; u -= h; } return o.frames.length - 1; },
    before: (o, i) => o.frames.slice(0, i).reduce((a, f) => a + F.hold(f), 0),
    /** Which frame shows at local time lt. */
    index(o, lt) {
      const n = o.frames.length; if (n <= 1) return 0;
      if (S.frameOverride && S.frameOverride.id === o.id && !S.playing && !S.exporting) return Math.min(S.frameOverride.i, n - 1);
      if (S.ixPlay && o._ixFrame != null) return U.clamp(o._ixFrame, 0, n - 1); // an interaction chose the frame
      if (o.play === 'library') return U.clamp(Math.round(TR.value(o, 'frame', lt)), 0, n - 1);
      const i = Math.floor((lt + (o.phase || 0)) * o.fps + 1e-6), held = F.units(o), tot = held || n; let u;
      if (o.play === 'once') u = U.clamp(i, 0, tot - 1);
      else if (o.play === 'pingpong') { const P = Math.max(1, 2 * tot - 2), k = ((i % P) + P) % P; u = k < tot ? k : P - k; }
      else u = ((i % tot) + tot) % tot;
      return held ? F.unitToFrame(o, u) : u;
    },
    current: o => o.frames[F.index(o, tree.localTime(o))] || o.frames[0],
    currentIndex: o => F.index(o, tree.localTime(o)),
    /** Move the playhead to show frame i of o. */
    go(o, i) {
      const t = F.before(o, i) / o.fps;
      if (o.play !== 'library' && t < o.dur - 1e-3 && !o.phase && o.play !== 'pingpong') tree.goLocal(o, t + 0.0005);
      else { tree.goLocal(o, U.clamp(tree.rawLocal(o), 0, o.dur - 0.001)); S.frameOverride = { id: o.id, i }; }
      SB.time.pause(); F.shapeSync([o]); SB.invalidate('frames', 'inspector', 'ctxbar'); SB.dirty();
    },
    act(kind) {
      const o = tree.sel(); if (!SB.types.get(o && o.type) || !SB.types.get(o.type).frames) return;
      if (!tree.inRange(o)) tree.goLocal(o, 0.0001);
      const i = F.currentIndex(o);
      const lib = o.play === 'library';
      if (kind === 'add' || kind === 'dup') {
        const c = kind === 'add' ? { strokes: [] } : U.deep(o.frames[i]); if (c.name) c.name += ' copy';
        o.frames.splice(i + 1, 0, c); if (lib) { renumber(o, i + 1, 1); return libShow(o, i + 1); }
        SB.commit(); F.go(o, i + 1);
      }
      else if (kind === 'del') { if (o.frames.length <= 1) o.frames[0] = { strokes: [] }; else { o.frames.splice(i, 1); if (lib) renumber(o, i, -1); } SB.commit(); F.go(o, Math.max(0, i - 1)); }
      else if (kind === 'prev') { if (i > 0) F.go(o, i - 1); } // no wrapping round: the buttons grey out at the ends
      else if (kind === 'next') { if (i < o.frames.length - 1) F.go(o, i + 1); }
      SB.dirty();
    },
  };

  /** Drawing with Auto key on a frame library (Hold): where no Frame keyframe sits at the playhead, a new blank frame
      is made and keyed there, so each new drawing is its own frame (storyboards and frame-by-frame animation). The first keyframe
      at the start shows the first frame. Returns true when it made a frame. */
  /** Auto key on a frame library (Hold): drawing where there is no keyframe makes a new frame keyed here. dup: the new
      frame starts as a copy of the one shown (reshaping tools: Pull, Width, Smooth), and the start keeps showing that one. */
  /** Blank keyframe (like Animate's F7): a new empty frame shown from the playhead on. The start keeps showing what it showed.
      A shape gets a copy of its shape (a shape frame can't be empty). Returns false when o has no frames. */
  /** Why a blank keyframe can't go on o now (the button greys out with this as its tooltip), or '' when it can. */
  F.blankWhy = (o = tree.sel()) => !o ? 'Select a drawing layer first' : !SB.types.get(o.type) || !SB.types.get(o.type).frames ? `A ${SB.types.get(o.type) ? SB.types.get(o.type).label.toLowerCase() : 'layer'} has no frames: select a drawing` : tree.locked(o) ? 'This layer is locked' : S.playing ? 'Pause first' : '';
  /** Frames that play by themselves (Loop, Play once, Ping-pong) become held frames picked by keyframes, showing exactly the same. */
  F.toKeys = o => {
    if (o.play === 'library') return; const fps = Math.max(1, o.fps || 8), keys = []; let last = -1; const keep = S.frameOverride; S.frameOverride = null;
    for (let i = 0; i / fps < o.dur - 1e-6; i++) { const t = i / fps, fi = F.index(o, t); if (fi !== last) { keys.push({ t: Math.floor(t * 1000 + 1e-6) / 1000, v: fi, e: 'hold' }); last = fi; } }
    S.frameOverride = keep; o.play = 'library'; delete o.phase; o.tracks.frame = keys.length ? keys : [{ t: 0, v: 0, e: 'hold' }]; F.morphToKeys(o); SB.bump();
  };
  F.blankKey = (o = tree.sel(), quiet) => {
    const why = F.blankWhy(o); if (why) { SB.toast(why + ': a blank keyframe starts an empty frame on a drawing.'); return false; }
    if (!tree.inRange(o)) tree.goLocal(o, 0.0001);
    if (driver(o)) { const i = F.currentIndex(o) + 1; o.frames.splice(i, 0, { strokes: [] }); renumber(o, i, 1); F.shapeSync([o]); SB.commit(); return drivenShow(o, i, true); } // a controller picks its frames: a new frame to draw on
    if (o.play !== 'library') { if (o.frames.length > 1) { F.toKeys(o); SB.toast('Its frames now hold until a keyframe picks another (they play the same).'); } else o.play = 'library'; }
    const lt = tree.localTime(o), tol = TR.tol(), cur = F.index(o, lt);
    const tr = o.tracks.frame || []; if (!tr.length && lt > tol) TR.put(o, 'frame', 0, cur, 'hold'); // only when it has no keyframes yet
    const first = tr.length && lt < Math.min(...tr.map(k => k.t)) - tol; // before the first keyframe: the new frame goes before the one shown there
    const i = first ? cur : cur + 1; o.frames.splice(i, 0, { strokes: [] }); renumber(o, i, 1); // right after the frame showing here
    TR.put(o, 'frame', lt, i, 'hold'); S.frameOverride = null; F.shapeSync([o]); SB.commit();
    SB.invalidate('frames', 'timeline', 'inspector'); SB.dirty(); if (!quiet) SB.toast(`Blank keyframe at ${U.r2(S.time)}s: frame ${i + 1} is empty, draw on it.`); return true;
  };
  F.autoFrame = (o, dup) => {
    if (!o || o.play !== 'library' || !S.autoKey || S.playing || S.recording || !SB.types.get(o.type).frames || driver(o)) return false; // a controller picks its frames: draw on the one showing
    const T = SB.tracks, lt = tree.localTime(o), tol = T.tol ? T.tol() : 1e-3, tr = o.tracks.frame || [], cur = F.index(o, lt);
    if (tr.some(k => Math.abs(k.t - lt) <= tol)) return false; // a keyframe here: draw on its frame
    if (!tr.length) T.put(o, 'frame', 0, dup ? cur : 0, 'hold'); // no keyframes yet: the start shows the first frame (or the one copied); with keyframes, nothing is added at the start
    if (lt <= tol) { S.frameOverride = null; return false; }
    // the new frame goes right after the one showing here, so the library keeps the order of the timeline (frames after it move up one)
    const first = tr.length && lt < Math.min(...tr.map(k => k.t)) - tol; // before the first keyframe: the new frame goes before the one shown there
    const at = first ? cur : cur + 1, nf = dup ? U.deep(o.frames[cur] || { strokes: [] }) : { strokes: [] }; if (dup) delete nf.name;
    o.frames.splice(at, 0, nf); renumber(o, at, 1); T.put(o, 'frame', lt, at, 'hold'); S.frameOverride = null;
    SB.invalidate('frames', 'timeline'); SB.toast(dup ? `Frame ${cur + 1} copied to a new frame ${at + 1}, keyed at ${U.r2(S.time)}s.` : `New frame ${at + 1} keyed at ${U.r2(S.time)}s.`); return true;
  };
  /** Auto key for vector edits (Edit points: moving, bending, recoloring, reshaping parts): when an edit is about to be
      kept (an undo step) at a time with no keyframe of the frame library, the frame you changed is kept as it was for the
      times it was already showing, and the changed one becomes a new frame keyed here, as a brush stroke would make. */
  let mark = null;
  F.markEdit = (o = tree.sel()) => { if (!o || !o.frames || o.play !== 'library') { mark = null; return; } const lt = tree.localTime(o), i = F.index(o, lt), fr = o.frames[i]; if (!fr) { mark = null; return; } if (mark && mark.id === o.id && mark.fr === fr && Math.abs(mark.lt - lt) < 1e-6) return; mark = { id: o.id, lt, fr, json: JSON.stringify(fr) }; }; // the frame as it was before this edit (an undo step forgets it)
  SB.beforeCommit.push(() => {
    const m = mark; mark = null; if (!m || !S.autoKey || S.playing || S.recording || S.tool !== 'points') return;
    const o = tree.find(m.id); if (!o || o.play !== 'library' || driver(o)) return; const T = SB.tracks, lt = tree.localTime(o), tol = T.tol ? T.tol() : 1e-3, tr = o.tracks.frame || [];
    if (Math.abs(lt - m.lt) > tol || tr.some(k => Math.abs(k.t - lt) <= tol)) return; // its own keyframe is here: the edit is on that frame
    const cur = F.index(o, lt), fr = o.frames[cur]; if (fr !== m.fr) return; const now = JSON.stringify(fr); if (now === m.json) return;
    if (!tr.length && lt > tol) T.put(o, 'frame', 0, cur, 'hold'); if (lt <= tol && !tr.length) return; // at the very start with no keys: just the edit
    o.frames[cur] = JSON.parse(m.json); o.frames.splice(cur + 1, 0, fr); renumber(o, cur + 1, 1); T.put(o, 'frame', lt, cur + 1, 'hold'); S.frameOverride = null;
    SB.invalidate('frames', 'timeline'); SB.toast(`Auto key: your change is a new frame ${cur + 2}, keyed at ${U.r2(S.time)}s (frame ${cur + 1} stays as it was).`);
  });
  // ---------- straight ahead: step forward and start the next drawing (blank, or a copy of the one before)
  /** The next drawing (key N). On Hold (a frame library): moves the playhead S.fbStep frames on (1, 2 or 3: "on ones, twos, threes") and starts a new
      frame there, blank or (S.fbCopy) a copy of the one before, with onion skin on. Where a keyframe already sits it just
      shows its drawing. Each new frame goes right after the one before it in the library, so the library keeps the order you drew in. */
  F.ahead = (o = tree.sel()) => {
    const why = F.blankWhy(o); if (why) { SB.toast(why + ': the next drawing goes on a drawing layer.'); return false; }
    if (o.play !== 'library') { // Loop, Play once, Ping-pong: a new blank frame at the end of the frames, shown
      o.frames.push(S.fbCopy ? Object.assign(U.deep(o.frames[o.frames.length - 1] || { strokes: [] }), { name: undefined }) : { strokes: [] }); SB.commit(); F.go(o, o.frames.length - 1);
      SB.toast(`New frame ${o.frames.length} at the end. Draw on it.`); return true;
    }
    const step = U.clamp(S.fbStep || 2, 1, 12), fps = S.project.fps, lt0 = tree.localTime(o), lt = lt0 + step / fps;
    if (lt > o.dur - 1e-4) { SB.toast(`${o.name} ends here: make its clip longer to draw on.`); return false; }
    tree.goLocal(o, lt);
    if (!S.onion) { S.onion = true; SB.prefs.save(); SB.toast('Onion skin on: you see the drawings before and after.'); }
    if (o.play === 'library' && TR.keyAt(o.tracks.frame, tree.localTime(o))) { S.frameOverride = null; SB.invalidate('frames', 'timeline'); SB.dirty(); return true; } // a drawing is already here
    const prev = U.deep(F.current(o)); if (!F.blankKey(o, true)) return false;
    if (S.fbCopy && prev) { const nf = F.current(o); nf.strokes = U.deep(prev.strokes || []); delete nf.name; SB.commit(); }
    return true;
  };
  /** Which frames of a frame library something uses: its keyframes (in every action), its own value, controllers' points,
      the mouth shapes. */
  function usedFrames(o) {
    const out = new Set(), add = v => { if (typeof v === 'number') out.add(Math.round(v)); }, A = S.project.actions, key = o.link || o.id;
    (o.tracks.frame || []).forEach(k => add(k.v)); if (!(o.tracks.frame || []).length) add(o.frame ?? 0);
    if (A && A.list) A.list.forEach(a => { const tr = a.tracks && a.tracks[key]; if (tr && tr.frame) tr.frame.forEach(k => add(k.v)); });
    (o.drv || []).forEach(L => (L.states || []).forEach(st => add(st.p && st.p.frame)));
    if (o.mouth) Object.keys(o.mouth).forEach(k => add(+k));
    return out;
  }
  /** What tidying would do: { order: old frame numbers in their new order, drop: how many go }, or null when it is tidy. */
  F.tidyPlan = o => {
    if (!o || o.play !== 'library' || !o.frames || o.frames.length < 2) return null;
    const used = usedFrames(o), n = o.frames.length, first = new Map();
    [...(o.tracks.frame || [])].sort((a, b) => a.t - b.t).forEach(k => { const v = U.clamp(Math.round(k.v), 0, n - 1); if (!first.has(v)) first.set(v, k.t); });
    const order = [...first.keys()]; for (let i = 0; i < n; i++) if (used.has(i) && !order.includes(i)) order.push(i); // used elsewhere (other actions, controllers, mouth shapes): after, in their order
    if (!order.length) return null; const drop = n - order.length;
    return drop || order.some((v, i) => v !== i) ? { order, drop } : null;
  };
  /** Tidy a frame library: frames in the order they show on the timeline, and frames nothing shows removed.
      Every keyframe (in every action), controller point and mouth shape keeps showing the same drawing. */
  F.tidy = (o = tree.sel()) => {
    const plan = F.tidyPlan(o); if (!plan) { SB.toast('The frames are already in order, and every one is used.'); return false; }
    const map = new Map(plan.order.map((old, i) => [old, i])), fix = v => typeof v === 'number' ? (map.get(Math.round(v)) ?? 0) : v, A = S.project.actions, key = o.link || o.id;
    (o.tracks.frame || []).forEach(k => k.v = fix(k.v)); if (typeof o.frame === 'number') o.frame = fix(o.frame);
    if (A && A.list) A.list.forEach(a => { const tr = a.tracks && a.tracks[key]; if (tr && tr.frame) tr.frame.forEach(k => k.v = fix(k.v)); });
    (o.drv || []).forEach(L => { (L.states || []).forEach(st => { if (st.p && typeof st.p.frame === 'number') st.p.frame = fix(st.p.frame); }); L._rbf = null; });
    if (o.mouth) { const m = {}; for (const k in o.mouth) if (map.has(+k)) m[map.get(+k)] = o.mouth[k]; o.mouth = m; }
    o.frames = plan.order.map(i => o.frames[i]); S.frameOverride = null; delete o._sfi; F.shapeSync([o]);
    SB.commit(); SB.invalidate('frames', 'timeline', 'inspector'); SB.toast(plan.drop ? `Frames in timeline order; ${plan.drop} unused frame${plan.drop > 1 ? 's' : ''} removed. Undo brings ${plan.drop > 1 ? 'them' : 'it'} back.` : 'Frames put in the order they play.'); return true;
  };
  // ---------- between frames
  // Frame library (frames picked with keyframes): a "frame" keyframe with k.morph = an ease name morphs from its frame to
  // the next keyframe's frame over the whole time between the two keys, with that ease. Played frames (loop, once…) use the
  // layer setting o.morph = { mode: 'morph' | 'fade', dur: seconds, ease } at the start of each frame.
  /** While a drawing's frame is changing: { a: the frame it leaves, b: the frame it goes to, u: 0…1 eased, mode }, else null. */
  F.change = (o, lt, after) => {
    if (!o.frames || o.frames.length < 2) return null;
    const cm = SB.controls && SB.controls.frameMorph && SB.controls.frameMorph(o, lt); if (cm) return Object.assign(cm, { mode: 'morph' }); // a controller morphing between frames
    if (o.play === 'library') {
      const tr = o.tracks && o.tracks.frame; if (!tr || tr.length < 2) return null; const n = o.frames.length, val = k => U.clamp(Math.round(k.v), 0, n - 1);
      let j = -1; for (let q = tr.length - 1; q >= 0; q--) if (tr[q].t <= lt + 6e-4) { j = q; break; }
      if (j < 0 || j >= tr.length - 1 || !tr[j].morph) return null; const k = tr[j], k2 = tr[j + 1], a = val(k), b = val(k2); if (a === b) return null;
      const fn = SB.tracks.easeOf({ e: k.morph, bz: k.mbz, bzp: k.mbzp, ep: k.mep }); return { a, b, u: fn(U.clamp((lt - k.t) / Math.max(1e-6, k2.t - k.t), 0, 1)), mode: 'morph', t0: k.t, t1: k2.t };
    }
    const m = o.morph; if (!m || !m.mode || m.mode === 'cut') return null; const dur = Math.max(0.01, m.dur ?? 0.25);
    const fps = o.fps || 8, i = Math.floor((lt + (o.phase || 0)) * fps + 1e-6), t0 = i / fps - (o.phase || 0); if (t0 <= 1e-6 && o.play === 'once') return null;
    const a = F.index(o, t0 - 1e-4);
    if (lt < t0 || (lt - t0 >= dur && !after)) return null; const b = F.index(o, lt); if (a == null || a === b) return null;
    const E = SB.tracks.EASES[m.ease || 'smooth'] || SB.tracks.EASES.smooth; return { a, b, u: lt - t0 >= dur ? 1 : E.fn(U.clamp((lt - t0) / dur, 0, 1)), mode: m.mode };
  };
  /** Older files: a frame-library drawing with a layer-wide morph gets it on its keyframes instead. */
  F.morphToKeys = o => {
    if (o.play !== 'library' || !o.morph || !o.morph.mode || o.morph.mode === 'cut') return; const tr = o.tracks && o.tracks.frame;
    if (tr) tr.forEach((k, j) => { const nx = tr[j + 1]; if (nx && Math.round(nx.v) !== Math.round(k.v)) k.morph = o.morph.ease || 'smooth'; });
    delete o.morph;
  };
  // morphing lines: strokes pair up one to one (same count, same kinds); lines and outlines are resampled to the same
  // number of points, bezier paths split their longest curves until both have as many. Anything else crossfades.
  const kind = s => s.er ? 'er' : s.f ? 'f' : s.b ? 'b' : 'l';
  function resample(pts, N, closed) {
    const P = []; for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]); if (closed && P.length) P.push(P[0]); if (P.length < 2) return Array.from({ length: N }, () => P[0] || [0, 0]).flat();
    const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const tot = L[L.length - 1] || 1, out = [];
    for (let k = 0, j = 1; k < N; k++) { const d = tot * k / (closed ? N : N - 1); while (j < L.length - 1 && L[j] < d) j++; const s = (d - L[j - 1]) / Math.max(1e-9, L[j] - L[j - 1]); out.push(P[j - 1][0] + (P[j][0] - P[j - 1][0]) * s, P[j - 1][1] + (P[j][1] - P[j - 1][1]) * s); }
    return out;
  }
  /** Split curve k of a path sub in half (de Casteljau). */
  function splitSeg(p, k) {
    const o = 6 * k, [x0, y0, x1, y1, x2, y2, x3, y3] = p.slice(o, o + 8), m = (a, b) => (a + b) / 2;
    const ax = m(x0, x1), ay = m(y0, y1), bx = m(x1, x2), by = m(y1, y2), cx = m(x2, x3), cy = m(y2, y3), dx = m(ax, bx), dy = m(ay, by), ex = m(bx, cx), ey = m(by, cy), fx = m(dx, ex), fy = m(dy, ey);
    p.splice(o + 2, 6, ax, ay, dx, dy, fx, fy, ex, ey, cx, cy, x3, y3);
  }
  function grow(p, segs) { p = p.slice(); while ((p.length - 2) / 6 < segs) { let best = 0, bl = -1; for (let k = 0; k < (p.length - 2) / 6; k++) { const o = 6 * k, l = Math.hypot(p[o + 6] - p[o], p[o + 7] - p[o + 1]); if (l > bl) { bl = l; best = k; } } splitSeg(p, best); } return p; }
  function pairOf(x, y) {
    const k = kind(x); if (k !== kind(y) || k === 'er') return null;
    if (k === 'l') { const N = Math.max(2, Math.max(x.pts.length, y.pts.length) / 2); return { k, x, y, A: resample(x.pts, N, false), B: resample(y.pts, N, false) }; }
    if (k === 'f') { if (x.loops.length !== y.loops.length) return null; const A = [], B = []; x.loops.forEach((l, i) => { const N = Math.max(3, Math.max(l.length, y.loops[i].length) / 2); A.push(resample(l, N, true)); B.push(resample(y.loops[i], N, true)); }); return { k, x, y, A, B }; }
    if (x.subs.length !== y.subs.length || x.subs.some((s, i) => !!s.cl !== !!y.subs[i].cl)) return null;
    const A = [], B = []; x.subs.forEach((s, i) => { const n = Math.max((s.p.length - 2) / 6, (y.subs[i].p.length - 2) / 6), a = grow(s.p, n); A.push(a); B.push(s.cl ? align(a, grow(y.subs[i].p, n)) : grow(y.subs[i].p, n)); }); return { k, x, y, A, B };
  }
  /** A closed outline b turned to start where a starts (and run the same way round), so a morph doesn't twist through itself. */
  function align(a, b) {
    const n = (b.length - 2) / 6; if (n < 2) return b;
    const segs = []; for (let k = 0; k < n; k++) segs.push(b.slice(6 * k, 6 * k + 8));
    const anchors = p => { const r = []; for (let k = 0; k < n; k++) r.push([p[6 * k], p[6 * k + 1]]); return r; }, area = q => q.reduce((t, c, i) => { const d = q[(i + 1) % q.length]; return t + c[0] * d[1] - d[0] * c[1]; }, 0);
    const mid = q => q.reduce((m, c) => [m[0] + c[0] / q.length, m[1] + c[1] / q.length], [0, 0]);
    const qa = anchors(a); let sg = segs; if (area(qa) * area(anchors(b)) < 0) sg = segs.slice().reverse().map(z => [z[6], z[7], z[4], z[5], z[2], z[3], z[0], z[1]]);
    const qb = sg.map(z => [z[0], z[1]]), ca = mid(qa), cb = mid(qb); let best = 0, bd = Infinity;
    for (let r = 0; r < n; r++) { let d = 0; for (let k = 0; k < n; k++) { const P = qa[k], Q = qb[(k + r) % n]; d += (P[0] - ca[0] - Q[0] + cb[0]) ** 2 + (P[1] - ca[1] - Q[1] + cb[1]) ** 2; } if (d < bd) { bd = d; best = r; } }
    const R = sg.slice(best).concat(sg.slice(0, best)), out = [R[0][0], R[0][1]]; R.forEach(z => out.push(z[2], z[3], z[4], z[5], z[6], z[7])); return out;
  }
  // the cache key covers where the points are, not only how many: moving a shape on one frame must change its morph
  const sumOf = a => { let t = a.length; for (let i = 0; i < a.length; i++) t = (t * 31 + Math.round(a[i] * 10)) % 1000000007; return t; };
  const cache = new WeakMap(), sig = st => st.map(s => s.pts ? sumOf(s.pts) : s.loops ? s.loops.map(sumOf).join('.') : s.subs ? s.subs.map(b => sumOf(b.p)).join('.') : 0).join('|');
  // ---------- smart morph (the default): strokes pair up by where they are and how big (not by their order), closed
  // loops start at the matching spot, and a part that turned or grew turns and grows as it morphs, keeping its shape on the
  // way, instead of every point sliding straight to the point with the same number. Layer setting o.morphMode = 'points'
  // keeps the old way (by order and point number).
  const ptsOf = a => { const r = []; for (let i = 0; i + 1 < a.length; i += 2) r.push([a[i], a[i + 1]]); return r; }, flat = q => q.flat();
  const cenOf = a => { let x = 0, y = 0; const n = a.length / 2 || 1; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; } return [x / n, y / n]; };
  /** Fit B onto A with a turn and a size (Procrustes): the turn th, size sc, and how far apart the shapes stay without the turn (r0) and with it (rR), 0 = the same shape. */
  function fit(A, B) {
    const ca = cenOf(A), cb = cenOf(B); let aa = 0, bb = 0, sxx = 0, sxy = 0;
    for (let i = 0; i + 1 < A.length && i + 1 < B.length; i += 2) { const ax = A[i] - ca[0], ay = A[i + 1] - ca[1], bx = B[i] - cb[0], by = B[i + 1] - cb[1]; aa += ax * ax + ay * ay; bb += bx * bx + by * by; sxx += ax * bx + ay * by; sxy += ax * by - ay * bx; }
    const d = Math.sqrt(aa * bb); if (!(d > 1e-6)) return { ca, cb, th: 0, sc: 1, r0: 0, rR: 0, flat: true };
    const th = Math.atan2(sxy, sxx); return { ca, cb, th, sc: U.clamp(Math.sqrt(bb / aa), 0.02, 50), r0: 2 - 2 * sxx / d, rR: 2 - 2 * Math.hypot(sxx, sxy) / d };
  }
  const turnCost = th => 0.05 * (th / Math.PI) ** 2;
  /** Turning is worth it only when it keeps the shape a lot better than sliding the points. */
  const turns = f => !f.flat && Math.abs(f.th) > 0.02 && f.rR + turnCost(f.th) < 0.5 * f.r0 - 0.01;
  const cyc = (q, r) => q.slice(r).concat(q.slice(0, r));
  const area = q => q.reduce((t, c, i) => { const d = q[(i + 1) % q.length]; return t + c[0] * d[1] - d[0] * c[1]; }, 0);
  /** The start of closed loop qb (points, same count as qa) that lines it up best with qa: as it is, or turned if that keeps the shape much better. */
  function bestStart(qa, qb) {
    const n = qa.length; if (n < 3) return 0; const ca = cenOf(flat(qa)), cb = cenOf(flat(qb));
    const A = qa.map(p => [p[0] - ca[0], p[1] - ca[1]]), B = qb.map(p => [p[0] - cb[0], p[1] - cb[1]]); let aa = 0, bb = 0; A.forEach(p => aa += p[0] * p[0] + p[1] * p[1]); B.forEach(p => bb += p[0] * p[0] + p[1] * p[1]);
    const d = Math.sqrt(aa * bb); if (!(d > 1e-6)) return 0; const step = Math.max(1, Math.floor(n / 96)); // long loops: every few points first, then the ones near the best
    const score = r => { let sxx = 0, sxy = 0; for (let k = 0; k < n; k += step) { const a = A[k], b = B[(k + r) % n]; sxx += a[0] * b[0] + a[1] * b[1]; sxy += a[0] * b[1] - a[1] * b[0]; } const dd = d / step, th = Math.atan2(sxy, sxx); return { r0: 2 - 2 * sxx / dd, rR: 2 - 2 * Math.hypot(sxx, sxy) / dd + turnCost(th) }; };
    const pick = rs => { let bN = rs[0], bR = rs[0], vN = Infinity, vR = Infinity; for (const r of rs) { const c = score(r); if (c.r0 < vN) { vN = c.r0; bN = r; } if (c.rR < vR) { vR = c.rR; bR = r; } } return { bN, bR, vN, vR }; };
    const all = []; for (let r = 0; r < n; r += step) all.push(r); let b = pick(all);
    if (step > 1) { const near = c => { const r = []; for (let k = -step; k <= step; k++) r.push(((c + k) % n + n) % n); return r; }; const fN = pick(near(b.bN)), fR = pick(near(b.bR)); b = { bN: fN.bN, vN: fN.vN, bR: fR.bR, vR: fR.vR }; }
    return b.vR < 0.5 * b.vN - 0.01 ? b.bR : b.bN;
  }
  /** Open line, or loop? A hand-drawn line that ends where it started counts as a loop. */
  const closedLine = s => { const p = s.pts, n = p.length; if (n < 8) return false; let L = 0; for (let i = 2; i < n; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return Math.hypot(p[n - 2] - p[0], p[n - 1] - p[1]) <= Math.max((s.s || 2) * 1.5, L * 0.06); };
  const ones = () => Array(48).fill(1), rot48 = (w, f) => { const r = Math.round(f * w.length) % w.length; return cyc(w, (r + w.length) % w.length); };
  /** Resample a hand-drawn loop to n points (no repeat of the first at the end). */
  const loopPts = (pts, n) => { const p = pts.slice(), m = p.length; if (m >= 4 && Math.hypot(p[m - 2] - p[0], p[m - 1] - p[1]) < 1e-6) p.length = m - 2; return resample(p, n, true); };
  /** One stroke on each frame, lined up: lists of point arrays A and B (same lengths), extras (widths, closed loops). */
  function smartPair(x, y) {
    const k = kind(x); if (k !== kind(y) || k === 'er') return null;
    if (k === 'l') {
      const cl = closedLine(x) && closedLine(y), N = U.clamp(Math.round(Math.max(x.pts.length, y.pts.length) / 2), cl ? 12 : 2, 1200);
      if (cl) { let qa = ptsOf(loopPts(x.pts, N)), qb = ptsOf(loopPts(y.pts, N)), rev = false; if (area(qa) * area(qb) < 0) { qb = qb.reverse(); rev = true; } const r = bestStart(qa, qb); qb = cyc(qb, r);
        let wb = x.wp || y.wp ? (y.wp || ones()).slice() : null; if (wb) { if (rev) wb.reverse(); wb = rot48(wb, r / N); }
        return { k, x, y, A: [flat(qa)], B: [flat(qb)], cl: true, wa: x.wp || y.wp ? (x.wp || ones()) : null, wb }; }
      const A = resample(x.pts, N, false), B = resample(y.pts, N, false), Bv = ptsOf(B).reverse().flat(), f1 = fit(A, B), f2 = fit(A, Bv), sc = f => Math.min(f.r0, f.rR + turnCost(f.th)), rv = sc(f2) < 0.5 * sc(f1) - 0.06; // keep the drawing direction (a turned line turns, even half way round) unless that way round really doesn't fit
      const wb = x.wp || y.wp ? (y.wp || ones()).slice() : null; if (wb && rv) wb.reverse();
      return { k, x, y, A: [A], B: [rv ? Bv : B], wa: x.wp || y.wp ? (x.wp || ones()) : null, wb };
    }
    if (k === 'f') { if (x.loops.length !== y.loops.length) return null; const A = [], B = [];
      x.loops.forEach((l, i) => { const N = U.clamp(Math.round(Math.max(l.length, y.loops[i].length) / 2), 12, 1200); let qa = ptsOf(resample(l, N, true)), qb = ptsOf(resample(y.loops[i], N, true)); if (area(qa) * area(qb) < 0) qb = qb.reverse(); qb = cyc(qb, bestStart(qa, qb)); A.push(flat(qa)); B.push(flat(qb)); });
      return { k, x, y, A, B }; }
    if (x.subs.length !== y.subs.length || x.subs.some((s, i) => !!s.cl !== !!y.subs[i].cl)) return null;
    const A = [], B = []; x.subs.forEach((s, i) => { const n = Math.max((s.p.length - 2) / 6, (y.subs[i].p.length - 2) / 6), a = grow(s.p, n); A.push(a); B.push(s.cl ? alignSmart(a, grow(y.subs[i].p, n)) : grow(y.subs[i].p, n)); }); return { k, x, y, A, B };
  }
  /** A closed path b turned to start where it lines up best with a (and run the same way round). */
  function alignSmart(a, b) {
    const n = (b.length - 2) / 6; if (n < 2) return b; const segs = []; for (let k = 0; k < n; k++) segs.push(b.slice(6 * k, 6 * k + 8));
    const anchors = p => { const r = []; for (let k = 0; k < n; k++) r.push([p[6 * k], p[6 * k + 1]]); return r; };
    const qa = anchors(a); let sg = segs; if (area(qa) * area(anchors(b)) < 0) sg = segs.slice().reverse().map(z => [z[6], z[7], z[4], z[5], z[2], z[3], z[0], z[1]]);
    const best = bestStart(qa, sg.map(z => [z[0], z[1]])), R = sg.slice(best).concat(sg.slice(0, best)), out = [R[0][0], R[0][1]]; R.forEach(z => out.push(z[2], z[3], z[4], z[5], z[6], z[7])); return out;
  }
  // a turn-and-size move T, from none (u = 0) to all of it (u = 1)
  const moveAt = (arr, T, u) => { if (!T) return arr; const c = Math.cos(T.th * u), sn = Math.sin(T.th * u), k = Math.pow(T.sc, u), tx = T.ca[0] + (T.cb[0] - T.ca[0]) * u, ty = T.ca[1] + (T.cb[1] - T.ca[1]) * u, out = new Array(arr.length);
    for (let i = 0; i + 1 < arr.length; i += 2) { const dx = arr[i] - T.ca[0], dy = arr[i + 1] - T.ca[1]; out[i] = tx + k * (c * dx - sn * dy); out[i + 1] = ty + k * (sn * dx + c * dy); } return out; };
  const moveBack = (arr, T) => { const c = Math.cos(-T.th), sn = Math.sin(-T.th), k = 1 / T.sc, out = new Array(arr.length);
    for (let i = 0; i + 1 < arr.length; i += 2) { const dx = arr[i] - T.cb[0], dy = arr[i + 1] - T.cb[1]; out[i] = T.ca[0] + k * (c * dx - sn * dy); out[i + 1] = T.ca[1] + k * (sn * dx + c * dy); } return out; };
  const turnOf = (A, B) => { const f = fit(A, B); return turns(f) ? { ca: f.ca, cb: f.cb, th: f.th, sc: f.sc } : null; };
  // where a stroke is and how big, to pair strokes up across frames
  const boxOf = s => { const all = s.pts || (s.loops ? s.loops.flat() : s.subs ? s.subs.flatMap(b => b.p) : []); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i + 1 < all.length; i += 2) { x0 = Math.min(x0, all[i]); x1 = Math.max(x1, all[i]); y0 = Math.min(y0, all[i + 1]); y1 = Math.max(y1, all[i + 1]); } return x0 > x1 ? null : { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, r: Math.max(1, Math.hypot(x1 - x0, y1 - y0)) }; };
  function smartPairs(sa, sb, strict) {
    if (!sa.length || !sb.length || sa.some(s => s.er) || sb.some(s => s.er)) return null;
    const ba = sa.map(boxOf), bb = sb.map(boxOf), all = ba.concat(bb).filter(Boolean); if (!all.length) return null;
    let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity; all.forEach(b => { X0 = Math.min(X0, b.cx - b.r / 2); X1 = Math.max(X1, b.cx + b.r / 2); Y0 = Math.min(Y0, b.cy - b.r / 2); Y1 = Math.max(Y1, b.cy + b.r / 2); }); const D = Math.max(1, Math.hypot(X1 - X0, Y1 - Y0));
    const cand = []; sa.forEach((x, i) => sb.forEach((y, j) => { const a = ba[i], b = bb[j]; if (!a || !b || kind(x) !== kind(y)) return; if (kind(x) === 'f' && x.loops.length !== y.loops.length) return; if (kind(x) === 'b' && (x.subs.length !== y.subs.length || x.subs.some((s, t) => !!s.cl !== !!y.subs[t].cl))) return;
      const c = Math.hypot(a.cx - b.cx, a.cy - b.cy) / D + 0.4 * Math.abs(Math.log(a.r / b.r)) + 0.25 * Math.abs(i / Math.max(1, sa.length - 1) - j / Math.max(1, sb.length - 1)) + (sa.length === sb.length && i === j ? -0.05 : 0); // close by, same size, about the same place in the stack
      if (c < 1.2) cand.push([c, i, j]); }));
    cand.sort((p, q) => p[0] - q[0]); const ia = new Map(), jb = new Set(); for (const [, i, j] of cand) if (!ia.has(i) && !jb.has(j)) { ia.set(i, j); jb.add(j); }
    if (!ia.size || (strict && (ia.size !== sa.length || sa.length !== sb.length))) return null;
    const pairs = []; for (const [i, j] of ia) { const P = smartPair(sa[i], sb[j]); if (!P) { if (strict) return null; continue; } P.ia = i; P.jb = j; pairs.push(P); }
    if (!pairs.length) return null; const used = new Set(pairs.map(P => P.jb)), usedA = new Set(pairs.map(P => P.ia));
    // the whole drawing turned (or grew): it turns as one, about its middle; then each part on its own
    let G = null; if (pairs.length > 1) { G = turnOf(pairs.flatMap(P => P.A.flat()), pairs.flatMap(P => P.B.flat())); }
    for (const P of pairs) { let B = P.B; if (G) B = B.map(b => moveBack(b, G)); P.T = turnOf(P.A.flat(), B.flat()); if (P.T) B = B.map(b => moveBack(b, P.T)); P.Bl = B; P.G = G; }
    const nA = sa.length, nB = sb.length; // strokes only on one frame shrink away or grow in
    sa.forEach((x, i) => { if (!usedA.has(i) && !strict && kind(x) !== 'er') pairs.push({ gone: true, x, ia: i, jb: (i + 0.5) * nB / nA - 0.5, c: boxOf(x) }); });
    sb.forEach((y, j) => { if (!used.has(j) && !strict && kind(y) !== 'er') pairs.push({ born: true, y, jb: j, ia: (j + 0.5) * nA / nB - 0.5, c: boxOf(y) }); });
    pairs.smart = true; return pairs;
  }
  const shrink = (s, k, c) => { const r = Object.assign({}, s), sc = a => a.map((v, i) => (i % 2 ? c.cy : c.cx) + (v - (i % 2 ? c.cy : c.cx)) * k);
    if (s.pts) r.pts = sc(s.pts); if (s.loops) { r.loops = s.loops.map(sc); delete r.seed; delete r.links; } if (s.subs) r.subs = s.subs.map(b => Object.assign({}, b, { p: sc(b.p) })); if (s.s) r.s = s.s * Math.max(0.05, k); return r; };
  /** Can frames a and b morph? Returns the paired strokes (cached), or null (they crossfade). opt: { mode: 'smart' | 'points', strict: every stroke has a partner (Lottie) }. */
  F.morphPairs = (sa, sb, opt) => {
    const mode = opt && opt.mode === 'points' ? 'points' : 'smart', strict = !!(opt && opt.strict);
    let m = cache.get(sa); if (!m) cache.set(sa, m = new WeakMap()); const key = mode + (strict ? '!' : '') + sig(sa) + ':' + sig(sb); let hit = m.get(sb); if (!hit) m.set(sb, hit = {}); if (key in hit) return hit[key];
    let pairs = null; if (mode === 'smart') pairs = smartPairs(sa, sb, strict);
    else if (sa.length === sb.length && sa.length) { pairs = sa.map((x, i) => pairOf(x, sb[i])); if (pairs.some(p => !p)) pairs = null; }
    for (const k in hit) delete hit[k]; hit[key] = pairs; return pairs;
  };
  const mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u), col = (a, b, u) => typeof a === 'string' && typeof b === 'string' && /^#[0-9a-f]{6}$/i.test(a) && /^#[0-9a-f]{6}$/i.test(b) ? U.lerpColor(a, b, u) : (u < 0.5 ? a : b), num = (a, b, u) => typeof a === 'number' && typeof b === 'number' ? a + (b - a) * u : (u < 0.5 ? a : b);
  const pmix = (a, b, u) => a === b ? a : a == null || b == null ? (u < 0.5 ? a : b) : SB.paint ? SB.paint.mix(a, b, u) : col(a, b, u);
  /** The strokes part-way (u) from one frame to the next. */
  F.morphAt = (pairs, u) => {
    if (!pairs.smart) return pairs.map(P => {
      const s = Object.assign({}, u < 0.5 ? P.x : P.y);
      if (P.k === 'l') { s.pts = mix(P.A, P.B, u); s.s = num(P.x.s, P.y.s, u); s.c = pmix(P.x.c, P.y.c, u); }
      else if (P.k === 'f') { s.loops = P.A.map((l, i) => mix(l, P.B[i], u)); s.c = pmix(P.x.c, P.y.c, u); delete s.seed; delete s.links; }
      else { s.subs = P.A.map((p, i) => ({ p: mix(p, P.B[i], u), cl: P.x.subs[i].cl })); s.c = pmix(P.x.c, P.y.c, u); s.fc = pmix(P.x.fc, P.y.fc, u); /* gradients blend too */ s.s = num(P.x.s, P.y.s, u); if (P.x.op != null || P.y.op != null) s.op = num(P.x.op ?? 1, P.y.op ?? 1, u); }
      return s;
    });
    const out = pairs.map(P => {
      if (P.gone || P.born) { const k = P.gone ? 1 - u : u; return k <= 0.001 || !P.c ? null : { s: shrink(P.gone ? P.x : P.y, k, P.c), ia: P.ia, jb: P.jb }; }
      const arr = P.A.map((a, i) => moveAt(moveAt(mix(a, P.Bl[i], u), P.T, u), P.G, u)), s = Object.assign({}, u < 0.5 ? P.x : P.y);
      if (P.k === 'l') { s.pts = P.cl ? arr[0].concat(arr[0].slice(0, 2)) : arr[0]; s.s = num(P.x.s, P.y.s, u); s.c = pmix(P.x.c, P.y.c, u); if (P.wa) s.wp = mix(P.wa, P.wb, u).map(v => Math.round(v * 1000) / 1000); else delete s.wp; }
      else if (P.k === 'f') { s.loops = arr; s.c = pmix(P.x.c, P.y.c, u); delete s.seed; delete s.links; }
      else { s.subs = arr.map((p, i) => ({ p, cl: P.x.subs[i].cl })); s.c = pmix(P.x.c, P.y.c, u); s.fc = pmix(P.x.fc, P.y.fc, u); s.s = num(P.x.s, P.y.s, u); if (P.x.op != null || P.y.op != null) s.op = num(P.x.op ?? 1, P.y.op ?? 1, u); }
      return { s, ia: P.ia, jb: P.jb };
    }).filter(Boolean);
    const key = u < 0.5 ? 'ia' : 'jb'; return out.sort((a, b) => a[key] - b[key]).map(e => e.s); // stacked as on the frame it is nearer to
  };

  // ---------- shapes with several frames: each frame keeps its own shape (kind, size, corners, fill, outline)
  // The frame on screen is edited through the layer's own values (so every control works as usual); the other frames
  // keep theirs in frame.shp. Switching frames swaps them; each undo step stores them all.
  const SHAPE_KEYS = ['shape', 'w', 'h', 'radius', 'sides', 'fill', 'fillOn', 'stroke', 'strokeW'];
  const pickShape = o => { const r = {}; for (const k of SHAPE_KEYS) if (o[k] !== undefined) r[k] = o[k]; return r; };
  const multiShape = o => o.type === 'shape' && o.frames && o.frames.length > 1;
  /** Keep the layer's values and its frames' shapes in step (call when the shown frame may have changed). */
  F.shapeSync = (list = tree.all()) => {
    for (const o of list) {
      if (!multiShape(o)) { if (o._sfi !== undefined) delete o._sfi; continue; }
      const fi = U.clamp(F.index(o, tree.localTime(o)), 0, o.frames.length - 1);
      if (o._sfi === undefined || !o.frames[o._sfi]) { const f = o.frames[fi]; if (f.shp) Object.assign(o, f.shp); const now = pickShape(o); o.frames.forEach(g => { if (!g.shp) g.shp = Object.assign({}, now); }); o._sfi = fi; continue; } // frames without their own shape yet start with this one
      if (o._sfi === fi) continue;
      o.frames[o._sfi].shp = pickShape(o); // what was edited on the frame we leave
      const f = o.frames[fi]; if (f.shp) Object.assign(o, f.shp); else f.shp = pickShape(o);
      o._sfi = fi;
    }
  };
  /** The shape of the frame shown at lt when that isn't the one on screen (exports, thumbnails, playback ahead). Animated values keep their keyframes. */
  F.shapeView = (o, lt) => {
    if (!multiShape(o)) return null; const fi = F.index(o, lt); if (fi === o._sfi) return null; const f = o.frames[fi]; if (!f || !f.shp) return null;
    let out = null; for (const k in f.shp) if (!TR.animated(o, k)) (out || (out = {}))[k] = f.shp[k]; return out;
  };
  /** The view v as frame i of shape o (its own shape on that frame). */
  F.shapeAt = (o, i, v) => { if (!multiShape(o) || i === o._sfi) return v; const f = o.frames[i]; if (!f || !f.shp) return v; const r = Object.assign({}, v); for (const k in f.shp) if (!TR.animated(o, k)) r[k] = f.shp[k]; return r; };
  SB.beforeCommit.push(() => { for (const o of tree.all()) if (multiShape(o) && o._sfi !== undefined && o.frames[o._sfi]) o.frames[o._sfi].shp = pickShape(o); });
  SB.on('time', () => F.shapeSync()); SB.on('restore', () => F.shapeSync());
})(window.SB);

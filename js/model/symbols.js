/* Symbols: one kind of box for shots, characters, props and anything you reuse (like symbols in Animate).

   A symbol is a group with its own time (o.seq, see tree.js: move and trim it like one clip, double-click it to work
   inside) that is always in the Library (S.doc.rigs, an entry with sym: true). Every copy of it, in any screen or
   inside other symbols, is linked: what you change inside one copy (drawings, layers, the rig, controllers, the
   animation inside) goes into the Library and into every other copy, live, as you work (before each undo step).

   What each copy keeps for itself: where it is, its size and turn, its name, its own time (start, length, trim),
   and its own keyframes from outside. Keyframes from outside: while you are not inside a symbol, changing something
   inside it (dragging one of its controllers, posing its rig) is stored on the copy, not inside: o.tracks['ov:<layer key>:<value>']
   (and o.ov[...] for a value that is set but not keyed). They win over the keyframes inside, so every copy can move
   differently with the same insides. Inside the symbol you see the insides as they are (its copy's keys from outside rest).

   Settings, shared by every copy: showRig / showCtl ('always' | 'selected' | 'never', default 'selected': its bones and
   controllers show on the stage only while the symbol is selected), and from0 (a copy's own: trimming its start
   doesn't cut into it, its insides always start from their 0). Tags live on the Library entry (entry.tags).

   SB.symbols: isSym, entered, outer, shows, ensure, entryOf, copies, spread, duplicate, separate, migrate, flatten… */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, TR = SB.tracks, tree = SB.tree, h = U.h, W = SB.w;
  const lib = () => SB.rigLib, Sc = SB.screens, Tp = SB.templates;
  const isSym = o => !!o && o.type === 'group' && !!o.seq;
  const keyOf = o => o.link || o.id;
  const list = () => (S.doc.rigs = S.doc.rigs || []);
  const walk = (l, fn) => { for (const o of l) { fn(o); if (o.children) walk(o.children, fn); } };
  const linkAll = o => { if (!o.link) o.link = o.id; (o.children || []).forEach(linkAll); };
  const MODES = [['always', 'Always'], ['selected', 'When selected'], ['never', 'Never']];
  // a copy's own: where it is and how it is turned, its name, its keyframes from outside (its time is the copy's own too: templates.js OWN)
  const TOP_OWN = ['x', 'y', 'rot', 'scale', 'scx', 'scy', 'ax', 'ay', 'opacity', 'vis', 'name', 'hidden', 'locked', 'ov', 'from0', 'tlColor', 'tlTint', 'start', 'dur', 'inPoint', 'parts', 'phase', 'tracks', 'showProps', 'collapsed', 'refOnly'];

  /** Is the symbol g open (you are working inside it, or inside something in it)? */
  function entered(g) { for (let q = tree.ctx(); q; q = tree.parentOf(q)) if (q === g) return true; return false; }
  /** The outermost symbol around o that you are not inside: the one you see as a whole, whose copy holds o's keys from outside. */
  function outer(o) { const a = tree.ancestors(o); for (let i = a.length - 1; i >= 0; i--) if (isSym(a[i]) && !entered(a[i])) return a[i]; return null; }

  // ---------- keyframes from outside
  let off = 0, flat = false; // off: reading the inside's own value; flat: an export has put them inside for now
  const ovKey = (o, id) => 'ov:' + keyOf(o) + ':' + id;
  const hasOv = (g, key) => !!((g.tracks && g.tracks[key] && g.tracks[key].length) || (g.ov && key in g.ov) || (g._pend && g._pend.v[key] !== undefined));
  const anyOv = g => !!((g.ov && Object.keys(g.ov).length) || Object.keys(g.tracks || {}).some(k => k.startsWith('ov:')) || (g._pend && Object.keys(g._pend.v).some(k => k.startsWith('ov:'))));
  // which layers have a symbol with keys from outside around them (rebuilt when the document changes)
  let seen = -1, seenObjs = null, owners = new Map();
  function index() {
    if (seen === SB.stamp && seenObjs === S.objects) return; seen = SB.stamp; seenObjs = S.objects; owners = new Map();
    (function w(l, chain) { for (const o of l) { if (chain.length) owners.set(o, chain); if (o.children) w(o.children, isSym(o) && anyOv(o) ? chain.concat([o]) : chain); } })(S.objects, []);
  }
  const gTime = (g, o, lt) => tree.localTime(g, tree.mainAt(o, lt));
  /** The value from outside for o's id at o's local time lt, or undefined. The outermost copy wins. */
  TR.symOver = (o, id, lt) => {
    if (off || flat) return undefined; index(); const ch = owners.get(o); if (!ch) return undefined;
    const key = ovKey(o, id);
    for (const g of ch) { if (entered(g) || !hasOv(g, key)) continue; return TR.value(g, key, gTime(g, o, lt)); }
    return undefined;
  };
  /** Where a change to o's id goes: the copy outside (or null: on o itself, as usual). */
  TR.symRedirect = (o, id) => {
    if (off || flat || S.exporting || id.startsWith('ov:') || !tree.find(o.id)) return null;
    const g = outer(o); return g && g !== o ? g : null;
  };
  const findIn = (g, key) => { let r = null; walk(g.children || [], x => { if (!r && keyOf(x) === key) r = x; }); return r; };
  TR.prefix('ov', {
    get(g, parts) { const key = 'ov:' + parts.join(':'); if (g.ov && key in g.ov) return g.ov[key]; const x = findIn(g, parts[0]); if (!x) return 0;
      off++; try { return TR.value(x, parts.slice(1).join(':'), tree.localTime(x)); } finally { off--; } }, // not set from outside yet: what it is inside
    set(g, parts, v) { (g.ov || (g.ov = {}))['ov:' + parts.join(':')] = v; },
  });
  /** Stop a value of a copy being set from outside (its keys and value go; the inside shows again). */
  function clearOv(g, key) { if (g.tracks) delete g.tracks[key]; if (g.ov) { delete g.ov[key]; if (!Object.keys(g.ov).length) delete g.ov; } if (g._pend) delete g._pend.v[key]; SB.bump(); }

  // ---------- what shows on the stage
  /** Do o's bones (what 'rig') or controllers ('ctl') show? true / false, or null: no symbol decides (as usual). */
  function shows(o, what) {
    const g = outer(o); if (!g) return null;
    const m = (what === 'rig' ? g.showRig : g.showCtl) || 'selected'; if (m === 'always') return true; if (m === 'never') return false;
    return tree.selected().some(x => x === g || tree.isDesc(x, g));
  }

  // ---------- the Library: every symbol has an entry, and its copies follow it
  const entryOf = o => { const k = o && keyOf(o); return k ? list().find(e => e.sym && e.link === k) || null : null; };
  /** A clean master: no keyframes from outside, no copy-only things. */
  function master(g) { const c = U.deep(g); c.tracks = {}; delete c.ov; delete c._pend; delete c.parts; delete c.phase; c.inPoint = 0; c.showProps = false; c.collapsed = true; return c; }
  /** Make sure g (a symbol) has its Library entry. */
  function ensure(g, name) {
    if (!isSym(g)) return null; linkAll(g); let e = entryOf(g); if (e) return e;
    e = { id: 'rl' + U.uid(), name: name || g.name, link: keyOf(g), objects: [master(g)], w: S.project.w, h: S.project.h, at: Date.now(), sym: true, tags: [] };
    list().push(e); return e;
  }
  /** Every copy of an entry, in every screen: [{ o, list, screen }]. */
  function copies(e, all = true) {
    if (!e) return []; Sc.sync(); const out = [], scs = Sc.list();
    for (const sc of scs) { if (sc.editOf && !all) continue; const objs = sc.id === S.scr ? S.objects : sc.objects || [];
      (function w(l) { for (const o of l) { if (isSym(o) && o.link === e.link) out.push({ o, list: l, screen: sc }); if (o.children) w(o.children); } })(objs); }
    return out;
  }
  let cntAt = -1; const cnt = new Map();
  const count = e => { if (cntAt !== SB.stamp) { cntAt = SB.stamp; cnt.clear(); } if (!cnt.has(e)) cnt.set(e, copies(e, false).length); return cnt.get(e); };
  /** Make copy d the same inside as master m: its layers, drawings, rig, controllers and the keyframes inside. Layers keep their
      ids where they already were (by link), so selections and links between them stay; d keeps its own place, time and keys from outside. */
  function mirror(m, d) {
    const had = new Map(); walk(d.children || [], x => had.set(keyOf(x), x.id));
    const kids = U.deep(m.children || []), idMap = new Map();
    walk(kids, x => { const k = keyOf(x); x.link = k; const nid = had.get(k) || U.uid(); idMap.set(x.id, nid); x.id = nid; });
    Tp.remapRefs(kids, idMap); d.children = kids;
    for (const k of Object.keys(m)) if (k !== 'id' && k !== 'link' && k !== 'children' && !TOP_OWN.includes(k)) d[k] = U.deep(m[k]);
    for (const k of Object.keys(d)) if (!(k in m) && k !== 'id' && k !== 'link' && k !== 'children' && !TOP_OWN.includes(k) && k[0] !== '_') delete d[k];
  }
  /** Copy what is inside the entry into every copy (but src). */
  function spread(e, src) {
    const m = e.objects[0]; let n = 0; if (!m) return 0;
    for (const c of copies(e)) { if (c.o === src) continue; mirror(m, c.o); n++; }
    tree.reindex(); SB.bump(); return n;
  }
  /** g changed inside: it becomes the entry, and every other copy follows. */
  const lastPush = new WeakMap();
  function pushFrom(g) {
    const e = ensure(g); if (!e) return; const m = master(g), sig = JSON.stringify(m, (k, v) => k[0] === '_' || TOP_OWN.includes(k) ? undefined : v);
    if (lastPush.get(g) === sig && e._sig === sig) return; lastPush.set(g, sig); e._sig = sig;
    e.objects = [m]; e.at = Date.now(); spread(e, g);
  }
  /** The symbols being changed now: the open one (and the ones around it), and any a selected layer is inside. */
  function sources() {
    const out = []; const add = g => { if (isSym(g) && !out.includes(g)) out.push(g); };
    for (let q = tree.ctx(); q; q = tree.parentOf(q)) add(q);
    tree.selected().forEach(o => tree.ancestors(o).forEach(add));
    return out; // innermost first: an outer symbol takes in the inner one's update
  }
  let busy = false;
  SB.beforeCommit.push(() => { if (busy || flat || S.exporting) return; busy = true; try { walk(S.objects, o => { if (isSym(o) && !entryOf(o)) ensure(o); }); sources().forEach(pushFrom); } finally { busy = false; } }); // every symbol is in the Library

  // ---------- making, copying, separating
  /** A group's insides start at 0 on its own clock (plain groups' layers live on their parent's clock). */
  function makeSeq(g) {
    if (g.seq) return g; const d = g.start || 0;
    (function shift(l) { for (const x of l) { x.start = U.r3(x.start - d); if (x.parts) x.parts.forEach(p => p.a = U.r3(p.a - d)); if (x.children && !x.seq) shift(x.children); } })(g.children || []);
    g.seq = true; g.inPoint = 0; g.collapsed = true; return g;
  }
  /** g (and everything in it) gets links of its own: a new symbol. Keys set on g from outside (and on symbols around it)
      follow its layers to their new links, so nothing set from outside is lost. */
  function relink(g) {
    const map = new Map(); walk([g], x => { const old = keyOf(x); x.link = x.id; if (old !== x.link) map.set(old, x.link); });
    const fix = k => { if (!k.startsWith('ov:')) return k; const p = k.split(':'); return map.has(p[1]) ? ['ov', map.get(p[1]), ...p.slice(2)].join(':') : k; };
    const redo = o => { if (o.tracks) for (const k of Object.keys(o.tracks)) { const n = fix(k); if (n !== k) { o.tracks[n] = o.tracks[k]; delete o.tracks[k]; } }
      if (o.ov) for (const k of Object.keys(o.ov)) { const n = fix(k); if (n !== k) { o.ov[n] = o.ov[k]; delete o.ov[k]; } }
      if (o._pend) for (const k of Object.keys(o._pend.v)) { const n = fix(k); if (n !== k) { o._pend.v[n] = o._pend.v[k]; delete o._pend.v[k]; } } };
    redo(g); tree.ancestors(g).forEach(a => { if (isSym(a)) redo(a); }); return map;
  }
  /** A linked copy of symbol g next to it (Duplicate). */
  function duplicate(g, asNew) {
    ensure(g); const c = U.deep(g); Sc.remapIds([c]); delete c.ov; c.tracks = U.deep(g.tracks || {});
    if (asNew) { c.name = g.name + ' (new)'; } else c.name = g.name;
    const off = 40; (c.tracks.x || []).forEach(k => k.v += off); (c.tracks.y || []).forEach(k => k.v += off); c.x += off; c.y += off;
    const l = tree.listOf(g); l.splice(l.indexOf(g), 0, c); tree.reindex();
    if (asNew) relink(c);
    if (asNew) { const e0 = entryOf(g), e = ensure(c, c.name); if (e0) e.tags = (e0.tags || []).slice(); }
    tree.select([c.id]); SB.commit(); SB.toast(asNew ? `${c.name}: a new symbol of its own, in the Library too.` : `Another copy of ${g.name}. Change one inside and every copy follows.`); return c;
  }
  /** Make a unique symbol: g stops following its symbol and becomes a new one in the Library (same insides, its keys from outside kept). */
  function separate(g) {
    const e0 = entryOf(g); relink(g); const e = ensure(g, g.name + (e0 && e0.name === g.name ? ' (unique)' : '')); if (e0) e.tags = (e0.tags || []).slice();
    SB.commit(); SB.toast(`${g.name} is a unique symbol now, with its own place in the Library. Changes to it don't reach the other copies any more.`);
  }
  /** Keys from outside whose layer can't be found (older “Duplicate as a new symbol” lost them): find the layer they were for
      at the same place in another copy of the same insides, and point them at this copy's layer. */
  function repair() {
    let n = 0; Sc.sync();
    const byLink = new Map(); const index = l => walk(l || [], x => { if (!byLink.has(keyOf(x))) byLink.set(keyOf(x), x); });
    Sc.list().forEach(sc => index(sc.id === S.scr ? S.objects : sc.objects)); list().forEach(e => index(e.objects));
    const pathIn = (g, x) => { const p = []; let cur = x; while (cur && cur !== g) { const par = (function find(l, parent) { for (const y of l) { if (y === cur) return parent; if (y.children) { const r = find(y.children, y); if (r) return r; } } return null; })([g], null); if (!par) return null; p.unshift(par.children.indexOf(cur)); cur = par; } return cur === g ? p : null; };
    const topOf = x => { for (const e of list()) { let hit = null; walk(e.objects, y => { if (y === x) hit = e.objects[0]; }); if (hit) return hit; } let top = null; Sc.list().forEach(sc => walk(sc.id === S.scr ? S.objects : sc.objects || [], y => { if (!top && isSym(y)) { let f = false; walk([y], z => { if (z === x) f = true; }); if (f) top = y; } })); return top; };
    Sc.list().forEach(sc => walk(sc.id === S.scr ? S.objects : sc.objects || [], g => {
      if (!isSym(g)) return; const keys = [...Object.keys(g.tracks || {}), ...Object.keys(g.ov || {})].filter(k => k.startsWith('ov:'));
      for (const k of keys) {
        const p = k.split(':'); if (findIn(g, p[1])) continue; const was = byLink.get(p[1]); if (!was) continue; const top = topOf(was); if (!top) continue;
        const path = pathIn(top, was); if (!path) continue; let x = g; for (const i of path) { x = x && x.children && x.children[i]; } if (!x || x.type !== was.type) continue;
        const nk = ['ov', keyOf(x), ...p.slice(2)].join(':'); if (g.tracks && g.tracks[k]) { g.tracks[nk] = g.tracks[k]; delete g.tracks[k]; } if (g.ov && k in g.ov) { g.ov[nk] = g.ov[k]; delete g.ov[k]; } n++;
      }
    }));
    return n;
  }

  // ---------- older projects: shots and Library objects become symbols (once)
  function migrate() {
    const d = S.doc; if (!d) return; if (d.symV >= 1) { if (d.symV < 2) { repair(); d.symV = 2; } return; } Sc.sync(); const scs = Sc.list(), lists = scs.map(sc => sc.id === S.scr ? S.objects : sc.objects || []);
    // Library objects: one group stays one (it gets its own time), several layers are put in one
    for (const e of list()) {
      if (e.sym) continue; const tops = new Set(e.objects.map(keyOf)), one = e.objects.length === 1 && e.objects[0].type === 'group';
      if (one) { makeSeq(e.objects[0]); for (const l of lists) walk(l, o => { if (o.type === 'group' && o.link === e.link) makeSeq(o); }); }
      else {
        const cx = (e.w || S.project.w) / 2, cy = (e.h || S.project.h) / 2, G = makeSeq(tree.makeGroup(U.deep(e.objects), e.name, cx, cy, true)); G.link = G.id;
        for (const l of lists) (function w(L) {
          for (let i = 0; i < L.length; i++) {
            if (!tops.has(L[i].link)) { if (L[i].children) w(L[i].children); continue; }
            let j = i; const got = new Set(); while (j < L.length && tops.has(L[j].link) && !got.has(L[j].link)) { got.add(L[j].link); j++; }
            const run = L.splice(i, j - i), g = makeSeq(tree.makeGroup(run, e.name, cx, cy, true)); g.link = G.link; L.splice(i, 0, g);
          }
        })(l);
        e.objects = [G]; e.link = G.link;
      }
      e.objects = [master(e.objects[0])]; e.sym = true; e.tags = e.tags || [];
      // older copies kept their own animation inside: it becomes their keys from outside, so nothing they did is lost
      const mk = new Map(); walk(e.objects[0].children || [], x => mk.set(keyOf(x), x));
      scs.forEach((sc, si) => { const cs = []; walk(lists[si], o => { if (isSym(o) && o.link === e.link) cs.push(o); }); if (!cs.length) return;
        Sc.with(sc, () => cs.forEach(g => walk(g.children || [], x => { const mx = mk.get(keyOf(x)); if (!mx) return;
          for (const id of Object.keys(x.tracks || {})) { const mine = JSON.stringify(x.tracks[id]), theirs = JSON.stringify((mx.tracks || {})[id] || null); if (mine === theirs || !x.tracks[id].length) continue;
            g.tracks['ov:' + keyOf(x) + ':' + id] = x.tracks[id].map(k => Object.assign({}, k, { t: U.r3(tree.localTime(g, tree.mainAt(x, k.t))) })); } }))); });
    }
    // shots: each becomes a symbol with its own entry
    for (const l of lists) walk(l, o => { if (isSym(o)) ensure(o); });
    repair(); d.symV = 2; tree.reindex();
  }

  /** An entry from elsewhere (an example file, an older project) as a symbol: one group with its own time. */
  function adopt(e) {
    if (!e || e.sym) return e; const one = e.objects.length === 1 && e.objects[0].type === 'group';
    const G = one ? makeSeq(e.objects[0]) : makeSeq(tree.makeGroup(U.deep(e.objects), e.name, (e.w || S.project.w) / 2, (e.h || S.project.h) / 2, true));
    if (!one) G.name = e.name; linkAll(G); e.link = keyOf(G); e.objects = [master(G)]; e.sym = true; e.tags = e.tags || []; e.at = e.at || Date.now(); return e;
  }

  // ---------- exports: keys from outside go inside for the export, and come back after
  /** Put every copy's keys from outside onto its insides (as an export reads them). Returns a function that undoes it. */
  function flatten() {
    Sc.sync(); const back = [];
    for (const sc of Sc.list()) {
      const objs = sc.id === S.scr ? S.objects : sc.objects || []; const todo = [];
      walk(objs, g => { if (isSym(g) && anyOv(g)) todo.push(g); });
      if (!todo.length) continue;
      Sc.with(sc, () => {
        for (const g of todo.reverse()) { // inner ones first, so an outer copy's keys win
          const keys = new Set([...Object.keys(g.tracks || {}), ...Object.keys(g.ov || {})].filter(k => k.startsWith('ov:')));
          for (const key of keys) {
            const parts = key.split(':'), x = findIn(g, parts[1]), id = parts.slice(2).join(':'); if (!x) continue;
            back.push({ o: x, tracks: U.deep(x.tracks || {}), base: { [id]: TR.base(x, id) }, id });
            const tr = g.tracks && g.tracks[key];
            if (tr && tr.length) x.tracks[id] = tr.map(k => Object.assign({}, k, { t: U.r3(tree.localTime(x, tree.mainAt(g, k.t))) }));
            else { delete x.tracks[id]; TR.setBase(x, id, g.ov[key]); }
          }
          back.push({ g, tracks: U.deep(g.tracks || {}), ov: g.ov });
          for (const k of keys) delete g.tracks[k]; delete g.ov;
        }
      });
    }
    flat = true; SB.bump();
    return () => { for (let i = back.length - 1; i >= 0; i--) { const b = back[i]; if (b.g) { b.g.tracks = b.tracks; if (b.ov) b.g.ov = b.ov; } else { b.o.tracks = b.tracks; TR.setBase(b.o, b.id, b.base[b.id]); } } flat = false; SB.bump(); };
  }

  // ---------- the panel: a symbol's settings and its controls from outside
  const ctrlsIn = g => { const out = []; walk(g.children || [], x => { if (x.type === 'null' && !x.hidden) out.push(x); }); return out; };
  /** One controller as you can set it from outside: a slider (or a list of its points), and a key button. */
  function controlRow(g, c) {
    const C = SB.controls, motion = C.motion(c), RX = C.RX(c), RY = C.RY(c), rx = c.rx ?? c.x, ry = c.ry ?? c.y, ltg = tree.localTime(g);
    const kx = ovKey(c, 'x'), ky = ovKey(c, 'y'), vx = TR.value(g, kx, ltg), vy = TR.value(g, ky, ltg), keyed = TR.animated(g, kx) || TR.animated(g, ky), set = hasOv(g, kx) || hasOv(g, ky);
    const put = (x, y) => { if (x != null) TR.set(g, kx, U.r1(x)); if (y != null) TR.set(g, ky, U.r1(y)); SB.commit(); };
    const pct = (v, r0, R) => Math.round(U.clamp((v - r0) / Math.max(1e-6, R), -1, 1) * 100);
    const slider = (label, v, r0, R, axis) => W.row(label, W.range(pct(v, r0, R), { min: -100, max: 100, label: `${c.name}: ${label}`, input: p => { TR.set(g, axis === 'x' ? kx : ky, U.r1(r0 + p / 100 * R)); SB.bump(); }, change: () => SB.commit() }));
    const pts = (c.points || []).length ? c.points : null; let body;
    if (pts) { const u = (vx - rx) / RX, v = (vy - ry) / RY; let best = 0; pts.forEach((p, i) => { if (Math.hypot(p.u - u, p.v - v) < Math.hypot(pts[best].u - u, pts[best].v - v)) best = i; });
      body = [W.row('Shows', W.select(String(best), pts.map((p, i) => [String(i), p.name || `Point ${i + 1}`]), i => { const p = pts[+i]; put(rx + p.u * RX, motion === 'x' ? null : ry + p.v * RY); }, `${c.name}: which point`))]; }
    else body = [motion !== 'y' ? slider(motion === 'x' ? 'Amount' : 'Across', vx, rx, RX, 'x') : null, motion !== 'x' ? slider(motion === 'y' ? 'Amount' : 'Up–down', vy, ry, RY, 'y') : null];
    const ids = motion === 'x' ? [kx] : motion === 'y' ? [ky] : [kx, ky], here = ids.some(k => TR.keyAt(g.tracks[k], ltg));
    const keyBtn = W.iconBtn('key', here ? 'Remove this copy’s keyframe here' : 'Add a keyframe here, on this copy (not inside)', () => { const lt = tree.localTime(g); ids.forEach(k => { const kk = TR.keyAt(g.tracks[k], lt); if (here) { if (kk) TR.remove(g, k, kk); } else TR.put(g, k, lt, TR.value(g, k, lt)); }); SB.commit(); }, 'sm' + (here ? ' on' : ''));
    const reset = set ? W.iconBtn('undo', 'Back to how it moves inside (drop this copy’s keys for it)', () => { clearOv(g, kx); clearOv(g, ky); SB.commit(); }, 'sm') : null;
    return h('div.sym-ctl', null, h('div.sym-ctl-h', null, h('span', { html: SB.icon('ctrl') }), h('b', null, c.label || c.name), keyed ? h('small.sym-tag', null, 'keyed here') : set ? h('small.sym-tag', null, 'set here') : null, h('span.spacer'), reset, keyBtn), ...body.filter(Boolean));
  }
  /** Tags of an entry as chips, with a way to add one. */
  function tagChips(e, redraw) {
    const all = allTags(), add = async () => { const v = await SB.dialog.prompt('Add a tag', 'A word to find it by in the Library: Character, Prop, Scene…', ''); const t = v && v.trim(); if (!t) return; e.tags = [...new Set([...(e.tags || []), t])]; SB.commit(); redraw && redraw(); };
    return h('div.sym-tags', null, ...(e.tags || []).map(t => h('span.sym-chip', null, t, h('button', { type: 'button', title: `Take the tag ${t} off`, 'aria-label': `Remove tag ${t}`, html: SB.icon('x'), onclick: () => { e.tags = e.tags.filter(x => x !== t); SB.commit(); redraw && redraw(); } }))),
      ...all.filter(t => !(e.tags || []).includes(t)).slice(0, 6).map(t => h('button.sym-chip.add', { type: 'button', title: `Tag it ${t}`, onclick: () => { e.tags = [...(e.tags || []), t]; SB.commit(); redraw && redraw(); } }, '+ ' + t)),
      h('button.sym-chip.add', { type: 'button', onclick: add, title: 'A new tag' }, '+ New tag'));
  }
  const SUGGEST = ['Character', 'Prop', 'Scene'];
  function allTags() { const s = new Set(SUGGEST); list().forEach(e => (e.tags || []).forEach(t => s.add(t))); return [...s]; }
  /** The inspector's Symbol section (outside it). */
  function section(o, sec) {
    const e = ensure(o), n = count(e), setAll = (k, v) => { copies(e).forEach(c => { if (v == null) delete c.o[k]; else c.o[k] = v; }); SB.commit(); };
    const out = [sec('Symbol', [
      h('p.hint', null, n > 1 ? `One of ${n} linked copies of “${e.name}”. Change it inside and they all change; each copy keeps its own place, time and keyframes from outside.` : `“${e.name}” is in the Library. Place more copies from there: change one inside and they all change.`),
      W.row('Start, length', W.num(o.start, { step: 0.05, min: 0, label: 'Start', change: v => { o.start = U.r3(Math.max(0, v)); SB.commit(); } }), W.num(o.dur, { step: 0.05, min: 0.1, label: 'Length', change: v => { o.dur = U.r3(Math.max(0.1, v)); SB.commit(); } })),
      W.row('', W.check(!!o.from0, 'Always start from 0', v => { if (v) { o.from0 = true; o.inPoint = 0; } else delete o.from0; SB.commit(); }, 'Trimming its start doesn’t cut into it: what is inside always plays from its beginning')),
      o.from0 ? null : W.row('Trim start', W.num(o.inPoint || 0, { step: 0.05, min: 0, label: 'Trim start', change: v => { o.inPoint = U.r3(Math.max(0, v)); SB.commit(); } })),
      W.row('Show rig', W.select(o.showRig || 'selected', MODES, v => setAll('showRig', v === 'selected' ? null : v), 'When its bones show on the stage (from outside)')),
      W.row('Show controls', W.select(o.showCtl || 'selected', MODES, v => setAll('showCtl', v === 'selected' ? null : v), 'When its controllers show on the stage (from outside)')),
      W.row('', W.check(!!o.pickIn, 'Select its layers from outside', v => setAll('pickIn', v || null))),
      o.pickIn ? h('p.hint', null, 'A click on the stage picks the layer inside it under the pointer (pick the whole symbol from its row in the timeline). Moving one keys this copy, not inside.') : null,
      W.row('', W.check(!!o.drawIn, 'Draw on its layers from outside', v => setAll('drawIn', v || null))),
      h('p.hint', null, o.drawIn ? 'Brushes, the eraser and fills work on a layer of it you selected, without opening it. Every copy gets the change.' : 'Off: to draw on its layers, double-click to open it.'),
      W.row('Tags', tagChips(e, () => SB.invalidate('inspector'))),
      h('div.row.btns', null, W.btn('Open', () => tree.enter(o), { cls: 'sm primary', icon: 'shot', title: 'Work inside it (double-click it does the same)' }), W.btn('Fit to its layers', () => SB.ops.fitShot(o), { cls: 'sm ghost' }),
        W.btn('Make a unique symbol', () => separate(o), { cls: 'sm ghost', title: 'This copy stops following the others: a new symbol in the Library, with its keyframes kept' }))])];
    const cs = ctrlsIn(o); if (cs.length) out.push(sec('Controls', [h('p.hint', null, 'Move them here or on the stage: the keyframes go on this copy, not inside.'), ...cs.map(c => controlRow(o, c))]));
    return out;
  }

  // ---------- the timeline: a symbol's controls (and anything else set from outside) as rows of its own
  SB.timeline.extraGroups.push(o => {
    if (!isSym(o)) return null; const props = [], C = SB.controls;
    for (const c of ctrlsIn(o)) { const m = C.motion(c); if (m !== 'y') props.push({ id: ovKey(c, 'x'), label: `${c.label || c.name}${m === 'x' ? '' : ' ←→'}` }); if (m !== 'x' && !(c.points && c.points.length && m === 'x')) props.push({ id: ovKey(c, 'y'), label: `${c.label || c.name}${m === 'y' ? '' : ' ↑↓'}` }); }
    const known = new Set(props.map(p => p.id));
    Object.keys(o.tracks || {}).filter(k => k.startsWith('ov:') && !known.has(k)).forEach(k => { const p = k.split(':'), x = findIn(o, p[1]); props.push({ id: k, label: `${x ? x.name : '?'} · ${p.slice(2).join(':')}` }); });
    return props.length ? { title: 'Controls (this copy)', key: 'sym-ctl', props } : null;
  });

  /** Symbol g's insides moved later by need on its clock (its start was made earlier than its beginning): its other copies
      start that much later on the clock too, so they look as they did (copies set to Always start from 0 get the new start). */
  function shifted(g, need) { const e = entryOf(g); if (!e || !need) return; copies(e).forEach(c => { if (c.o !== g && !c.o.from0) c.o.inPoint = U.r3((c.o.inPoint || 0) + need); }); }
  SB.symbols = { shifted, isSym, entered, outer, shows, ensure, entryOf, copies, count, spread, pushFrom, duplicate, separate, relink, repair, migrate, adopt, flatten, makeSeq, section, tagChips, allTags, clearOv, ovKey, master, MODES };
})(window.SB);

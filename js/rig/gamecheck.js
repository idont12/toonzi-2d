/* Game check: in a project made for game engines (S.project.target 'game'), what the Unity and Godot exports
   (js/io/engines.js, unity.js, godot.js) can't carry, found early in the editor.

   What the engines carry:
     animations   per frame: where each layer, group and bone is (position, rotation, scale), its opacity, the drawing
                  frame it shows, shown or hidden, particles on or off. A layer's picture is drawn once per drawing
                  frame, so keyframes on its looks (colors, shape sizes, outline width…) don't play there. Words or a
                  number that change, effects the engine can't make and warp grids go frame by frame (they work).
     controllers  a grid of poses (the controller at each spot): the same moves, plus opacity, frame and shown or
                  hidden (these three take the nearest spot). Colors, sizes, text, effect settings and particle
                  settings can't follow a controller there.
   Collisions: each controller writes whole values on the layer (its position, rotation or scale as one), after the
   animation plays. Two controllers on the same one fight (the last wins) or, two that add with no animation setting
   it again each frame, pile up; an Exact link
   (or opacity, frame, shown) set by a controller hides the layer's keyframes on that value.

   In video mode nothing here runs. SB.gamecheck = { on, carried, chan, lostOf, all, guard, guardTl, drop, open, … } */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, TR = SB.tracks, tree = SB.tree, h = U.h;
  const C = () => SB.controls;
  const on = () => !!SB.targets && SB.targets.get() === 'game';

  // ---------- what a controller can carry into the engines
  const CARRY = new Set([...TR.TRANSFORM, 'frame', 'vis', 'warp', 'turnX', 'turnY', 'ctrl:on']);
  const BONE = /^(bone|bonebend|bonex|boney|bonesx|bonesy):(.+)$/;
  /** Can a controller change value P of layer o in Unity and Godot? */
  const carried = (o, P) => (o.type === 'particles' && (P === 'opacity' || P === 'vis')) ? false : CARRY.has(P) || BONE.test(P) || /^cn:[^:]+:amt$/.test(P);
  /** Can keyframes on P play there (plain animation: some go frame by frame, which works)? */
  const keyCarried = (o, P) => carried(o, P) || ['text', 'num', 'emitOn', 'lnSp', 'lnAmt', 'vis', 'opacity'].includes(P) || /^(fx|cn|phys|ctrl):/.test(P);
  /** The value the engine moves as one: 'pos', 'rot', 'scale', 'alpha', 'frame', 'shown', 'warp' or a bone's 'b:<id>:rot|pos|scale'. */
  function chan(P) {
    if (P === 'x' || P === 'y' || P === 'ax' || P === 'ay') return 'pos'; if (P === 'rot') return 'rot'; if (P === 'scale' || P === 'scx' || P === 'scy') return 'scale';
    if (P === 'opacity') return 'alpha'; if (P === 'frame') return 'frame'; if (P === 'vis') return 'shown'; if (P === 'warp' || P === 'turnX' || P === 'turnY') return 'warp';
    const m = BONE.exec(P); if (m) return `b:${m[2]}:${m[1] === 'bone' || m[1] === 'bonebend' ? 'rot' : m[1] === 'bonex' || m[1] === 'boney' ? 'pos' : 'scale'}`;
    return null;
  }
  /** Values a controller sets outright in the engines, even an On top link (they take the nearest spot). */
  const ABS = new Set(['alpha', 'frame', 'shown', 'warp']);
  const CH = { pos: 'position', rot: 'rotation', scale: 'size', alpha: 'opacity', frame: 'frame', shown: 'shown or hidden', warp: 'grid shape' };
  const chanLabel = (o, ch) => { const m = /^b:(.+):(\w+)$/.exec(ch); if (!m) return CH[ch] || ch; const b = (o.bones || []).find(x => x.id === m[1]); return `${b ? b.name : 'bone'} ${{ rot: 'turn', pos: 'position', scale: 'size' }[m[2]]}`; };
  /** A value's name as the timeline shows it. */
  function label(o, P) {
    try { const def = SB.types.get(o.type); for (const g of SB.timeline.propGroups(o)) for (const p of g.props) if (p.id === P) return g.title === 'Transform' || g.title === def.label || g.title === 'Frames' ? p.label : `${g.title} ${p.label.toLowerCase()}`; } catch (e) { /* no timeline yet */ }
    const m = BONE.exec(P); if (m) return chanLabel(o, chan(P));
    if (P.startsWith('fx:')) { const e = (o.effects || []).find(x => x.id === P.split(':')[1]), d = e && SB.effects.get(e.type); return (d ? d.label : 'Effect') + ' ' + P.split(':')[2]; }
    return P;
  }
  const names = (o, list) => list.map(P => label(o, P)).join(', ');
  const SIZE = new Set(['w', 'h', 'radius', 'strokeW', 'fontSize', 'boxW', 'boxH', 'outlineW']);
  /** What to do instead, for values that can't go. */
  function advice(list) {
    const out = new Set();
    for (const P of list) {
      if (TR.type(P) === 'color') out.add('For colors: draw each color as a frame and let the controller pick the frame, or stack two layers and fade one with opacity.');
      else if (P === 'text' || P === 'num') out.add('For words: one text layer per word, shown or hidden (or faded) by the controller.');
      else if (SIZE.has(P)) out.add('For sizes: use Scale or Stretch instead.');
      else if (P.startsWith('fx:')) out.add('For effects: use opacity or frames instead.');
      else out.add('Use moves, turns, sizes, opacity, frames or bones instead.');
    }
    return [...out].join(' ');
  }

  // ---------- what each link drives
  /** Values link L changes (a timeline link: what it keys). */
  const linkProps = L => L.tl ? C().tlProps(L) : C().varying(L);
  /** Values of link L that can't follow its controller in the engines. */
  const lostOf = (o, L) => linkProps(L).filter(P => !carried(o, P));
  const ctrlOf = (o, L) => { const c = tree.find(L.ctrl); return c && c !== o && !L.off ? c : null; };
  const adds = L => !!L.tl || (L.space || 'global') === 'local';
  const varies = t => !!t && t.length > 1 && new Set(t.map(k => JSON.stringify(k.v))).size > 1;
  /** Values keyed on o (that change), in its own keys and in the screen's other actions. */
  function keyedProps(o) {
    const out = new Set(); for (const P in o.tracks || {}) if (varies(o.tracks[P])) out.add(P);
    const A = S.project && S.project.actions, k = o.link || o.id;
    if (A && A.list) A.list.forEach(a => { const tr = a.tracks && a.tracks[k]; if (tr) for (const P in tr) if (varies(tr[P])) out.add(P); });
    return [...out];
  }

  /** Everything on the screen you work on (or a list of layers) that won't work in the engines:
      lost:  [{ o, c, L, props }]   values a controller drives that the engines can't change
      clash: [{ key, o, ch, ctrls, keys, kind: 'ctrls' | 'keys', msg, tip }]   things that fight over one value
      keys:  [{ o, props }]   keyframes on looks the engines can't play (the layer is drawn once, as it first looks) */
  function all(list) {
    const res = { lost: [], clash: [], keys: [] }, objs = list ? tree.all(list) : tree.all();
    for (const o of objs) {
      const by = new Map(); // channel → [{ c, L, P }]
      for (const L of o.drv || []) {
        const c = ctrlOf(o, L); if (!c) continue; const ps = linkProps(L), lost = ps.filter(P => !carried(o, P));
        if (lost.length) res.lost.push({ o, c, L, props: lost });
        ps.forEach(P => { const ch = carried(o, P) && chan(P); if (!ch) return; if (!by.has(ch)) by.set(ch, []); by.get(ch).push({ c, L, P }); });
      }
      const kp = keyedProps(o), kLost = kp.filter(P => !keyCarried(o, P)); if (kLost.length && o.type !== 'null') res.keys.push({ o, props: kLost });
      for (const [ch, ds] of by) {
        const ctrls = [...new Map(ds.map(d => [d.c.id, d.c])).values()], cl = chanLabel(o, ch), setting = ds.some(d => !adds(d.L)) || ABS.has(ch), who = ctrls.map(c => c.name);
        const moving = kp.some(P => chan(P) === ch) || ctrls.some(c => keyedProps(c).some(P => P === 'x' || P === 'y')); // animated there: the animation sets it again each frame, so two that add don't pile up
        if (ctrls.length > 1 && (setting || !moving)) res.clash.push({ key: `${o.id}|${ch}|c|${ctrls.map(c => c.id).sort().join(',')}`, o, ch, ctrls, keys: [], kind: 'ctrls',
          msg: setting ? `${who.join(' and ')} both set ${o.name}’s ${cl}: in Unity and Godot they fight (the last one wins).` : `${who.join(' and ')} both add to ${o.name}’s ${cl}: in Unity and Godot, with nothing else animating it, their changes pile up and drift.`,
          tip: 'Let one controller drive it, or put the layer in a group and let the other controller move the group.' });
        const ks = kp.filter(P => chan(P) === ch), hard = ctrls.filter(c => ds.some(d => d.c === c && (!adds(d.L) || ABS.has(ch))));
        if (ks.length && hard.length) res.clash.push({ key: `${o.id}|${ch}|k|${hard.map(c => c.id).sort().join(',')}`, o, ch, ctrls: hard, keys: ks, kind: 'keys',
          msg: `${hard.map(c => c.name).join(' and ')} set${hard.length > 1 ? '' : 's'} ${o.name}’s ${cl} outright in Unity and Godot, so its keyframes on ${names(o, ks)} stop playing there.`,
          tip: ABS.has(ch) ? `Key the ${cl} of a group around the layer instead, or let the controller do it.` : 'Set the link to On top (Controls › Adds), or put the keyframes on a group around the layer.' });
      }
    }
    return res;
  }
  const count = A => A.lost.length + A.clash.length + A.keys.length;

  // ---------- prevent: a point or a controller timeline can't record what the engines can't change
  const differs = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) > 1e-3 : JSON.stringify(a) !== JSON.stringify(b);
  /** Saving point values p of link L (old: the point it replaces, snap: the layer before editing): values the engines can't
      change keep what the link had. Returns a note for the toast, or ''. */
  function guard(o, L, p, old, snap) {
    if (!on()) return ''; const others = L.states.filter(s => s !== old); if (!others.length) return ''; const out = [];
    const ref = others.find(s => s.slot === 'center') || others[0];
    for (const P of Object.keys(p)) {
      if (carried(o, P)) continue; const was = old && old.p[P] !== undefined ? old.p[P] : (ref.p[P] !== undefined ? ref.p[P] : others.map(s => s.p[P]).find(v => v !== undefined));
      if (was === undefined) { if (snap && snap[P] !== undefined && differs(p[P], snap[P])) out.push(P); delete p[P]; continue; } // the other points don't have it: it stays the layer's own
      if (differs(p[P], was)) { p[P] = U.deep(was); out.push(P); }
    }
    return out.length ? `Not saved: ${names(o, out)} can’t follow a controller in a game engine. ${advice(out)}` : '';
  }
  /** Closing a controller's timeline: keys the engines can't play from it are left out. Returns their names. */
  function guardTl(o, L, tk = 'tracks') {
    if (!on()) return []; const out = [];
    for (const P of Object.keys(L[tk] || {})) if (!carried(o, P)) { out.push(`${o.name} ${label(o, P).toLowerCase()}`); delete L[tk][P]; }
    return out;
  }
  /** Take values out of a link for good (a timeline link: their keys). */
  function drop(o, L, props) {
    if (L.tl) { props.forEach(P => { delete (L.tracks || {})[P]; delete (L.tracksY || {})[P]; }); if (!C().tlProps(L).length) { o.drv = o.drv.filter(x => x !== L); if (!o.drv.length) delete o.drv; } }
    else { L.states.forEach(s => props.forEach(P => delete s.p[P])); L.cut = [...new Set((L.cut || []).concat(props))]; if (L.ignore) { L.ignore = L.ignore.filter(x => !props.includes(x)); if (!L.ignore.length) delete L.ignore; } L._rbf = null; }
    SB.commit(); SB.toast(`Removed ${names(o, props)} from ${o.name}’s controller.`);
  }

  // ---------- show it
  const W = () => SB.w;
  const pick = (o, close) => h('button.linkbtn', { type: 'button', title: 'Select it', onclick: () => { close && close(); tree.select([o.id]); } }, o.name);
  /** One line of the list. */
  function item(kind, A, close) {
    if (kind === 'lost') return h('div.gc-it', null, h('p.hint.warn', null, pick(A.o, close), ` · ${A.c.name} changes ${names(A.o, A.props)}: a game engine can’t.`), h('p.hint', null, advice(A.props)),
      h('div.row.btns', null, W().btn('Remove them from the controller', () => { drop(A.o, A.L, A.props); refresh(); }, { cls: 'sm' })));
    if (kind === 'clash') return h('div.gc-it', null, h('p.hint.warn', null, pick(A.o, close), ' · ', A.msg), h('p.hint', null, A.tip), h('div.row.btns', null, ...A.ctrls.map(c => W().btn(c.name, () => { close && close(); tree.select([c.id]); }, { cls: 'sm ghost', icon: 'ctrl', title: 'Select this controller' }))));
    return h('div.gc-it', null, h('p.hint.warn', null, pick(A.o, close), ` · keyframes on ${names(A.o, A.props)}: game engines draw the layer once, as it first looks, so these don’t play.`), h('p.hint', null, advice(A.props).replace(/let the controller pick the frame/, 'key the frame shown')));
  }
  let dlg = null, box = null;
  function body(close) {
    const A = all(), parts = [];
    if (A.clash.length) parts.push(h('h3', null, `Fight over one value (${A.clash.length})`), ...A.clash.map(x => item('clash', x, close)));
    if (A.lost.length) parts.push(h('h3', null, `Controllers changing what an engine can’t (${A.lost.length})`), ...A.lost.map(x => item('lost', x, close)));
    if (A.keys.length) parts.push(h('h3', null, `Keyframes an engine can’t play (${A.keys.length})`), ...A.keys.map(x => item('keys', x, close)));
    if (!parts.length) parts.push(h('p.hint', null, 'Everything on this screen works in Unity and Godot.'));
    return parts;
  }
  function refresh() { if (box && box.isConnected) box.replaceChildren(...body(() => dlg && dlg.close())); SB.invalidate('inspector'); }
  /** The Game check window: everything on this screen that won't work in the engines, each with a way to fix it. */
  function open() {
    box = h('div.gc-list', { style: { maxHeight: '60vh', overflow: 'auto' } });
    dlg = SB.dialog.sheet([h('h2', null, 'Game check'), h('p.sub', null, 'What won’t work the same in Unity and Godot on this screen. Click a name to select it.'), box,
      h('div.sheet-actions', null, W().btn('Done', () => dlg.close(), { cls: 'primary' }))], { size: 'mid' });
    refresh(); return dlg;
  }
  /** In the controller's panel (game projects): what it drives that won't work, and fights with others. */
  function ctrlBlock(c) {
    if (!on()) return null; const A = all(), lost = A.lost.filter(x => x.c === c), cl = A.clash.filter(x => x.ctrls.includes(c)), n = count(A);
    return h('div.fxitem.ctl-game', null, h('div.hd', null, h('b', null, 'Game check')),
      ...cl.map(x => item('clash', x)), ...lost.map(x => item('lost', x)),
      !cl.length && !lost.length ? h('p.hint', null, 'What it drives works in Unity and Godot.') : null,
      h('div.row.btns', null, W().btn(n ? `Check the whole screen (${n})…` : 'Check the whole screen…', open, { cls: 'sm ghost', icon: 'game' })));
  }
  /** Under a controller link in the layer's Controls (game projects): values it can't carry there. */
  function linkNote(o, L) {
    if (!on()) return null; const lost = lostOf(o, L); if (!lost.length) return null;
    return h('div.issue-box', null, h('p.hint.warn', null, `Won’t work in a game engine: ${names(o, lost)}. ${advice(lost)}`), W().btn('Remove them', () => drop(o, L, lost), { cls: 'sm' }));
  }
  /** At the top of a layer's panel (game projects): fights over its values, and keyframes the engines can't play. */
  function layerBox(o) {
    if (!on() || o.type === 'null') return null; const A = all([o]), cl = A.clash.filter(x => x.o === o), ks = A.keys.filter(x => x.o === o); // (its own links are listed under Controls)
    if (!cl.length && !ks.length) return null;
    return h('div.issue-box.gc-box', null, ...cl.map(x => h('p.hint.warn', null, x.msg)), ...ks.map(x => h('p.hint.warn', null, `Keyframes on ${names(o, x.props)} don’t play in a game engine (the layer is drawn once).`)),
      W().btn('Game check…', open, { cls: 'sm', icon: 'game' }));
  }
  if (SB.inspector && SB.inspector.top) SB.inspector.top.push(layerBox);

  // ---------- tell: switching to game engines with problems, or making a new fight
  let prevT = null, prevKeys = null, prevObjs = null, said = 0, seen = null;
  /** Toast msg after this change; a message shown by the same change (just now) stays in front of it. */
  const watch = () => { const t = document.getElementById('toast'); if (t && !seen) { seen = new MutationObserver(() => { said = performance.now(); }); seen.observe(t, { childList: true, characterData: true, subtree: true }); } return t; };
  watch();
  const later = msg => setTimeout(() => {
    const t = watch(), cur = t && t.classList.contains('show') && performance.now() - said < 400 ? t.textContent : ''; SB.toast(cur && !cur.includes(msg) ? `${cur} ${msg}` : msg); }, 0);
  SB.on('commit', () => {
    const t = SB.targets ? SB.targets.get() : 'video'; if (t !== 'game') { prevT = t; prevKeys = null; return; }
    watch(); if (S.project.ctlEdit) return; // a controller's timeline is open: the layers' own keys are put aside until Done
    const A = all(), keys = new Set(A.clash.map(x => x.key));
    if (prevT !== 'game') { const n = count(A); if (n) later(`${n} thing${n > 1 ? 's' : ''} won’t work the same in Unity and Godot: see Game check (the chip at the top).`); }
    else if (prevKeys && prevObjs === S.objects) { const fresh = A.clash.filter(x => !prevKeys.has(x.key)); if (fresh.length) later(fresh[0].msg + (fresh.length > 1 ? ` (+${fresh.length - 1} more in Game check)` : '')); }
    prevT = t; prevKeys = keys; prevObjs = S.objects;
  });

  SB.gamecheck = { on, carried, keyCarried, chan, label, advice, lostOf, linkProps, all, count, guard, guardTl, drop, open, ctrlBlock, linkNote, layerBox };
})(window.SB);

/* Touch studio: the layout for phones and drawing tablets, made to feel like FlipaClip and Procreate.
   - a top bar with the menu, Simple / Complex view, the side panel and settings
   - the stage with a floating tool bar of five tool groups (drag its grip: by a side it stands up, at the top or bottom it lies down)
   - the frame strip of the selected layer (one tap switches to the full timeline), then undo, redo, copy and paste at the bottom
   - a side panel that shows one category at a time (Layers, or one part of the layer's settings), picked from a drop-down
   - ⋯ in the tool bar: every tool and action by category; pin any of them to the tool bar
   It turns on by itself on touch screens (S.touch.mode 'auto'), or always ('on') or never ('off'): Settings › Appearance or the logo menu.
   Gestures (js/ui/stage.js): two-finger tap undo (hold: keeps undoing), three-finger tap redo, three-finger swipe down copy and paste,
   four-finger tap hides everything but the drawing, a quick pinch in fits the drawing to the screen, and with a pen fingers move the stage. */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, h = U.h, W = SB.w, tree = SB.tree;
  const app = () => U.$('#app');
  const T = () => (S.touch = Object.assign({ mode: 'auto', view: 'simple', tl: 'frames', pins: [], pick: {}, pen: 'auto', side: 'layers', bar: {} }, S.touch || {}));
  const url = new URLSearchParams(location.search).get('touch');
  const coarse = () => matchMedia('(pointer: coarse)').matches;
  /** The five buttons of the floating tool bar: each one holds a group of tools (tap: use it; tap again or hold: pick the tool inside). */
  const GROUPS = [
    { id: 'brush', label: 'Brushes', tools: ['brush', 'fillbrush', 'pixel', 'pen'] },
    { id: 'eraser', label: 'Eraser', tools: ['eraser'] },
    { id: 'fill', label: 'Fill', tools: ['fill', 'gradient'] },
    { id: 'shape', label: 'Smooth, width and pull', tools: ['smooth', 'width', 'pull'] },
    { id: 'select', label: 'Select', tools: ['select', 'points'] },
  ];
  const DRAW = new Set(['brush', 'fillbrush', 'pixel', 'pen', 'eraser', 'fill', 'gradient', 'smooth', 'width', 'pull']);
  let penSeen = false, sideOpen = false, clean = false;

  const X = SB.tui = {
    GROUPS,
    /** Should the touch studio show? (?touch=1 or ?touch=0 in the address wins, for trying it on a computer.) */
    want() {
      if (app() && app().classList.contains('player')) return false;
      if (url === '1' || url === 'on') return true; if (url === '0' || url === 'off') return false;
      const m = T().mode; return m === 'on' || (m === 'auto' && coarse());
    },
    on: () => !!(SB.layout && SB.layout.tui),
    set(mode) { T().mode = mode; SB.prefs.save(); SB.layout.apply(); SB.invalidate(); },
    toggle() { const v = !X.on(); X.set(v ? 'on' : (coarse() ? 'off' : 'auto')); SB.toast(v ? 'Touch studio: tools on the stage, frames below. Two-finger tap undoes.' : 'The full studio is back.'); },
    view: () => T().view === 'complex' ? 'complex' : 'simple',
    setView(v) { T().view = v; SB.prefs.save(); SB.invalidate('transport', 'tui', 'inspector', 'top'); SB.toast(v === 'complex' ? 'Complex view: keyframes, every setting and the animation tools.' : 'Simple view: drawing, frames and layers.'); },
    landscape: () => innerWidth > innerHeight,
    /** With a pen: fingers move and zoom the stage, only the pen draws (palm rejection). */
    penOnly() { const p = T().pen; return p === 'on' || (p === 'auto' && penSeen); },
    sawPen() { if (!penSeen) { penSeen = true; if (X.on() && T().pen === 'auto') SB.toast('Pen found: the pen draws, fingers move and zoom the stage.'); } },
    fingerPans: () => X.on() && X.penOnly() && DRAW.has(S.tool),
    isClean: () => clean,
    /** Everything but the drawing hides (four-finger tap, or F). */
    toggleClean(v = !clean) { clean = v; app().classList.toggle('tui-clean', v); requestAnimationFrame(() => SB.view.fit()); if (v) SB.toast('Tap with four fingers (or the eye) to bring the tools back.'); },
  };

  // ---------- elements of their own: the bottom bar, the side panel and the floating tool bar
  function ensure() {
    const a = app(); if (!a || U.$('#tuiBar')) return;
    a.appendChild(h('nav.tui-bar', { id: 'tuiBar', 'aria-label': 'Undo, redo, copy and paste' }));
    const cat = h('select.tui-cat', { 'aria-label': 'What the panel shows', onchange: () => { T().side = cat.value; SB.prefs.save(); showSide(); } });
    a.appendChild(h('aside.tui-side', { id: 'tuiSide', 'aria-label': 'Side panel' },
      h('div.tui-side-head', null, cat, W.iconBtn('x', 'Close the panel', () => X.side(false))),
      h('div.tui-side-body', { id: 'tuiSideBody' }, h('div.tui-layers', { id: 'tuiLayers' }))));
    U.$('#stageWrap').appendChild(h('div.tui-tools', { id: 'tuiTools', role: 'toolbar', 'aria-label': 'Tools' }));
    U.$('#stageWrap').appendChild(h('button.tui-unhide', { type: 'button', id: 'tuiUnhide', title: 'Show the tools', 'aria-label': 'Show the tools', html: SB.icon('eye'), onclick: () => X.toggleClean(false) }));
    new ResizeObserver(() => placeBar()).observe(U.$('#stageWrap'));
    // tapping the frame shown again opens its menu (copy, paste, duplicate…), like FlipaClip
    const fb = U.$('#framesBar'); let wasOn = null;
    fb.addEventListener('pointerdown', e => { const b = X.on() && e.target.closest('.th[data-fi]'); wasOn = b && b.classList.contains('on') ? b : null; }, true);
    fb.addEventListener('click', e => { const b = e.target.closest('.th[data-fi]'); if (!X.on() || !b || b !== wasOn || e.target.closest('input')) return; wasOn = null; const r = b.getBoundingClientRect(); setTimeout(() => b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top - 4 })), 0); });
  }
  /** Called by SB.layout.apply when the studio turns on or off: the properties panel moves into the side panel and back. */
  X.place = on => { ensure(); const insp = U.$('#inspector'); if (on) U.$('#tuiSideBody').appendChild(insp); return on; };
  X.side = (v = !sideOpen) => { sideOpen = v; app().classList.toggle('tui-side-open', v); if (v) showSide(); SB.invalidate('top'); };
  X.sideOpen = () => sideOpen;

  // ---------- actions of the bars
  const sel = () => tree.sel();
  const hasFrames = o => !!(o && SB.types.get(o.type).frames && o.frames);
  let lastCopy = '';
  /** Copy: picked keyframes or drawing parts; with a drawing tool, the drawing of this frame; else the selected layers. */
  function copy() {
    const o = sel();
    if (S.selKeys.size || (S.tool === 'points' && S.selStrokes.size)) { lastCopy = 'ops'; return SB.ops.copy(); }
    if (o && tree.selected().length === 1 && DRAW.has(S.tool)) { if (o.type === 'draw') { lastCopy = 'ops'; return SB.ops.copyParts(false, true); } if (hasFrames(o)) { lastCopy = 'frame'; return SB.framesBar.copy(); } }
    if (!tree.selected().length) return SB.toast('Select something to copy, or pick a drawing tool to copy this frame’s drawing.');
    lastCopy = 'ops'; SB.ops.copy();
  }
  function paste() { if (lastCopy === 'frame' && S.frameClip && hasFrames(sel())) return SB.framesBar.paste('over'); SB.ops.paste(); }
  function cut() { const o = sel(); if (o && o.type === 'draw' && DRAW.has(S.tool) && tree.selected().length === 1) { lastCopy = 'ops'; return SB.ops.copyParts(true, true); } lastCopy = 'ops'; SB.ops.cut(); }
  /** Cut, copy, paste and the rest (three-finger swipe down, or hold Copy). */
  X.clipMenu = (x, y) => SB.menu.open(x, y, [{ head: 'Copy and paste' }, { label: 'Cut', run: cut }, { label: 'Copy', icon: 'copy', run: copy }, { label: 'Paste', icon: 'paste', run: paste, disabled: !S.clip && !S.frameClip },
    '-', { label: 'Duplicate', run: () => SB.ops.duplicate(), disabled: !tree.selected().length }, { label: 'Delete', icon: 'trash', run: () => SB.ops.remove(), disabled: !tree.selected().length },
    { label: 'Select all', run: () => tree.select(tree.rootList().map(o => o.id)) }]);
  X.copy = copy; X.paste = paste;
  /** The right-click menu without right-clicking: for the selection (or the picked drawing parts, or the stage). Long-press on the stage opens it too. */
  X.menu = b => { const r = b.getBoundingClientRect(), o = sel(), x = r.left, y = r.top - 6;
    if (o && !(S.tool === 'points' && S.selStrokes.size)) SB.menu.open(x, y, SB.menus.layerItems(o)); else SB.menus.stage({ clientX: x, clientY: y, target: b }); };
  function holdable(b, onHold) { let t = 0; b.addEventListener('pointerdown', () => { clearTimeout(t); t = setTimeout(() => { b._held = true; onHold(b); }, 450); }); ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => clearTimeout(t))); b.addEventListener('click', e => { if (b._held) { b._held = false; e.stopImmediatePropagation(); } }, true); b.addEventListener('contextmenu', e => { e.preventDefault(); clearTimeout(t); onHold(b); }); return b; }
  const big = (icon, label, run, off) => { const b = h('button.tui-act', { type: 'button', title: label, 'aria-label': label, html: SB.icon(icon) + `<span>${label}</span>`, onclick: run }); b.disabled = !!off; return b; };
  function actions(withLabels) {
    const mk = withLabels ? big : (i, l, r, off) => { const b = W.iconBtn(i, l, r); b.disabled = !!off; return b; };
    const c = mk('copy', 'Copy', copy), p = mk('paste', 'Paste', paste, !S.clip && !S.frameClip);
    holdable(c, b => { const r = b.getBoundingClientRect(); X.clipMenu(r.left, r.top - 8); });
    const m = mk('more', 'Menu', e => X.menu(e.currentTarget)); m.title = 'Menu: everything right-click does, for the selected layer (long-press on the stage opens it too)';
    return [mk('undo', 'Undo', SB.undo, !SB.canUndo()), mk('redo', 'Redo', SB.redo, !SB.canRedo()), c, p, m];
  }

  // ---------- top bar
  X.top = (left, right) => {
    const land = X.landscape();
    left.replaceChildren(...(land ? actions(false) : []));
    const seg = W.seg(X.view(), [['simple', 'Simple', 'Simple view: drawing, frames and layers'], ['complex', 'Complex', 'Complex view: keyframes, bones, controllers, effects and every setting']], v => X.setView(v)); seg.classList.add('tui-view');
    right.replaceChildren(seg, W.iconBtn('layers', 'Layers and settings', () => X.side(), sideOpen ? 'on' : ''), W.iconBtn('gear', 'Settings', () => SB.settings.open()));
  };

  // ---------- timeline bar: play, frames, onion skin, + frame, and the switch between the frame strip and the timeline
  X.transport = t => {
    const o = sel(), fr = hasFrames(o), cx = X.view() === 'complex', A = SB.actions;
    const tlv = T().tl === 'tl'; // the timeline: the arrows step one frame of time; the frames: one drawing of the layer
    const step = d => () => { if (!tlv && fr && o.frames.length > 1 && tree.inRange(o)) SB.frames.act(d < 0 ? 'prev' : 'next'); else SB.time.step(d); };
    const play = h('button.play', { type: 'button', id: 'btnPlay', title: 'Play / pause (Space)', 'aria-label': S.playing ? 'Pause' : 'Play', html: SB.icon(S.playing ? 'pause' : 'play'), onclick: SB.time.toggle });
    const tc = h('span.tc', { id: 'tc', title: 'Length and frame rate: tap to change', onclick: () => SB.settings.open('project') });
    const onion = W.iconBtn('onion', S.onion ? 'Onion skin is on' : 'Onion skin: see the frames before and after', () => { S.onion = !S.onion; SB.prefs.save(); SB.invalidate('frames', 'timeline', 'transport'); SB.dirty(); }, S.onion ? 'on' : '');
    const add = h('button.btn.sm.tui-add', { type: 'button', title: fr ? 'Add a new frame after this one' : 'New drawing layer', html: SB.icon('plus') + `<span>${fr ? 'Frame' : 'Drawing'}</span>`, onclick: () => fr ? SB.frames.act('add') : SB.add.drawing() });
    const narrow = t.clientWidth < 560 || innerWidth < 560;
    const mode = W.seg(T().tl, [['frames', narrow ? 'frames' : 'Frames', 'Frames: the drawings of the selected layer'], ['tl', narrow ? 'rows' : 'Timeline', 'Timeline: every layer, keyframes and clips']], v => { T().tl = v; SB.prefs.save(); app().dataset.tuitl = v; SB.invalidate('transport', 'frames', 'timeline'); requestAnimationFrame(() => SB.view.fit()); }); mode.classList.add('ftl');
    const pm = fr ? W.select(o.play || 'loop', SB.PLAY_MODES, v => { o.play = v; if (v === 'library') o.frame = SB.frames.currentIndex(o); SB.commit(); }, 'How the drawing’s frames play: Hold (a Frame key picks each one), Loop, Play once or Ping-pong') : null; if (pm) pm.classList.add('tui-pm');
    const ftools = fr && T().tl === 'frames' ? W.iconBtn('more', 'Frame tools: how the frames play, duplicate, delete, next drawing', () => { app().classList.toggle('tui-fbtools'); SB.invalidate('transport'); requestAnimationFrame(() => SB.view.fit()); }, app().classList.contains('tui-fbtools') ? 'on' : '') : null;
    const key = W.btn('Key', () => SB.ops.addKey(), { cls: 'sm', icon: 'key', title: `Add a keyframe at the playhead for the selected layer (${SB.keys.label('key')})` });
    const auto = W.btn('Auto key', () => { S.autoKey = !S.autoKey; SB.invalidate('transport', 'frames'); SB.toast(S.autoKey ? 'Auto key on: moving, turning or sizing a layer adds a keyframe at the playhead.' : 'Auto key off.'); }, { cls: 'sm' + (S.autoKey ? ' on' : ''), icon: 'autokey', title: S.autoKey ? 'Auto key is on: every change adds a keyframe' : 'Auto key is off: tap so every change adds a keyframe' });
    const act = cx && A && A.inView && A.inView() ? (() => { const ow = A.inView(), c = A.current(ow), b = h('button.btn.sm', { type: 'button', title: 'Actions: idle, walk, jump…', html: SB.icon('rig') + `<span>${U.esc(c ? c.name : 'Actions')}</span>` }); b.onclick = () => { const q = b.getBoundingClientRect(); SB.menu.open(q.left, q.top - 4, A.menuItems(ow)); }; return b; })() : null;
    const back = W.iconBtn('left', tlv || !fr ? 'Back one frame' : 'Previous drawing', step(-1)), fwd = W.iconBtn('right', tlv || !fr ? 'Forward one frame' : 'Next drawing', step(1));
    t.replaceChildren(...[h('span.tui-tp', null, play, back, fwd, tc), h('span.vsep'), onion, add, h('span.tui-anim', null, ...[pm, key, auto, act, ftools].filter(Boolean)), h('span.spacer'), mode].filter(Boolean));
  };

  // ---------- the floating tool bar
  const tool = id => SB.tools.get(id);
  function pickOf(g) {
    let id = T().pick[g.id]; if (!g.tools.includes(id) || !tool(id)) id = g.tools[0];
    const o = sel(); if (g.id === 'brush' && o) { if (o.type === 'pixels' && id !== 'pixel') id = 'pixel'; else if (o.type !== 'pixels' && id === 'pixel') id = 'brush'; } // the brush that fits the layer
    return id;
  }
  const allowed = t => !(t.feature && SB.targets && !SB.targets.allows(t.feature));
  function groupPop(btn, g) {
    const list = h('div.pop-list.toolgrp.tui-grp', null, h('div.pop-head', null, g.label), g.tools.map(tool).filter(Boolean).map(t => h('button' + (S.tool === t.id ? '.on' : ''), { type: 'button', disabled: !allowed(t), html: SB.icon(t.icon) + `<span>${U.esc(t.label)}</span>`,
      onclick: () => { SB.popover.close(); T().pick[g.id] = t.id; SB.prefs.save(); SB.tool.set(t.id); SB.invalidate('tui'); } })));
    SB.popover(btn, list, { side: barDir() === 'v' ? 'right' : 'top' });
  }
  /** Everything you can pin: tools, things to add, animation and view actions. */
  function catalog() {
    const t = (id, cat) => { const x = tool(id); return x && !x.hidden ? { id: 'tool:' + id, cat, icon: x.icon, label: x.label, off: !allowed(x), on: () => S.tool === id, run: () => SB.tool.set(id) } : null; };
    const a = (id, cat, icon, label, run, on) => ({ id: 'act:' + id, cat, icon, label, run, on });
    return [
      ...['brush', 'fillbrush', 'pixel', 'pen', 'eraser', 'fill', 'gradient', 'smooth', 'width', 'pull'].map(id => t(id, 'draw')),
      t('select', 'edit'), t('points', 'edit'), t('hand', 'edit'), a('dup', 'edit', 'copy', 'Duplicate', () => SB.ops.duplicate()), a('del', 'edit', 'trash', 'Delete', () => SB.ops.remove()), a('flipH', 'edit', 'flipH', 'Flip left–right', () => SB.ops.flip ? SB.ops.flip('h') : null),
      a('draw', 'add', 'draw', 'Drawing layer', () => SB.add.drawing()), a('pixlayer', 'add', 'pixlayer', 'Pixel art layer', () => SB.add.pixels()), a('text', 'add', 'text', 'Text', () => SB.place ? SB.place.text() : SB.add.text()),
      a('shape', 'add', 'shape', 'Shape', b => SB.add.shapeMenu(b)), a('particles', 'add', 'particles', 'Particles', b => SB.add.particlesMenu(b)), a('import', 'add', 'import', 'Import', b => SB.add.importMenu(b)), a('voice', 'add', 'mic', 'Record voice', () => SB.voice.start()),
      t('bone', 'anim'), a('human', 'anim', 'rig', 'Human skeleton', () => SB.rigUI && SB.rigUI.addHuman(null)), a('ctrl', 'anim', 'ctrl', 'Controller', () => { const c = SB.controls.make(null); tree.select([c.id]); SB.commit(); }),
      SB.add.warp ? a('warp', 'anim', 'warp', 'Warp grid', () => SB.add.warp(sel())) : null, a('key', 'anim', 'key', 'Add keyframe', () => SB.ops.addKey()), a('autokey', 'anim', 'autokey', 'Auto key', () => { S.autoKey = !S.autoKey; SB.invalidate('transport', 'tui'); }, () => S.autoKey),
      a('record', 'anim', 'rec', 'Record motion', () => SB.record.start()), t('screen', 'anim'),
      a('onion', 'view', 'onion', 'Onion skin', () => { S.onion = !S.onion; SB.prefs.save(); SB.invalidate('frames', 'timeline', 'transport', 'tui'); SB.dirty(); }, () => !!S.onion),
      a('fit', 'view', 'fit', 'Fit to screen', () => SB.view.reset()), a('hide', 'view', 'eyeOff', 'Hide the tools', () => X.toggleClean(true)), a('snap', 'view', 'magnet', 'Snap and guides', () => SB.snapToggle(), () => !!S.snap),
      a('export', 'view', 'export', 'Export', () => SB.exporter.open()),
    ].filter(Boolean);
  }
  const CATS = [['all', 'All'], ['draw', 'Draw'], ['edit', 'Select and edit'], ['add', 'Add'], ['anim', 'Animate'], ['view', 'View']];
  /** ⋯: every tool and action, by category. Tap one to use it; the pin adds it to the tool bar (and takes it off). */
  X.allTools = () => {
    let cat = T().cat || 'all'; const body = h('div.tui-all-grid');
    const fill = () => {
      const pins = T().pins, list = catalog().filter(c => cat === 'all' || c.cat === cat);
      body.replaceChildren(...list.map(c => {
        const pinned = pins.includes(c.id), pin = h('button.tui-pin' + (pinned ? '.on' : ''), { type: 'button', title: pinned ? 'Take it off the tool bar' : 'Add it to the tool bar', 'aria-label': pinned ? `Unpin ${c.label}` : `Pin ${c.label} to the tool bar`, 'aria-pressed': String(pinned), html: SB.icon(pinned ? 'check' : 'plus'),
          onclick: e => { e.stopPropagation(); const p = T().pins; T().pins = pinned ? p.filter(x => x !== c.id) : [...p, c.id]; SB.prefs.save(); SB.invalidate('tui'); fill(); } });
        return h('div.tui-tile' + (c.on && c.on() ? '.on' : '') + (c.off ? '.off' : ''), null, h('button.tui-use', { type: 'button', disabled: !!c.off, html: SB.icon(c.icon) + `<span>${U.esc(c.label)}</span>`, onclick: e => { d.close(); c.run(e.currentTarget); SB.invalidate('tui'); } }), pin);
      }));
    };
    const pick = W.select(cat, CATS.map(([k, v]) => [k, v]), v => { cat = v; T().cat = v; SB.prefs.save(); fill(); }, 'Category');
    const d = SB.dialog.sheet([h('div.tui-all-head', null, h('h2', null, 'All tools'), pick, W.iconBtn('x', 'Close', () => d.close())), h('p.hint', null, 'Tap to use. + adds it to the tool bar, ✓ takes it off.'), body,
      h('div.row.btns', null, W.btn('Gestures', () => { d.close(); X.coach(true); }, { cls: 'sm ghost', icon: 'phone' }), T().pins.length ? W.btn('Unpin all', () => { T().pins = []; SB.prefs.save(); SB.invalidate('tui'); fill(); }, { cls: 'sm ghost' }) : null)], { size: 'tui-all' });
    fill();
  };
  // where the bar sits: an edge of the stage and how far along it (0…1), kept for upright and sideways screens
  const barPos = () => { const k = X.landscape() ? 'l' : 'p', b = T().bar[k]; return b && b.edge ? b : { edge: X.landscape() || innerWidth >= 700 ? 'left' : 'bottom', at: 0.5 }; };
  const barDir = () => { const e = barPos().edge; return e === 'left' || e === 'right' ? 'v' : 'h'; };
  function placeBar(live) {
    const bar = U.$('#tuiTools'), wrap = U.$('#stageWrap'); if (!bar || !X.on() || bar.hidden) return;
    const p = live || barPos(), Wd = wrap.clientWidth, Hd = wrap.clientHeight, cb = U.$('#ctxbar'), m = 10, side = p.edge === 'left' || p.edge === 'right';
    // under the tool options bar, unless that bar is beside it (a narrow options bar in the middle leaves the sides free)
    const cbOn = cb && cb.offsetHeight && !cb.classList.contains('none'), cl = cbOn ? cb.offsetLeft - (getComputedStyle(cb).transform !== 'none' ? cb.offsetWidth / 2 : 0) : 0, cr = cl + (cbOn ? cb.offsetWidth : 0);
    const clear = side && cbOn && (p.edge === 'left' ? cl > 46 + 2 * m + 12 : cr < Wd - 46 - 2 * m - 12), top = cbOn && !clear ? cb.offsetTop + cb.offsetHeight + 8 : m;
    bar.style.maxHeight = side ? Math.max(120, Hd - top - m) + 'px' : ''; bar.style.maxWidth = side ? '' : Math.max(160, Wd - 2 * m) + 'px';
    // standing up on a short screen (a phone held sideways): the buttons go in two columns instead of scrolling
    const n = bar.querySelectorAll('.tui-tool').length, fit = Math.floor((Hd - top - m - 8 - 22) / 48), two = side && n > fit && fit >= 2;
    bar.classList.toggle('cols', two); bar.style.gridTemplateRows = two ? `auto repeat(${Math.ceil(n / 2)}, 46px)` : '';
    const bw = bar.offsetWidth, bh = bar.offsetHeight;
    let x, y;
    if (p.edge === 'left' || p.edge === 'right') { x = p.edge === 'left' ? m : Wd - bw - m; y = U.clamp(p.at * Hd - bh / 2, top, Math.max(top, Hd - bh - m)); }
    else { y = p.edge === 'top' ? top : Hd - bh - m; x = U.clamp(p.at * Wd - bw / 2, m, Math.max(m, Wd - bw - m)); }
    if (live && live.x != null) { x = U.clamp(live.x, 0, Wd - bw); y = U.clamp(live.y, 0, Hd - bh); }
    bar.style.left = Math.round(x) + 'px'; bar.style.top = Math.round(y) + 'px';
  }
  /** Drag the grip: the bar follows; near the left or right it stands up, elsewhere it lies down. Let go: it snaps to the nearest edge. */
  function dragBar(e, bar) {
    e.preventDefault(); const wrap = U.$('#stageWrap'), g = e.currentTarget; try { g.setPointerCapture(e.pointerId); } catch (err) {} bar.classList.add('moving');
    const r0 = bar.getBoundingClientRect(), ox = e.clientX - r0.left, oy = e.clientY - r0.top;
    let edge = barPos().edge, at = barPos().at;
    const mv = ev => {
      const R = wrap.getBoundingClientRect(), fx = (ev.clientX - R.left) / R.width, fy = (ev.clientY - R.top) / R.height;
      const side = fx < 0.2 || fx > 0.8, dir = side ? 'v' : 'h';
      edge = side ? (fx < 0.5 ? 'left' : 'right') : (fy < 0.5 ? 'top' : 'bottom'); at = U.clamp(side ? fy : fx, 0, 1);
      if (bar.dataset.dir !== dir) { bar.dataset.dir = dir; }
      placeBar({ edge, at, x: ev.clientX - R.left - (dir === bar.dataset.dir ? ox : 20), y: ev.clientY - R.top - oy });
    };
    const up = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); bar.classList.remove('moving'); T().bar[X.landscape() ? 'l' : 'p'] = { edge, at: U.r3(at) }; SB.prefs.save(); renderTools(); };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
  }
  function renderTools() {
    const bar = U.$('#tuiTools'); if (!bar) return; bar.hidden = !X.on(); if (bar.hidden) return;
    bar.dataset.dir = barDir(); const els = [];
    const grip = h('button.tui-grip', { type: 'button', title: 'Drag to move the tool bar (to a side: it stands up)', 'aria-label': 'Move the tool bar', html: SB.icon('grip') }); grip.addEventListener('pointerdown', e => dragBar(e, bar)); els.push(grip);
    for (const g of GROUPS) {
      const id = pickOf(g), t = tool(id); if (!t) continue; const on = g.tools.includes(S.tool), many = g.tools.filter(tool).length > 1;
      const b = h('button.tui-tool' + (on ? '.on' : '') + (many ? '.many' : ''), { type: 'button', title: many ? `${g.label}: ${t.label}. Tap again or hold for the others` : t.label, 'aria-label': `${g.label}: ${t.label}`, 'aria-pressed': String(on), html: SB.icon(t.icon), disabled: !allowed(t) });
      b.onclick = () => { if (on && many) return groupPop(b, g); T().pick[g.id] = id; SB.tool.set(id); SB.invalidate('tui'); };
      holdable(b, () => many && groupPop(b, g)); els.push(b);
    }
    const cat = catalog(), pins = T().pins.map(p => cat.find(c => c.id === p)).filter(Boolean);
    if (pins.length) els.push(h('i.tui-sep'));
    for (const c of pins) { const b = h('button.tui-tool' + (c.on && c.on() ? '.on' : ''), { type: 'button', title: c.label, 'aria-label': c.label, html: SB.icon(c.icon), disabled: !!c.off }); b.onclick = () => { c.run(b); SB.invalidate('tui'); }; holdable(b, () => X.allTools()); els.push(b); }
    els.push(h('button.tui-tool.tui-more', { type: 'button', title: 'All tools: pin any of them here', 'aria-label': 'All tools', html: SB.icon('more'), onclick: () => X.allTools() }));
    bar.replaceChildren(...els); requestAnimationFrame(() => placeBar());
  }

  // ---------- bottom bar
  function renderBottom() { const b = U.$('#tuiBar'); if (b) b.replaceChildren(...(X.on() ? actions(true) : [])); }

  // ---------- side panel: a drop-down picks one category (Layers, or one part of the selected layer's settings)
  const COMPLEX = /effect|transition|mask|bone|rig|constraint|physic|driv|control|warp|interact|keyfram|action|path|sound|lip|export|weight|collision|follow/i;
  function showSide() {
    if (!X.on()) return; const a = app(), cat = U.$('#tuiSide .tui-cat'), ins = U.$('#inspector'), lay = U.$('#tuiLayers'); if (!cat || !ins) return;
    const simple = X.view() === 'simple', secs = [...ins.querySelectorAll('section.sec')].filter(s => !s.parentElement.closest('section.sec'));
    const opts = [['layers', 'Layers']], keyOf = s => s.dataset.key, title = s => (s.querySelector('h3 .grow') || s.querySelector('h3') || {}).textContent || keyOf(s);
    secs.forEach(s => { if (!simple || !COMPLEX.test(keyOf(s) + ' ' + title(s))) opts.push([keyOf(s), title(s)]); });
    opts.push(['all', 'Every setting']);
    let cur = T().side; if (!opts.some(o => o[0] === cur)) cur = opts[1] ? opts[1][0] : 'layers';
    cat.replaceChildren(...opts.map(([k, v]) => h('option', { value: k, selected: k === cur }, v)));
    a.dataset.tuiside = cur === 'layers' ? 'layers' : 'props';
    if (cur === 'layers') renderLayers();
    secs.forEach(s => { const show = cur === 'all' ? !(simple && COMPLEX.test(keyOf(s) + ' ' + title(s))) : keyOf(s) === cur; s.hidden = !show; if (show && cur !== 'all') s.classList.remove('closed'); });
    lay.hidden = cur !== 'layers';
  }
  X.showSide = showSide;
  const kids = o => o.children && o.type === 'group' ? o.children : null;
  function renderLayers() {
    const box = U.$('#tuiLayers'); if (!box) return; const rows = [];
    const visible = o => !o.hidden && (!SB.tracks.shown || SB.tracks.shown(o, tree.localTime(o)));
    const row = (o, depth) => {
      const def = SB.types.get(o.type), on = S.multi.has(o.id), k = kids(o);
      const eye = W.iconBtn(visible(o) ? 'eye' : 'eyeOff', visible(o) ? 'Hide' : 'Show', e => { e.stopPropagation(); SB.ops.eye(tree.selected().includes(o) ? tree.selected() : [o], o); SB.commit(); }, 'sm');
      const more = W.iconBtn('more', 'More: order, rename, group…', e => { e.stopPropagation(); SB.menus.layer(o, e.currentTarget); }, 'sm');
      const r = h('div.tui-layer' + (on ? '.on' : '') + (visible(o) ? '' : '.off'), { role: 'button', tabindex: 0, style: { paddingLeft: 8 + depth * 16 + 'px' }, onclick: () => tree.select([o.id]) },
        k ? h('button.ib.sm.tui-twist', { type: 'button', 'aria-label': o._tuiOpen ? 'Close the group' : 'Open the group', html: SB.icon(o._tuiOpen ? 'down' : 'right'), onclick: e => { e.stopPropagation(); o._tuiOpen = !o._tuiOpen; renderLayers(); } }) : null,
        h('span.tui-lic', { style: { '--c': `var(${def.color})` }, html: SB.icon(def.iconOf ? def.iconOf(o) : def.icon) }), h('span.tui-lname', null, o.name), eye, more);
      rows.push(r); if (k && o._tuiOpen) k.forEach(c => row(c, depth + 1));
    };
    tree.rootList().forEach(o => row(o, 0));
    box.replaceChildren(h('div.tui-ladd', null, W.btn('Drawing', () => SB.add.drawing(), { cls: 'sm', icon: 'plus' }), W.btn('Pixel art', () => SB.add.pixels(), { cls: 'sm ghost', icon: 'pixlayer' }), W.btn('More', () => { T().cat = 'add'; X.allTools(); }, { cls: 'sm ghost', icon: 'more' })),
      ...(rows.length ? rows : [h('p.hint', null, 'No layers yet. Add a drawing and start drawing.')]));
  }

  // ---------- first time: what the gestures do (non-blocking card on the stage)
  X.coach = (force) => {
    if (!X.on() || (T().coach && !force)) return; U.$$('.tui-coach').forEach(x => x.remove());
    const li = (icon, b, t) => h('li', null, h('span.tui-cic', { html: SB.icon(icon) }), h('span', null, h('b', null, b), ' ', t));
    const card = h('div.tui-coach', { role: 'dialog', 'aria-label': 'How the touch studio works' }, h('b.tui-ctitle', null, 'Draw with your fingers or a pen'),
      h('ul', null, li('brush', 'Tools:', 'tap one to use it, tap it again for the others. Drag the grip to move the bar.'), li('undo', 'Two fingers tap:', 'undo (hold to keep undoing). Three fingers: redo.'), li('zoom', 'Pinch:', 'zoom and move. Pinch in quickly: fit to the screen.'),
        li('copy', 'Three fingers down:', 'cut, copy and paste.'), li('eyeOff', 'Four fingers tap:', 'hide everything but the drawing.'), li('more', '⋯ in the tool bar:', 'every tool; pin your favorites.')),
      W.btn('Got it', () => { T().coach = true; SB.prefs.save(); card.remove(); }, { cls: 'sm primary' }));
    U.$('#stageWrap').appendChild(card);
  };

  SB.panel('tui', () => { if (!X.on()) { const b = U.$('#tuiTools'); if (b) b.hidden = true; return; } renderTools(); renderBottom(); if (sideOpen) showSide(); });
  SB.on('commit', () => SB.invalidate('tui')); SB.on('select', () => SB.invalidate('tui'));
  SB.inspector.after = () => { if (X.on() && sideOpen) showSide(); };
})(window.SB);

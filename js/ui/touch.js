/* Touch studio: the layout for phones and drawing tablets, made to feel like FlipaClip and Procreate.
   - a top bar with the menu, Simple / Complex view, the side panel and settings
   - the stage with a floating tool bar of five tool groups (drag its grip: by a side it stands up, at the top or bottom it lies down)
   - the frame strip of the selected layer (one tap switches to the full timeline), then undo, redo, copy and paste at the bottom
   - a side panel that shows one category at a time (Layers, or one part of the layer's settings), picked from a drop-down
   - ⋯ in the tool bar: every tool and action by category; pin any of them to the tool bar
   It turns on by itself on touch screens (S.touch.mode 'auto'), or always ('on') or never ('off'): Settings › Appearance or the logo menu.
   Gestures (js/ui/stage.js): two-finger tap undo (hold: keeps undoing), three-finger tap redo, three-finger swipe down cut, copy and paste,
   four-finger tap hides everything but the drawing, a quick pinch in fits the drawing to the screen, and with a pen fingers move the stage. */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, h = U.h, W = SB.w, tree = SB.tree, TR = SB.tracks;
  const app = () => U.$('#app');
  const T = () => (S.touch = Object.assign({ mode: 'auto', view: 'simple', tl: 'tl', pins: [], hide: [], pick: {}, pen: 'auto', side: 'layers', bar: {} }, S.touch || {}));
  const url = new URLSearchParams(location.search).get('touch');
  const coarse = () => matchMedia('(pointer: coarse)').matches;
  /** The five buttons of the floating tool bar: each one holds a group of tools (tap: use it; tap again or hold: pick the tool inside). */
  const GROUPS = [ // the tool bar, in this order (Select first); a tool taken off the bar (T().hide) leaves its group, an empty group goes
    { id: 'select', label: 'Select', tools: ['select', 'points'] },
    { id: 'brush', label: 'Brushes', tools: ['brush', 'fillbrush', 'pixel', 'pen'] },
    { id: 'eraser', label: 'Eraser', tools: ['eraser'] },
    { id: 'fill', label: 'Fill', tools: ['fill', 'gradient'] },
    { id: 'shape', label: 'Smooth, width and pull', tools: ['smooth', 'width', 'pull'] },
  ];
  const DRAW = new Set(['brush', 'fillbrush', 'pixel', 'pen', 'eraser', 'fill', 'gradient', 'smooth', 'width', 'pull']);
  let penSeen = false, sideOpen = false, clean = false, vpPinned = false, vpDrag = null;

  const X = SB.tui = {
    GROUPS,
    /** Should the touch studio show? (?touch=1 or ?touch=0 in the address wins, for trying it on a computer.) */
    want() {
      if (app() && app().classList.contains('player')) return false;
      if (url === '1' || url === 'on') return true; if (url === '0' || url === 'off') return false;
      const m = T().mode; return m === 'on' || (m === 'auto' && coarse());
    },
    on: () => !!(SB.layout && SB.layout.tui),
    set(mode) { T().mode = mode; SB.prefs.save(); SB.layout.apply(); SB.invalidate(); if (!X.on()) U.$$('.tui-coach').forEach(x => x.remove()); },
    toggle() { const v = !X.on(); X.set(v ? 'on' : (coarse() ? 'off' : 'auto')); SB.toast(v ? 'Minimal view: tools on the stage, frames below. Two-finger tap undoes.' : 'The normal view is back.'); },
    view: () => 'complex', // one view with everything (the Simple / Complex switch is gone: they differed little)
    setView(v) { T().view = v; SB.prefs.save(); SB.invalidate('transport', 'tui', 'inspector', 'top'); SB.toast(v === 'complex' ? 'Complex view: keyframes, every setting and the animation tools.' : 'Simple view: drawing, frames and layers.'); },
    landscape: () => innerWidth > innerHeight,
    /** Timeline rows: show only the layer you work on, one at a time (Settings › Appearance). 'auto' = on for narrow screens. */
    oneTl() { if (!X.on() || (SB.tours && SB.tours.running)) return false; const m = T().oneTl || 'auto'; return m === 'on' || (m === 'auto' && Math.min(innerWidth, innerHeight) < 720); }, // a guided tutorial points at specific layers, so show them all
    /** With a pen: fingers move and zoom the stage, only the pen draws (palm rejection). */
    penOnly() { const p = T().pen; return p === 'on' || (p === 'auto' && penSeen); },
    sawPen() { if (!penSeen) { penSeen = true; if (X.on() && T().pen === 'auto') SB.toast('Pen found: the pen draws, fingers move and zoom the stage.'); } },
    fingerPans: () => X.on() && X.penOnly() && DRAW.has(S.tool),
    isClean: () => clean,
    /** The view: 'normal' (the full studio), 'minimal' (tools on the stage, frames below) or 'big' (Big canvas). */
    viewMode: () => clean ? 'big' : X.on() ? 'minimal' : 'normal',
    setViewMode(v) {
      if (v === 'normal') { if (clean) X.toggleClean(false); X.set('off'); U.$$('.tui-coach').forEach(x => x.remove()); return; } // its help card belongs to the minimal view
      if (!X.on()) { const v2 = T(); v2.tl = 'tl'; app().dataset.tuitl = 'tl'; X.set('on'); } // switching in: the timeline first
      if ((v === 'big') !== clean) requestAnimationFrame(() => X.toggleClean(v === 'big'));
    },
    /** The view chip in the top bar, beside the Made for chip: Normal, Minimal, Big canvas. */
    viewChip(short) {
      const V = [['normal', 'viewNormal', 'Normal', 'Every panel: tools, timeline, layers and settings'], ['minimal', 'viewMin', 'Minimal', 'Tools on the stage, frames below: for phones, tablets or a calm screen'], ['big', 'viewBig', 'Big canvas', 'The drawing fills the screen; the timeline is a small player at the bottom (F)']];
      const cur = V.find(x => x[0] === X.viewMode()) || V[0];
      return h('button.tgt-chip.view-chip', { type: 'button', title: `View: ${cur[2]}. Click to change.`, 'aria-label': `View: ${cur[2]}`, html: SB.icon(cur[1]) + (short ? '' : `<span>${cur[2]}</span>`) + SB.icon('down', 'dd'),
        onclick: e => { const r = e.currentTarget.getBoundingClientRect(); SB.menu.open(r.left, r.bottom + 4, [{ head: 'View' }, ...V.map(([k, ic, label, tip]) => ({ label: (k === cur[0] ? '✓ ' : '') + label, icon: ic, title: tip, run: () => X.setViewMode(k) }))]); } });
    },
    /** Big canvas (four-finger tap, or F): the drawing fills the screen; the tools still float on it (as in the touch studio),
        and the timeline is a small video player at the bottom that shows while you hover its arrow (click the arrow to keep it). */
    toggleClean(v = !clean) { clean = v; app().classList.toggle('tui-clean', v); vpPinned = false; openClean(false); SB.invalidate('tui'); requestAnimationFrame(() => SB.view.fit()); if (v) SB.toast('Big canvas: hover the arrow at the bottom for the timeline (click the arrow to keep it open). The eye, top right, brings the panels back.'); },
  };

  // ---------- elements of their own: the bottom bar, the side panel and the floating tool bar
  function ensure() {
    const a = app(); if (!a || U.$('#tuiBar')) return;
    a.appendChild(h('nav.tui-bar', { id: 'tuiBar', 'aria-label': 'Undo, redo, copy and paste' }));
    const cat = h('select.tui-cat', { 'aria-label': 'What the panel shows', onchange: () => { T().side = cat.value; SB.prefs.save(); showSide(); } });
    a.appendChild(h('aside.tui-side', { id: 'tuiSide', 'aria-label': 'Side panel' },
      h('div.tui-side-head', null, cat, W.iconBtn('x', 'Close the panel', () => X.side(false))),
      h('div.tui-side-body', { id: 'tuiSideBody' }, h('div.tui-layers', { id: 'tuiLayers' }))));
    U.$('#stageWrap').appendChild(h('div.tui-tools', { id: 'tuiTools', role: 'toolbar', 'aria-label': 'Tools', oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); } }));
    U.$('#stageWrap').appendChild(h('button.tui-keychip', { type: 'button', id: 'tuiKeysChip', hidden: true, title: 'Keys on: tap to let go', onclick: () => { ['shift', 'alt', 'ctrl'].forEach(k => { VK[k] = 0; }); VK.held = false; vkSync(); } }));
    U.$('#stageWrap').appendChild(h('button.tui-unhide', { type: 'button', id: 'tuiUnhide', title: 'Leave Big canvas: the panels come back', 'aria-label': 'Leave Big canvas', html: SB.icon('eye'), onclick: () => X.toggleClean(false) }));
    // Big canvas: the timeline as a small video player at the bottom. Hovering its arrow shows it and it goes when the pointer
    // leaves; a click on the arrow keeps it on screen, another click hides it again.
    const cbar = h('div.tui-cleanbar', { id: 'tuiCleanBar' },
      h('button.tui-cleantab', { type: 'button', id: 'tuiCleanTab', title: 'Timeline: hover to show it, click to keep it open (click again to hide it)', 'aria-label': 'Show or hide the timeline', html: SB.icon('up') }),
      h('div.tui-cleanbody', { id: 'tuiCleanBody' }));
    U.$('#stageWrap').appendChild(cbar);
    const tab = cbar.querySelector('#tuiCleanTab'), body = cbar.querySelector('#tuiCleanBody');
    tab.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !vpPinned) openClean(true); });
    tab.addEventListener('click', () => { vpPinned = !vpPinned; openClean(vpPinned); cbar.classList.toggle('pinned', vpPinned); });
    const leave = e => { if (e.pointerType !== 'mouse') return; setTimeout(() => { if (vpPinned || vpDrag || SB.popover.isOpen() || tab.matches(':hover') || body.matches(':hover')) return; openClean(false); }, 120); };
    tab.addEventListener('pointerleave', leave); body.addEventListener('pointerleave', leave);
    new ResizeObserver(() => placeBar()).observe(U.$('#stageWrap'));
    let lastTlW = 0; new ResizeObserver(es => { const w = es[0].contentRect.width; if (X.on() && T().tl === 'tl' && Math.abs(w - lastTlW) > 8) { lastTlW = w; SB.timeline.autoZoom(true); } }).observe(U.$('#tl')); // the timeline fits the width on a small screen (and when it changes)
    // tapping the frame shown again opens its menu (copy, paste, duplicate…), like FlipaClip
    const fb = U.$('#framesBar'); let wasOn = null;
    fb.addEventListener('pointerdown', e => { const b = X.on() && e.target.closest('.th[data-fi]'); wasOn = b && b.classList.contains('on') ? b : null; }, true);
    fb.addEventListener('click', e => { const b = e.target.closest('.th[data-fi]'); if (!X.on() || !b || b !== wasOn || e.target.closest('input')) return; wasOn = null; const r = b.getBoundingClientRect(); setTimeout(() => b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top - 4 })), 0); });
    // tap a layer's name in the timeline rows to pick the layer you work on (and add layers) — the dropdown moved here from the bar.
    // Handled on pointerdown (capture) so the timeline doesn't grab the tap to select or drag the row.
    const tl = U.$('#tl'); if (tl) tl.addEventListener('pointerdown', e => {
      if (!X.on() || !X.oneTl()) return; // only in "one timeline at a time": otherwise the rows are all there, tap one to select it as usual
      const nm = e.target.closest('.tl-head .nm'), row = nm && nm.closest('.tl-row[data-id]:not(.sub):not(.subh)');
      if (!row || e.target.closest('.ib,input')) return; e.stopImmediatePropagation(); e.preventDefault();
      const x0 = e.clientX, y0 = e.clientY, id = e.pointerId; let moved = false;
      const mv = ev => { if (ev.pointerId === id && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) moved = true; };
      const up = ev => { tl.removeEventListener('pointermove', mv, true); tl.removeEventListener('pointerup', up, true); tl.removeEventListener('pointercancel', up, true); if (ev.pointerId !== id || moved) return; const o = tree.find(row.dataset.id); if (o && o.id !== S.sel) tree.select([o.id]); layerList(nm); };
      tl.addEventListener('pointermove', mv, true); tl.addEventListener('pointerup', up, true); tl.addEventListener('pointercancel', up, true);
    }, true);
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
  X.menu = b => { const r = b.getBoundingClientRect(), o = sel(), x = r.left, y = r.top - 6; SB.menu.rightClick();
    if (o && !(S.tool === 'points' && S.selStrokes.size)) SB.menu.open(x, y, SB.menus.layerItems(o)); else SB.menus.stage({ clientX: x, clientY: y, target: b }); };
  function holdable(b, onHold) { let t = 0; b.addEventListener('pointerdown', () => { clearTimeout(t); t = setTimeout(() => { b._held = true; onHold(b); }, 450); }); ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => clearTimeout(t))); b.addEventListener('click', e => { if (b._held) { b._held = false; e.stopImmediatePropagation(); } }, true); b.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); clearTimeout(t); if (!b._held) onHold(b); }); return b; }
  const big = (icon, label, run, off) => { const b = h('button.tui-act', { type: 'button', title: label, 'aria-label': label, html: SB.icon(icon) + `<span>${label}</span>`, onclick: run }); b.disabled = !!off; return b; };
  function actions(withLabels) {
    const mk = withLabels ? big : (i, l, r, off) => { const b = W.iconBtn(i, l, r); b.disabled = !!off; return b; };
    const c = mk('copy', 'Copy', copy), p = mk('paste', 'Paste', paste, !S.clip && !S.frameClip);
    holdable(c, b => { const r = b.getBoundingClientRect(); X.clipMenu(r.left, r.top - 8); });
    const m = mk('mouse', 'Right click', e => X.menu(e.currentTarget)); m.title = 'Right click: everything right-click does, for the selected layer (long-press on the stage opens it too)';
    return [mk('undo', 'Undo', SB.undo, !SB.canUndo()), mk('redo', 'Redo', SB.redo, !SB.canRedo()), c, p, keysBtn(mk), m];
  }

  // ---------- Shift, Alt and Ctrl without a keyboard: one Keys button.
  // Tap it: three big keys. Tap a key: it is on for your next move (then lets go by itself); tap it twice quickly: it stays on
  // (locked, like caps lock) until you tap it again. Hold the Keys button with a thumb: Shift while you hold it (draw with the
  // other hand). Every pointer event (stage, timeline, layers) then reads as if the key were held (VK.apply).
  const VK = { shift: 0, alt: 0, ctrl: 0, held: false, last: {}, NAMES: { shift: ['⇧', 'Shift', 'Straight lines and moves, even shapes, add to the selection'], alt: ['⌥', 'Alt', 'From the middle, copy while dragging, delete a point, one handle alone'], ctrl: ['⌃', 'Ctrl', 'Pick one part alone, add points, finer steps'] } };
  const vkOn = k => VK[k] > 0 || (k === 'shift' && VK.held !== false);
  const vkAny = () => ['shift', 'alt', 'ctrl'].some(vkOn);
  const vkText = () => ['shift', 'alt', 'ctrl'].filter(vkOn).map(k => VK.NAMES[k][0] + ' ' + VK.NAMES[k][1] + (VK[k] === 2 ? ' 🔒' : '')).join('  ');
  function vkSync() { if (SB.tool) SB.tool.shift = vkOn('shift');
    document.querySelectorAll('.tui-keys').forEach(b => { b.classList.toggle('on', vkAny()); const sp = b.querySelector('span'); if (sp) sp.textContent = vkAny() ? vkText() : 'Keys'; }); // in place: a finger may be holding it
    const chip = U.$('#tuiKeysChip'); if (chip) { chip.hidden = !vkAny(); chip.textContent = vkText(); } SB.dirty(); }
  /** Tap a key: once; twice quickly: locked; tap again: off. */
  function vkTap(k) { const now = performance.now(), quick = now - (VK.last[k] || 0) < 380; VK.last[k] = now; VK[k] = VK[k] === 0 ? 1 : VK[k] === 1 && quick ? 2 : 0; vkSync(); }
  X.keys = VK; X.vkSet = (k, v) => { VK[k] = v; vkSync(); };
  // the virtual keys show on every pointer event, as if they were held
  const VK_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup'];
  VK_EVENTS.forEach(n => addEventListener(n, e => {
    if (!vkAny() || (e.target && e.target.closest && e.target.closest('.tui-keys, .tui-keyspop, #tuiKeysChip'))) return;
    const put = (p, v) => { if (v && !e[p]) try { Object.defineProperty(e, p, { value: true }); } catch (err) {} };
    put('shiftKey', vkOn('shift')); put('altKey', vkOn('alt')); put('ctrlKey', vkOn('ctrl'));
    if (n === 'pointerup' && ['shift', 'alt', 'ctrl'].some(k => VK[k] === 1)) { clearTimeout(VK.t); VK.t = setTimeout(() => { ['shift', 'alt', 'ctrl'].forEach(k => { if (VK[k] === 1) VK[k] = 0; }); vkSync(); }, 360); } // once: done after this move
  }, true));
  function keysBtn(mk) {
    const b = mk('keyboard', vkAny() ? vkText() : 'Keys', () => {}); b.classList.add('tui-keys'); if (vkAny()) b.classList.add('on');
    b.title = 'Shift, Alt, Ctrl: tap for the keys (once, or twice to lock). Hold: Shift while you hold it';
    let holdT = 0, held = false;
    b.addEventListener('pointerdown', e => { held = false; clearTimeout(holdT); const id = e.pointerId; holdT = setTimeout(() => { held = true; VK.held = id; vkSync(); SB.toast('Shift while you hold Keys'); }, 260);
      const up = ev => { if (ev.pointerId !== id) return; clearTimeout(holdT); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); if (VK.held === id) { VK.held = false; vkSync(); } };
      addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true); });
    b.addEventListener('contextmenu', e => e.preventDefault());
    b.onclick = e => { if (held) { held = false; return; } keysPop(e.currentTarget); };
    return b;
  }
  function keysPop(btn) {
    const body = h('div.tui-keyspop');
    const fill = () => body.replaceChildren(h('div.pop-head', null, 'Keys'), ...['shift', 'alt', 'ctrl'].map(k => { const [sym, name, what] = VK.NAMES[k], st = VK[k];
      return h('button.tui-key' + (st ? '.on' : '') + (st === 2 ? '.lock' : ''), { type: 'button', 'aria-pressed': String(!!st), onclick: () => { vkTap(k); fill(); clearTimeout(VK.ct); if (VK[k]) VK.ct = setTimeout(() => SB.popover.close(), 420); } },
        h('span.k-sym', null, sym), h('span.k-txt', null, h('b', null, name), h('small', null, st === 2 ? 'Locked: tap to let go' : st === 1 ? 'On for your next move' : what))); }),
      h('p.hint', null, 'Tap: once. Tap twice: stays on. Hold the Keys button: Shift while you hold it.'));
    fill(); SB.popover(btn, body, { side: 'top' });
  }

  // ---------- top bar
  X.top = (left, right) => {
    const land = X.landscape();
    // snap and guides: a switch on the top bar, lit when on (like the normal view's)
    const snap = h('button.ib.snapbtn' + (S.snap ? '.on' : ''), { type: 'button', title: `Snap and guides: ${S.snap ? 'on' : 'off'}`, 'aria-label': 'Snap and guides', 'aria-pressed': String(!!S.snap), html: SB.icon('magnet'), onclick: () => { SB.snapToggle(); SB.invalidate('top'); } });
    left.replaceChildren(...(land ? actions(false) : []), snap);
    right.replaceChildren(...[SB.targets ? SB.targets.chip(true) : null, X.viewChip(true)].filter(Boolean), W.iconBtn('layers', 'Layers and settings', () => X.side(), sideOpen ? 'on' : ''), W.iconBtn('gear', 'Settings', () => SB.settings.open()));
  };

  // ---------- timeline bar: play, frames, onion skin, + frame, and the switch between the frame strip and the timeline
  X.transport = t => {
    const o = sel(), fr = hasFrames(o), cx = X.view() === 'complex', A = SB.actions;
    const tlv = T().tl === 'tl'; // the timeline: the arrows step one frame of time; the frames: one drawing of the layer
    const step = d => () => { if (!tlv && fr && o.frames.length > 1 && tree.inRange(o)) SB.frames.act(d < 0 ? 'prev' : 'next'); else SB.time.step(d); };
    const play = h('button.play', { type: 'button', id: 'btnPlay', title: 'Play / pause (Space)', 'aria-label': S.playing ? 'Pause' : 'Play', html: SB.icon(S.playing ? 'pause' : 'play'), onclick: SB.time.toggle });
    const tc = h('span.tc', { id: 'tc', title: 'Length and frame rate: tap to change', onclick: () => SB.settings.open('project') });
    const narrow = t.clientWidth < 560 || innerWidth < 560;
    // zoom out and in, at the right: the timeline in the timeline view, the frame pictures in the frames view
    const zoom = h('span.tui-zoom', null, W.iconBtn('zoomOut', tlv ? 'Zoom the timeline out' : 'Smaller frame pictures', () => zoomBy(0.8)), W.iconBtn('zoom', tlv ? 'Zoom the timeline in' : 'Bigger frame pictures', () => zoomBy(1.25)));
    const back = W.iconBtn('left', tlv || !fr ? 'Back one frame' : 'Previous drawing', step(-1)), fwd = W.iconBtn('right', tlv || !fr ? 'Forward one frame' : 'Next drawing', step(1));
    const items = tlItems(o, fr, tlv), pins = tlPins(), inBar = items.filter(it => pins.includes(it.id)).map(it => it.make()).filter(Boolean);
    const tm = W.iconBtn('more', 'More timeline tools: seconds or frames, how frames play, cut, loop, record, keyframe tools… ✓ puts one in the bar', e => tlMore(e.currentTarget, o, fr, tlv), ''); tm.classList.add('tui-tlmore');
    const start = inBar.find(el => el.dataset.tlid === 'start'), rest = inBar.filter(el => el !== start);
    t.replaceChildren(...[h('span.tui-tp', null, start || null, play, back, fwd, tc), h('span.vsep'), tlv ? null : layerChip(o), h('span.tui-anim', null, ...rest), h('span.spacer'), zoom, tm].filter(Boolean)); fz();
  };
  /** The switch between the frames of the selected layer and the timeline of every layer (in the timeline bar's ⋯; ✓ puts it in the bar). */
  function viewSeg() {
    const narrow = innerWidth < 560, mode = W.seg(T().tl, [['frames', narrow ? 'frames' : 'Frames', 'Frames: the drawings of the selected layer'], ['tl', narrow ? 'rows' : 'Timeline', 'Timeline: every layer, keyframes and clips']], v => { T().tl = v; SB.prefs.save(); app().dataset.tuitl = v; SB.invalidate('transport', 'frames', 'timeline'); requestAnimationFrame(() => { SB.view.fit(); if (v === 'tl') SB.timeline.autoZoom(); }); });
    mode.classList.add('ftl'); return mode;
  }
  /** How big the frame pictures are in the frames view (T().fz, 0.6 to 2). */
  const fz = () => { const a = app(); if (a) a.style.setProperty('--tui-fz', String(T().fz || 1)); };
  function zoomBy(k) {
    if (T().tl === 'tl') { SB.timeline.zoom(S.zoom * k, true); return; }
    const v = U.clamp(Math.round((T().fz || 1) * k * 100) / 100, 0.6, 2); T().fz = v; SB.prefs.save(); fz(); // (T() makes a new object: read first, then set)
  }
  // ---------- the layer picker (like FlipaClip's): the active layer above the frames; tap for every layer, + for a new one
  const typeIcon = o => SB.layerIcon(o);
  function layerChip(o) {
    const chip = h('button.tui-layer', { type: 'button', title: 'The layer you work on: tap to pick another', 'aria-label': `Layer: ${o ? o.name : 'none'}. Tap to pick another`, onclick: e => layerList(e.currentTarget) },
      h('span.tl-ic', { html: SB.icon(o ? typeIcon(o) : 'layers'), style: o && o.tlColor ? { color: o.tlColor } : null }), h('span.tl-nm', null, o ? o.name : 'No layer'), h('span.tl-dd', { html: SB.icon('down') }));
    const add = W.iconBtn('plus', 'New layer', e => newLayer(e.currentTarget), 'tui-newlayer');
    return h('span.tui-layerbox', null, chip, add);
  }
  /** New layer: a drawing (or pixel art on a pixel art screen) at once; hold or the menu for other kinds. */
  function newLayer(btn) {
    const it = (icon, label, run) => h('button', { type: 'button', html: SB.icon(icon) + label, onclick: () => { SB.popover.close(); run(); SB.invalidate('transport', 'frames', 'timeline', 'tui'); } });
    const px = SB.pixel && SB.pixel.on && SB.pixel.on();
    SB.popover(btn, h('div.pop-list.tui-newpop', null, h('div.pop-head', null, 'New layer'),
      it('brush', 'Drawing', () => { SB.add.drawing(); SB.commit(); }),
      it('text', 'Text', () => { SB.add.text(); SB.commit(); }), it('shape', 'Shape…', () => setTimeout(() => SB.add.shapeMenu(btn), 30)),
      it('image', 'Picture, video or sound…', () => setTimeout(() => SB.add.importMenu(btn), 30)), it('persp', 'Perspective grid', () => SB.add.persp(2))), { side: 'top' });
  }
  /** Every layer, front first (groups open to show theirs): tap one to work on it, the eye shows or hides it. */
  function layerList(btn) {
    const rows = []; (function walk(list, d) { for (const x of list) { rows.push([x, d]); if (x.children && x.type === 'group' && !x.seq) walk(x.children, d + 1); } })(tree.rootList(), 0);
    const body = h('div.tui-llist', null, rows.length ? rows.map(([x, d]) => h('div.tui-lrow' + (x.id === S.sel ? '.on' : '') + (x.hidden ? '.hid' : ''), { style: { paddingLeft: 8 + d * 16 + 'px' }, onclick: e => { if (e.target.closest('.ib')) return; tree.select([x.id]); SB.popover.close(); SB.invalidate('transport', 'frames', 'timeline', 'tui'); } },
      h('span.tl-ic', { html: SB.icon(typeIcon(x)), style: x.tlColor ? { color: x.tlColor } : null }), h('span.tl-nm', null, x.name), (x.frames && x.frames.length > 1) ? h('small', null, `${x.frames.length} frames`) : null,
      W.iconBtn(x.hidden ? 'eyeOff' : 'eye', x.hidden ? 'Show' : 'Hide', () => { x.hidden = !x.hidden; SB.commit(); SB.popover.close(); layerList(btn); }, 'sm'))) : h('p.hint', null, 'No layers yet.'));
    SB.popover(btn, h('div.pop-list.tui-lpop', null, h('div.pop-head', null, 'Layers (top is front)'), body,
      h('div.row.btns', null, W.btn('New layer', () => newLayer(btn), { cls: 'sm', icon: 'plus' }))), { side: 'top' });
    const on = body.querySelector('.tui-lrow.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  // ---------- Big canvas: the timeline as a small video player (layer, play controls, and a line to scrub with its keys on it)
  function openClean(v) { const cb = U.$('#tuiCleanBar'); if (!cb) return; cb.classList.toggle('open', !!v); cb.classList.toggle('pinned', vpPinned); if (v) renderCleanBar(); }
  function cleanIsOpen() { const cb = U.$('#tuiCleanBar'); return !!(cb && cb.classList.contains('open')); }
  function cleanMore(btn) {
    const it = (icon, label, run, on) => h('button.vl-item' + (on ? '.on' : ''), { type: 'button', html: SB.icon(icon) + `<span>${U.esc(label)}</span>`, onclick: () => { SB.popover.close(); run(); renderCleanBar(); } });
    const p = S.project, rates = [...new Set([8, 12, 15, 24, 25, 30, 60, p.fps])].sort((a, b) => a - b);
    const fps = W.select(String(p.fps), rates.map(f => [String(f), `${f} fps`]), v => { const f = U.clamp(Math.round(+v || p.fps), 1, 240); if (f === p.fps) return; p.fps = f; SB.commit(); SB.time.set(S.time); SB.invalidate('timeline', 'transport', 'frames'); renderCleanBar(); SB.toast(`Frame rate: ${f} fps.`); }, 'Frame rate');
    SB.popover(btn, h('div.tui-vlist', null, h('div.pop-head', null, 'Timeline'),
      h('label.vl-row', { title: 'Frames a second of this screen (Screen settings has the same)' }, h('span', { html: SB.icon('clock') }), h('span.vl-lbl', null, 'Frame rate'), fps),
      it('loop', 'Loop playback', () => { S.loop = !S.loop; SB.invalidate('transport'); }, S.loop),
      it('onion', 'Onion skin', () => { S.onion = !S.onion; SB.invalidate('transport', 'frames'); SB.dirty(); }, S.onion),
      it('frames', S.tlFrames ? 'Count in seconds' : 'Count in frames', () => { S.tlFrames = !S.tlFrames; if (S.tlFrames) SB.time.set(S.time); SB.prefs.save(); SB.invalidate('transport', 'timeline'); SB.emit('time'); }),
      it('keyPrev', 'Previous keyframe', () => SB.ops.goKey(-1)),
      it('keyNext', 'Next keyframe', () => SB.ops.goKey(1)),
      it('eye', 'Leave Big canvas', () => X.toggleClean(false))), { side: 'top', cls: 'tui-vpop' });
  }
  /** Main time ↔ a spot on the line (0…1). */
  const vpRange = () => { const [a, b] = SB.time.range(); return [a, Math.max(a + 1e-3, b)]; };
  const vpAt = (line, x) => { const r = line.getBoundingClientRect(), [a, b] = vpRange(); return a + U.clamp((x - r.left) / Math.max(1, r.width), 0, 1) * (b - a); };
  const vpPct = t => { const [a, b] = vpRange(); return U.clamp((t - a) / (b - a), 0, 1) * 100 + '%'; };
  const vpLabel = t => S.tlFrames ? `${SB.time.frameNo(t)}<small> / ${Math.max(1, Math.round(vpRange()[1] * S.project.fps))}</small>` : `${U.fmtTime(t)}<small> / ${U.fmtTime(vpRange()[1])}</small>`;
  /** The selected layer's keyframe times on the line: [{ lt, t, frame }] (frame: only a drawing-frame key there). */
  function vpKeys(o) {
    if (!o || !o.tracks) return []; const out = [], [a, b] = vpRange();
    for (const lt of TR.times(o)) { const t = tree.mainAt(o, lt); if (t < a - 1e-4 || t > b + 1e-4) continue; const ids = TR.keysAt(o, lt).map(([, id]) => id); out.push({ lt, t, frame: ids.length > 0 && ids.every(id => id === 'frame') }); }
    return out;
  }
  /** Scrub: press anywhere on the line and drag the playhead. */
  function vpScrub(line, e) {
    if (e.button > 0) return; e.preventDefault(); SB.time.pause(); line.setPointerCapture(e.pointerId); vpDrag = { kind: 'scrub' };
    const go = ev => { SB.time.set(SB.time.q(vpAt(line, ev.clientX))); updateVp(); };
    const up = () => { line.removeEventListener('pointermove', go); line.removeEventListener('pointerup', up); line.removeEventListener('pointercancel', up); vpDrag = null; renderCleanBar(); };
    go(e); line.addEventListener('pointermove', go); line.addEventListener('pointerup', up); line.addEventListener('pointercancel', up);
  }
  /** Drag a key (or a drawing frame's key) along the line to move it in time, like on the timeline; a click goes to it. */
  function vpMoveKey(line, mk, o, k, e) {
    if (e.button > 0) return; e.preventDefault(); e.stopPropagation(); if (tree.locked(o)) return SB.toast(`${o.name} is locked.`);
    line.setPointerCapture(e.pointerId); const keys = TR.keysAt(o, k.lt).map(([key]) => key), fps = S.project.fps, x0 = e.clientX, t0 = vpAt(line, x0), max = Math.max(0, (o.dur || S.project.duration) - 1e-3);
    let moved = false, lt = k.lt; vpDrag = { kind: 'key' }; mk.classList.add('drag');
    const mv = ev => { if (!moved && Math.abs(ev.clientX - x0) < 3) return; moved = true; lt = U.clamp(Math.round((k.lt + vpAt(line, ev.clientX) - t0) * fps) / fps, 0, max);
      keys.forEach(key => key.t = U.r3(lt)); mk.style.left = vpPct(tree.mainAt(o, lt)); mk.title = `Keyframe at ${S.tlFrames ? 'frame ' + SB.time.frameNo(tree.mainAt(o, lt)) : U.r2(tree.mainAt(o, lt)) + 's'}`; SB.bump(); };
    const up = () => { line.removeEventListener('pointermove', mv); line.removeEventListener('pointerup', up); line.removeEventListener('pointercancel', up); vpDrag = null; mk.classList.remove('drag');
      if (moved) { TR.tidy(o); SB.commit(); SB.invalidate('timeline', 'frames'); } else tree.goLocal(o, k.lt + 0.0001); renderCleanBar(); };
    line.addEventListener('pointermove', mv); line.addEventListener('pointerup', up); line.addEventListener('pointercancel', up);
  }
  /** Drag the selected layer's clip on the player's line: its middle moves it in time, its ends trim or lengthen it (as on the timeline). */
  function vpClip(line, cl, o, e) {
    if (e.button > 0) return; e.preventDefault(); e.stopPropagation(); if (tree.locked(o)) return SB.toast(`${o.name} is locked.`);
    const mode = e.target.classList.contains('l') ? 'trimL' : e.target.classList.contains('r') ? 'trimR' : 'move', [ra, rb] = vpRange(), spp = (rb - ra) / Math.max(1, line.getBoundingClientRect().width), x0 = e.clientX, fps = S.project.fps;
    const D = SB.timeline.clipDrag(o, mode); let moved = false; vpDrag = { kind: 'clip' }; line.setPointerCapture(e.pointerId); cl.classList.add('drag');
    const mv = ev => { if (!moved && Math.abs(ev.clientX - x0) < 3) return; moved = true; D.step(Math.round((ev.clientX - x0) * spp * fps) / fps);
      const a = tree.mainAt(o, 0), b = tree.mainAt(o, o.dur); cl.style.left = vpPct(a); cl.style.width = `calc(${vpPct(b)} - ${vpPct(a)})`; };
    const up = () => { line.removeEventListener('pointermove', mv); line.removeEventListener('pointerup', up); line.removeEventListener('pointercancel', up); vpDrag = null; cl.classList.remove('drag'); if (moved) D.end(); renderCleanBar(); };
    line.addEventListener('pointermove', mv); line.addEventListener('pointerup', up); line.addEventListener('pointercancel', up);
  }
  /** Is there a drawing-frame keyframe at the playhead on o? (Then + can't add a new frame there.) */
  const frameKeyHere = o => !!(o && o.tracks && TR.keyAt(o.tracks.frame, tree.localTime(o)));
  /** Just the playhead and the time (while it plays or scrubs), without rebuilding the bar. */
  function updateVp() {
    const body = U.$('#tuiCleanBody'); if (!body) return; const head = body.querySelector('.tui-vp-head'), fill = body.querySelector('.tui-vp-fill'), tc = body.querySelector('.tui-vp-time'), pl = body.querySelector('.tui-vp-play');
    if (head) head.style.left = vpPct(S.time); if (fill) fill.style.width = vpPct(S.time); if (tc) tc.innerHTML = vpLabel(S.time);
    if (pl && pl._playing !== S.playing) { pl._playing = S.playing; pl.innerHTML = SB.icon(S.playing ? 'pause' : 'play'); pl.title = S.playing ? 'Pause' : 'Play'; }
    const add = body.querySelector('.tui-vp-add'), o = tree.sel(); if (add && add._fr) { const busy = frameKeyHere(o); add.classList.toggle('off', busy); add.setAttribute('aria-disabled', String(busy)); add.dataset.tip = busy ? 'A frame keyframe is already here: move the playhead to add a new frame' : 'Add a new drawing frame here: a new frame in its frame library, keyed at the playhead'; add.removeAttribute('title'); }
  }
  function renderCleanBar() {
    const body = U.$('#tuiCleanBody'); if (!body || !clean || vpDrag) return;
    const o = tree.sel(), fr = hasFrames(o) && o.type !== 'shape';
    const cib = (icon, label, run, on) => W.iconBtn(icon, label, run, 'tui-cib' + (on ? ' on' : ''));
    const play = cib(S.playing ? 'pause' : 'play', S.playing ? 'Pause' : 'Play', () => SB.time.toggle()); play.classList.add('tui-vp-play'); play._playing = S.playing;
    // the line: the playhead you drag, and the selected layer's keys (drag one to move it in time)
    const line = h('div.tui-vp-line', { title: 'Drag to move through the animation' }, h('div.tui-vp-fill'));
    for (const k of vpKeys(o)) { const mk = h('span.tui-vp-key', { title: `${k.frame ? 'Drawing frame' : 'Keyframe'} at ${S.tlFrames ? 'frame ' + SB.time.frameNo(k.t) : U.r2(k.t) + 's'}: drag to move it, click to go there`, style: { left: vpPct(k.t) } }); mk.addEventListener('pointerdown', e => vpMoveKey(line, mk, o, k, e)); line.appendChild(mk); }
    if (o && o.dur > 0 && SB.timeline && SB.timeline.clipDrag) { // the layer's clip under the line: drag it to move the layer in time, an end to make it longer or shorter
      const a = tree.mainAt(o, 0), b = tree.mainAt(o, o.dur), cl = h('div.tui-vp-clip' + (tree.locked(o) ? '.off' : ''), { title: `${o.name}: drag to move it in time, drag an end to make it longer or shorter`, style: { left: vpPct(a), width: `calc(${vpPct(b)} - ${vpPct(a)})` } }, h('span.h.l'), h('span.h.r'));
      cl.addEventListener('pointerdown', e => vpClip(line, cl, o, e)); line.appendChild(cl);
    }
    line.appendChild(h('span.tui-vp-head')); line.addEventListener('pointerdown', e => { if (!e.target.closest('.tui-vp-key') && !e.target.closest('.tui-vp-clip')) vpScrub(line, e); });
    const add = cib('plus', fr ? 'Add a new drawing frame here: a new frame in its frame library, keyed at the playhead' : o ? 'Add a keyframe here (at the playhead)' : 'Select a layer first', () => {
      if (!o) return SB.toast('Select a layer first: tap the layer name.');
      if (fr) { if (frameKeyHere(o)) return SB.toast('There is already a frame keyframe here: draw on it, or move the playhead to add a new frame.'); SB.frames.blankKey(o); }
      else SB.ops.addKey();
      renderCleanBar(); });
    add.classList.add('tui-vp-add'); add._fr = fr;
    body.replaceChildren(
      h('div.tui-vp-row', null,
        layerChip(o),
        h('div.tui-ctl', null,
          cib('left', 'Back one frame', () => SB.time.step(-1)), play, cib('right', 'Forward one frame', () => SB.time.step(1)),
          h('span.vsep'),
          cib('key', 'Add a keyframe at the playhead', () => { SB.ops.addKey(); renderCleanBar(); }),
          cib('autokey', S.autoKey ? 'Auto key is on: every change adds a keyframe' : 'Auto key is off', () => { S.autoKey = !S.autoKey; SB.invalidate('transport', 'frames'); renderCleanBar(); }, S.autoKey),
          cib('more', 'More', e => cleanMore(e.currentTarget)))),
      h('div.tui-vp-track', null, h('span.tui-vp-time'), line, add));
    updateVp();
  }
  ['commit', 'restore', 'select', 'frames'].forEach(ev => SB.on(ev, () => { if (cleanIsOpen()) renderCleanBar(); }));
  ['time', 'play'].forEach(ev => SB.on(ev, () => { if (cleanIsOpen()) updateVp(); }));
  /** What the timeline bar can show besides play, the arrows, the time and the view switch: [{ id, label, make }] (make() → a new control, or null when it does not apply now). */
  const TL_PINS = ['start', 'onion', 'pm', 'key', 'auto', 'onetl', 'action']; /* 'tlview' (Frames or timeline) stays in ⋯ until ✓ puts it here */ // pm: how the selected drawing's frames play (Frame library, Loop…), in both views
  const tlPins = () => Array.isArray(T().tlbar) ? T().tlbar.filter(id => id !== 'add') : TL_PINS; // the old + Frame button is gone (the + after the frames adds one)
  function tlItems(o, fr, tlv) {
    const B = id => SB.shell && SB.shell.barButton ? SB.shell.barButton(id) : null, tag = (id, el) => { if (el) el.dataset.tlid = id; return el; };
    const it = (id, label, make) => ({ id, label, make: () => tag(id, make()) });
    return [
      it('start', 'Go to start', () => B('start')),
      it('onion', 'Onion skin', () => W.iconBtn('onion', S.onion ? 'Onion skin is on' : 'Onion skin: see the frames before and after', () => { S.onion = !S.onion; SB.prefs.save(); SB.invalidate('frames', 'timeline', 'transport'); SB.dirty(); }, S.onion ? 'on' : '')),
      it('key', 'Add a keyframe', () => W.btn('Key', () => SB.ops.addKey(), { cls: 'sm', icon: 'key', title: `Add a keyframe at the playhead for the selected layer (${SB.keys.label('key')})` })),
      it('auto', 'Auto key', () => W.btn('Auto key', () => { S.autoKey = !S.autoKey; SB.invalidate('transport', 'frames'); SB.toast(S.autoKey ? 'Auto key on: moving, turning or sizing a layer adds a keyframe at the playhead.' : 'Auto key off.'); }, { cls: 'sm' + (S.autoKey ? ' on' : ''), icon: 'autokey', title: S.autoKey ? 'Auto key is on: every change adds a keyframe' : 'Auto key is off: tap so every change adds a keyframe' })),
      it('action', 'Actions', () => B('action')),
      // one layer at a time in the timeline (on), or every layer like the normal view (off)
      it('onetl', 'All layers', () => { const all = !X.oneTl() && T().tl === 'tl'; /* read now: the menu is drawn again after a tap */ return W.btn('All layers', () => { if (all) { T().oneTl = 'on'; } else { const v = T(); v.oneTl = 'off'; if (v.tl !== 'tl') { v.tl = 'tl'; app().dataset.tuitl = 'tl'; } } SB.prefs.save(); SB.invalidate('timeline', 'transport', 'frames'); requestAnimationFrame(() => SB.view.fit()); SB.toast(all ? 'The timeline shows one layer at a time: tap its name to pick another.' : 'The timeline shows every layer, like the normal view.'); }, { cls: 'sm' + (all ? ' on' : ''), icon: 'layers', title: all ? 'Every layer shows in the timeline: tap for one layer at a time' : 'Show every layer in the timeline, like the normal view' }); }), // lit: every layer (the timeline view)
      // the timeline counts seconds or frames (the playhead and keys then stop on whole frames)
      it('unit', 'Count in', () => { if (!tlv) return null; const u = W.seg(S.tlFrames ? 'f' : 's', [['s', 'Seconds', 'The timeline counts seconds'], ['f', 'Frames', 'The timeline counts frames: the playhead, keyframes and clips stop on whole frames']], v => { S.tlFrames = v === 'f'; if (S.tlFrames) SB.time.set(S.time); SB.prefs.save(); SB.invalidate('transport', 'timeline'); SB.emit('time'); }); u.classList.add('tui-unit'); return u; }),
      it('pm', 'Frames play', () => { if (!fr || (o.type === 'shape' && o.frames.length < 2)) return null; /* a plain shape has nothing to play */ const pm = W.select(o.play || 'loop', SB.PLAY_MODES, v => { o.play = v; if (v === 'library') o.frame = SB.frames.currentIndex(o); SB.commit(); }, 'How the drawing’s frames play: Hold (a Frame key picks each one), Loop, Play once or Ping-pong'); pm.classList.add('tui-pm'); return pm; }),
      it('tlview', 'Frames or timeline', () => viewSeg()), // off the bar at first: in ⋯ (✓ puts it in the bar)
      it('ftools', 'Frame tools', () => fr && !tlv ? W.iconBtn('more', 'Frame tools: how the frames play, duplicate, delete, next drawing', () => { app().classList.toggle('tui-fbtools'); SB.invalidate('transport'); requestAnimationFrame(() => SB.view.fit()); }, app().classList.contains('tui-fbtools') ? 'on' : '') : null),
      ...[['split', 'Cut tool'], ['interactive', 'Interactions'], ['prevkey', 'Previous keyframe'], ['nextkey', 'Next keyframe'], ['loop', 'Loop playback'], ['rec', 'Record motion'], ['shot', 'Make a symbol'], ['rows', 'Open animation properties'], ['filter', 'Only animated properties'], ['keysnap', 'Snap keyframes'], ['zoom', 'Zoom the timeline']]
        .map(([id, label]) => it(id, label, () => id === 'zoom' && !tlv ? null : B(id))),
    ];
  }
  /** Is a control whose title starts with `start` one the timeline bar can show (the guide then points at ⋯ when it is not in the bar)? */
  X.tlHas = start => { const o = sel(), fr = hasFrames(o), tlv = T().tl === 'tl'; return tlItems(o, fr, tlv).some(it => { const el = it.make(), t = el && (el.getAttribute('title') || el.dataset.tip || ''); return !!t && t.startsWith(start); }); };
  /** ⋯ in the timeline bar: every tool it can show, each with its name. ✓ = it is in the bar (tap to take it out), + puts it there. */
  function tlMore(btn, o, fr, tlv) {
    const body = h('div.tlm-body');
    let rt = 0; const refill = () => { clearTimeout(rt); rt = setTimeout(() => { if (body.isConnected) fill(); }, 40); };
    const fill = () => {
      const pins = tlPins();
      body.replaceChildren(...tlItems(o, fr, tlv).map(it => {
        const el = it.make(); if (!el) return null; const on = pins.includes(it.id);
        // after a tap or a change, draw the menu again so its switches show what they are now (on or off)
        if (!el.matches('select')) el.addEventListener('click', refill); el.addEventListener('change', refill);
        const pin = h('button.tlm-pin' + (on ? '.on' : ''), { type: 'button', title: on ? 'In the bar: tap to take it out' : 'Put it in the bar', 'aria-label': on ? `Take ${it.label} out of the bar` : `Put ${it.label} in the bar`, 'aria-pressed': String(on), html: SB.icon(on ? 'check' : 'plus'),
          onclick: e => { e.stopPropagation(); const p = tlPins(); T().tlbar = on ? p.filter(x => x !== it.id) : [...p, it.id]; SB.prefs.save(); SB.invalidate('transport'); fill(); } });
        if (el.matches('.seg, select, .tui-pm, .sel')) return h('div.tlm-row.tlm-wide', null, h('span.tlm-lbl', null, it.label), el, pin);
        const own = (el.textContent || '').trim();
        return h('div.tlm-row' + (own ? '.tlm-own' : ''), { onclick: e => { if (!el.contains(e.target) && !pin.contains(e.target)) el.click(); } }, el, own ? null : h('span.tlm-lbl', null, it.label), pin);
      }).filter(Boolean));
    };
    fill();
    SB.popover(btn, h('div.pop-list.tui-tlm', null, h('div.pop-head', null, 'Timeline'), h('p.hint.tlm-hint', null, '✓ is in the bar: tap it to take it out. + puts it in.'), body,
      h('div.row.btns', null, W.btn('Usual bar', () => { delete T().tlbar; SB.prefs.save(); SB.invalidate('transport'); fill(); }, { cls: 'sm ghost', title: 'Back to the usual buttons in the bar' }))), { side: 'top' });
  }

  // ---------- the floating tool bar
  const tool = id => SB.tools.get(id);
  /** The tools of a group still on the bar. */
  const shown = g => g.tools.filter(id => tool(id) && !T().hide.includes(id));
  const inGroup = id => GROUPS.some(g => g.tools.includes(id));
  function pickOf(g) {
    const vis = shown(g); let id = T().pick[g.id]; if (!vis.includes(id)) id = vis[0];
    const o = sel(); if (g.id === 'brush' && o) { if (o.type === 'pixels' && id !== 'pixel' && vis.includes('pixel')) id = 'pixel'; else if (o.type !== 'pixels' && id === 'pixel' && vis.includes('brush')) id = 'brush'; } // the brush that fits the layer
    return id;
  }
  const allowed = t => !(t.feature && SB.targets && !SB.targets.allows(t.feature));
  function groupPop(btn, g) {
    const list = h('div.pop-list.toolgrp.tui-grp', null, h('div.pop-head', null, g.label), shown(g).map(tool).filter(Boolean).sort(byName).map(t => h('button' + (S.tool === t.id ? '.on' : ''), { type: 'button', disabled: !allowed(t), html: SB.icon(t.icon) + `<span>${U.esc(t.label)}</span>`,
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
      a('draw', 'add', 'draw', 'Drawing layer', () => SB.add.drawing()), a('text', 'add', 'text', 'Text', () => SB.place ? SB.place.text() : SB.add.text()),
      a('shape', 'add', 'shape', 'Shape', b => SB.add.shapeMenu(b)), a('particles', 'add', 'particles', 'Particles', b => SB.add.particlesMenu(b)), a('import', 'add', 'import', 'Import', b => SB.add.importMenu(b)), a('voice', 'add', 'mic', 'Record voice', () => SB.voice.start()),
      t('bone', 'anim'), a('human', 'anim', 'rig', 'Human skeleton', () => SB.rigUI && SB.rigUI.addHuman(null)), a('ctrl', 'anim', 'ctrl', 'Controller', () => { const c = SB.controls.make(null); tree.select([c.id]); SB.commit(); }), a('tlctrl', 'anim', 'ctrltl', 'Timeline controller', () => SB.controls.makeTl()),
      SB.add.warp ? a('warp', 'anim', 'warp', 'Warp grid', () => SB.add.warp(sel())) : null, a('key', 'anim', 'key', 'Add keyframe', () => SB.ops.addKey()), a('autokey', 'anim', 'autokey', 'Auto key', () => { S.autoKey = !S.autoKey; SB.invalidate('transport', 'tui'); }, () => S.autoKey),
      a('record', 'anim', 'rec', 'Record motion', () => SB.record.start()), t('screen', 'edit'), // screens: with select and edit
      a('onion', 'view', 'onion', 'Onion skin', () => { S.onion = !S.onion; SB.prefs.save(); SB.invalidate('frames', 'timeline', 'transport', 'tui'); SB.dirty(); }, () => !!S.onion),
      a('fit', 'view', 'fit', 'Fit to screen', () => SB.view.reset()), /* Big canvas is a view: the View button */ a('snap', 'view', 'magnet', 'Snap and guides', () => SB.snapToggle(), () => !!S.snap),
      a('tlframes', 'view', 'frames', 'Timeline in frames', () => { S.tlFrames = !S.tlFrames; if (S.tlFrames) SB.time.set(S.time); SB.prefs.save(); SB.invalidate('transport', 'timeline', 'tui'); SB.emit('time'); SB.toast(S.tlFrames ? 'The timeline counts frames.' : 'The timeline counts seconds.'); }, () => !!S.tlFrames),
      a('export', 'view', 'export', 'Export', () => SB.exporter.open()),
    ].filter(Boolean).sort(byName); // A to Z
  }
  const byName = (a, b) => a.label.localeCompare(b.label);
  const CATS = [['all', 'All'], ['draw', 'Draw'], ['edit', 'Select and edit'], ['add', 'Add'], ['anim', 'Animate'], ['view', 'View']];
  /** ⋯: every tool and action, by category. Tap one to use it; the pin adds it to the tool bar (and takes it off). */
  X.allTools = () => {
    let cat = T().cat || 'all'; const body = h('div.tui-all-grid');
    const fill = () => {
      const pins = T().pins, list = catalog().filter(c => cat === 'all' || c.cat === cat);
      body.replaceChildren(...list.map(c => {
        // the bar's own tools show as on it (✓): take one off and it leaves the bar; the others are pinned with +
        const tid = c.id.startsWith('tool:') ? c.id.slice(5) : null, own = tid && inGroup(tid), pinned = own ? !T().hide.includes(tid) : pins.includes(c.id);
        const pin = h('button.tui-pin' + (pinned ? '.on' : ''), { type: 'button', title: pinned ? 'Take it off the tool bar' : 'Add it to the tool bar', 'aria-label': pinned ? `Unpin ${c.label}` : `Pin ${c.label} to the tool bar`, 'aria-pressed': String(pinned), html: SB.icon(pinned ? 'check' : 'plus'),
          onclick: e => { e.stopPropagation();
            if (own) { const hd = T().hide; T().hide = pinned ? [...hd, tid] : hd.filter(x => x !== tid); if (pinned && S.tool === tid) SB.tool.set(GROUPS.map(pickOf).find(Boolean) || 'select'); }
            else { const p = T().pins; T().pins = pinned ? p.filter(x => x !== c.id) : [...p, c.id]; }
            SB.prefs.save(); SB.invalidate('tui'); fill(); } });
        return h('div.tui-tile' + (c.on && c.on() ? '.on' : '') + (c.off ? '.off' : ''), null, h('button.tui-use', { type: 'button', disabled: !!c.off, html: SB.icon(c.icon) + `<span>${U.esc(c.label)}</span>`, onclick: () => { d.close(); c.run(U.$('#tuiTools .tui-more') || document.body); SB.invalidate('tui'); } }), pin); // (menus it opens hang from ⋯: the tile is gone with the sheet)
      }));
    };
    const pick = W.select(cat, CATS.map(([k, v]) => [k, v]), v => { cat = v; T().cat = v; SB.prefs.save(); fill(); }, 'Category');
    const d = SB.dialog.sheet([h('div.tui-all-head', null, h('h2', null, 'All tools'), pick, W.iconBtn('x', 'Close', () => d.close())), h('p.hint', null, 'Tap to use. ✓ is on the tool bar: tap it to take it off. + adds it.'), body,
      h('div.row.btns', null, W.btn('Gestures', () => { d.close(); X.coach(true); }, { cls: 'sm ghost', icon: 'phone' }), T().pins.length || T().hide.length ? W.btn('Back to the usual tools', () => { T().pins = []; T().hide = []; SB.prefs.save(); SB.invalidate('tui'); fill(); }, { cls: 'sm ghost' }) : null)], { size: 'tui-all' });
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
      const id = pickOf(g), t = id && tool(id); if (!t) continue; const on = shown(g).includes(S.tool), many = shown(g).length > 1;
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
    const secs = [...ins.querySelectorAll('section.sec')].filter(s => !s.parentElement.closest('section.sec'));
    const opts = [['layers', 'Layers']], keyOf = s => s.dataset.key, title = s => (s.querySelector('h3 .grow') || s.querySelector('h3') || {}).textContent || keyOf(s);
    secs.forEach(s => opts.push([keyOf(s), title(s)])); // every part of the settings, in both views
    opts.push(['all', 'Every setting']);
    let cur = T().side; if (!opts.some(o => o[0] === cur)) cur = opts[1] ? opts[1][0] : 'layers';
    cat.replaceChildren(...opts.map(([k, v]) => h('option', { value: k, selected: k === cur }, v)));
    a.dataset.tuiside = cur === 'layers' ? 'layers' : 'props';
    if (cur === 'layers') renderLayers();
    secs.forEach(s => { const show = cur === 'all' || keyOf(s) === cur; s.hidden = !show; if (show && cur !== 'all') s.classList.remove('closed'); });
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
        h('span.tui-lic', { style: { '--c': `var(${def.color})` }, html: SB.icon(SB.layerIcon(o)) }), h('span.tui-lname', null, o.name), eye, more);
      rows.push(r); if (k && o._tuiOpen) k.forEach(c => row(c, depth + 1));
    };
    tree.rootList().forEach(o => row(o, 0));
    box.replaceChildren(h('div.tui-ladd', null, W.btn('Drawing', () => SB.add.drawing(), { cls: 'sm', icon: 'plus' }), W.btn('More', () => { T().cat = 'add'; X.allTools(); }, { cls: 'sm ghost', icon: 'more' })),
      ...(rows.length ? rows : [h('p.hint', null, 'No layers yet. Add a drawing and start drawing.')]));
  }

  // ---------- first time: what the gestures do (non-blocking card on the stage)
  X.coach = (force) => {
    if (!X.on() || (T().coach && !force)) return; U.$$('.tui-coach').forEach(x => x.remove());
    const li = (icon, b, t) => h('li', null, h('span.tui-cic', { html: SB.icon(icon) }), h('span', null, h('b', null, b), ' ', t));
    const card = h('div.tui-coach', { role: 'dialog', 'aria-label': 'How the minimal view works' }, h('b.tui-ctitle', null, 'Draw with your fingers or a pen'),
      h('ul', null, li('undo', 'Two fingers tap:', 'undo (hold to keep undoing).'), li('redo', 'Three fingers tap:', 'redo.'), li('zoom', 'Pinch:', 'zoom and move. Pinch in quickly: fit to the screen.'),
        li('copy', 'Three fingers swipe down:', 'cut, copy and paste.'), li('eyeOff', 'Four fingers tap:', 'Big canvas: the drawing fills the screen.')),
      W.btn('Got it', () => { T().coach = true; SB.prefs.save(); card.remove(); }, { cls: 'sm primary' }));
    U.$('#stageWrap').appendChild(card);
  };

  // ---------- for the tutorials (js/tours/tours.js): where a tool is, and making a part of the screen show
  /** A tool or an Add button by its name: { el } (its button), { el, via: 'group' } (inside a tool button: hold it, or tap it again),
      { el, via: 'more' } (⋯ All tools). An open list or the All tools sheet gives the item itself. */
  X.findTool = label => {
    const vis = b => b && b.offsetParent, lbl = b => (b.getAttribute('aria-label') || '').trim();
    const pop = [...document.querySelectorAll('.pop .tui-grp button')].find(b => vis(b) && b.textContent.trim() === label); if (pop) return { el: pop };
    const tile = [...document.querySelectorAll('.tui-tile .tui-use')].find(b => vis(b) && b.textContent.trim() === label); if (tile) return { el: tile };
    const bar = [...document.querySelectorAll('#tuiTools .tui-tool')];
    const own = bar.find(b => lbl(b) === label || lbl(b).endsWith(': ' + label)); if (own) return { el: own };
    const alt = [label, label + ' layer']; // the Add buttons: Drawing → Drawing layer
    const tile2 = [...document.querySelectorAll('.tui-tile .tui-use')].find(b => vis(b) && alt.includes(b.textContent.trim())); if (tile2) return { el: tile2 };
    const g = GROUPS.find(gr => shown(gr).some(id => tool(id).label === label)), head = g && bar.find(b => lbl(b).startsWith(g.label + ':')); // (a tool taken off the bar is in ⋯)
    if (head) return { el: head, via: 'group' };
    const more = U.$('#tuiTools .tui-more'); return more ? { el: more, via: 'more' } : null;
  };
  /** Complex view: every button (a tutorial step points at a button only it shows). */
  X.full = () => { if (X.view() === 'complex') return false; /* always now: kept for the guide */ T().view = 'complex'; SB.prefs.save(); SB.invalidate('transport', 'tui', 'inspector', 'top'); SB.toast('Complex view: it has the button this step needs.'); return true; };
  /** Make el show: the side panel opens on its part, the timeline or the frames show, the tools come back. */
  X.reveal = el => {
    if (!X.on() || !el || !el.isConnected) return false; let did = false; const a = app();
    if (clean) { X.toggleClean(false); did = true; }
    if (el.closest('#tuiSide')) {
      if (!sideOpen) { X.side(true); did = true; }
      const sec = el.closest('section.sec'), key = sec && sec.dataset.key;
      if (key && sec.hidden) { T().side = key; showSide(); did = true; } else if (!key && el.closest('#tuiLayers') && a.dataset.tuiside !== 'layers') { T().side = 'layers'; showSide(); did = true; }
    } else if (sideOpen && !el.closest('.menu,.pop,.sheet')) { X.side(false); did = true; } // what it points at is under the panel
    if (el.closest('.fb-tools') && !a.classList.contains('tui-fbtools')) { a.classList.add('tui-fbtools'); did = true; } // the frame tools under the strip
    const tl = el.closest('#tl') ? 'tl' : el.closest('#framesBar') ? 'frames' : null;
    if (tl && T().tl !== tl) { T().tl = tl; a.dataset.tuitl = tl; SB.invalidate('transport', 'frames', 'timeline'); did = true; }
    return did;
  };

  SB.panel('tui', () => { if (!X.on()) { const b = U.$('#tuiTools'); if (b) b.hidden = true; return; } renderTools(); renderBottom(); if (sideOpen) showSide(); });
  SB.on('commit', () => SB.invalidate('tui')); SB.on('select', () => SB.invalidate('tui'));
  SB.inspector.after = () => { if (X.on() && sideOpen) showSide(); };
})(window.SB);
